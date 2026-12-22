import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Wifi,
} from 'lucide-react';
import type { SupportedLocale } from '../../types/fleet';

interface AndroidWifiBridge {
  isAvailable: () => boolean;
  hasWifiPermissions: () => boolean;
  requestPermissions: () => void;
  openLocationSettings?: () => void;
  triggerScan: () => boolean;
  getConnectionSnapshotJson: () => string;
  getNearbyNetworksJson: () => string;
}

declare global {
  interface Window {
    AstonAndroidWifi?: AndroidWifiBridge;
  }
}

interface NativeWifiSnapshot {
  available: boolean;
  permissionGranted: boolean;
  locationEnabled: boolean;
  wifiEnabled: boolean;
  connected: boolean;
  ssid: string;
  bssid: string;
  rssi: number | null;
  linkSpeedMbps: number | null;
  frequencyMhz: number | null;
  channel: number | null;
  band: string;
  ipAddress: string;
  gatewayIp?: string;
  wifiStandard?: string;
  timestamp: number;
}

interface NativeNearbyAp {
  ssid: string;
  bssid: string;
  rssi: number;
  frequencyMhz: number;
  channel: number;
  channelWidthMhz: number;
  band: string;
  capabilities: string;
  isConnected: boolean;
}

interface BrowserNetInfo {
  supported: boolean;
  online: boolean;
  type?: string;
  downlinkMbps?: number;
}

interface AutoProbeTelemetry {
  online: boolean;
  rttMs: number | null;
  baselineRttMs: number | null;
  jitterMs: number | null;
  packetLossPct: number;
  stabilityPct: number;
  estimatedDbm: number | null;
}

interface HistorySample {
  t: number;
  rssi: number;
}

type NativeSubView = 'summary' | 'channel' | 'list';

const METER_MIN_DBM = -100;
const METER_MAX_DBM = -10;
const METER_START_DEG = 205;
const METER_SWEEP_DEG = 130;

const AP_COLORS = [
  '#22D3EE',
  '#E7C675',
  '#34D399',
  '#F472B6',
  '#A78BFA',
  '#FB923C',
  '#60A5FA',
  '#FACC15',
];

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

function readBrowserNetInfo(): BrowserNetInfo {
  if (typeof navigator === 'undefined') {
    return { supported: false, online: true };
  }
  const nav = navigator as Navigator & {
    connection?: { type?: string; downlink?: number };
  };
  const conn = nav.connection;
  if (!conn) return { supported: false, online: navigator.onLine };
  return {
    supported: true,
    online: navigator.onLine,
    type: conn.type,
    downlinkMbps: typeof conn.downlink === 'number' ? conn.downlink : undefined,
  };
}

function estimateDbmFromBaselineDelta(params: {
  excessDelayMs: number;
  intraJitterMs: number;
  packetLossPct: number;
  downlinkMbps?: number;
}): number {
  const { excessDelayMs, intraJitterMs, packetLossPct, downlinkMbps } = params;
  let dbm = -45;
  if (excessDelayMs <= 12) dbm -= excessDelayMs * 0.35;
  else if (excessDelayMs <= 40) dbm -= 4.2 + (excessDelayMs - 12) * 0.4;
  else if (excessDelayMs <= 105) dbm -= 15.4 + (excessDelayMs - 40) * 0.22;
  else dbm -= 29.7 + Math.min(14, (excessDelayMs - 105) * 0.08);
  dbm -= Math.min(10, Math.max(0, intraJitterMs - 8) * 0.22);
  dbm -= Math.min(22, packetLossPct * 0.45);
  if (typeof downlinkMbps === 'number' && downlinkMbps > 0 && downlinkMbps < 2) {
    dbm = Math.min(dbm, -72);
  }
  return Math.round(Math.max(-96, Math.min(-40, dbm)));
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  method: 'GET' | 'HEAD' = 'GET'
): Promise<Response> {
  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { method, cache: 'no-store', signal: controller.signal });
  } finally {
    window.clearTimeout(timerId);
  }
}

function getNativeBridge(): AndroidWifiBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.AstonAndroidWifi;
  if (!bridge) return null;
  try {
    return bridge.isAvailable() ? bridge : null;
  } catch {
    return null;
  }
}

function securityLabel(caps: string): string {
  if (!caps) return 'Open';
  if (caps.includes('WPA3')) return 'WPA3';
  if (caps.includes('WPA2')) return 'WPA2';
  if (caps.includes('WPA')) return 'WPA';
  if (caps.includes('WEP')) return 'WEP';
  return 'Open';
}

export const WifiAnalyzerPanel: React.FC<{
  locale?: SupportedLocale;
  embedded?: boolean;
}> = ({ locale = 'id', embedded = false }) => {
  const isId = locale === 'id';
  const [paused, setPaused] = useState<boolean>(false);
  const [nativeView, setNativeView] = useState<NativeSubView>('summary');
  const [channelBandFilter, setChannelBandFilter] = useState<'2.4 GHz' | '5 GHz'>('5 GHz');

  const [nativeAvailable, setNativeAvailable] = useState<boolean>(() => Boolean(getNativeBridge()));
  const [nativeSnapshot, setNativeSnapshot] = useState<NativeWifiSnapshot | null>(null);
  const [nearbyAps, setNearbyAps] = useState<NativeNearbyAp[]>([]);
  const [scanningNative, setScanningNative] = useState<boolean>(false);

  const [history, setHistory] = useState<HistorySample[]>([]);
  const [browserNet, setBrowserNet] = useState<BrowserNetInfo>(() => readBrowserNetInfo());
  const [autoTelemetry, setAutoTelemetry] = useState<AutoProbeTelemetry>({
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    rttMs: null,
    baselineRttMs: null,
    jitterMs: null,
    packetLossPct: 0,
    stabilityPct: 100,
    estimatedDbm: null,
  });

  const baselineRttRef = useRef<number | null>(null);
  const smoothedJitterRef = useRef<number>(0);
  const smoothedDbmRef = useRef<number | null>(null);
  const probeWindowRef = useRef<boolean[]>([]);
  const pollingInFlightRef = useRef<boolean>(false);
  const lastBandAutoSetRef = useRef<boolean>(false);

  const clearStats = useCallback(() => {
    setHistory([]);
    baselineRttRef.current = null;
    smoothedJitterRef.current = 0;
    smoothedDbmRef.current = null;
    probeWindowRef.current = [];
  }, []);

  const readNativeState = useCallback((alsoReadNearby: boolean) => {
    const bridge = getNativeBridge();
    if (!bridge) {
      setNativeAvailable(false);
      return false;
    }
    setNativeAvailable(true);
    try {
      const snap = JSON.parse(bridge.getConnectionSnapshotJson()) as NativeWifiSnapshot;
      setNativeSnapshot(snap);

      if (!lastBandAutoSetRef.current && (snap.band === '2.4 GHz' || snap.band === '5 GHz')) {
        setChannelBandFilter(snap.band);
        lastBandAutoSetRef.current = true;
      }

      if (snap.connected && typeof snap.rssi === 'number') {
        setHistory((prev) => {
          const next = [...prev, { t: Date.now(), rssi: snap.rssi as number }];
          return next.length > 60 ? next.slice(next.length - 60) : next;
        });
      }

      if (alsoReadNearby) {
        const list = JSON.parse(bridge.getNearbyNetworksJson()) as NativeNearbyAp[];
        if (Array.isArray(list)) setNearbyAps(list);
      }
    } catch {
      // Ignore transient bridge parse error
    }
    return true;
  }, []);

  const pollBrowserOnce = useCallback(async () => {
    if (pollingInFlightRef.current) return;
    pollingInFlightRef.current = true;

    try {
      const netNow = readBrowserNetInfo();
      setBrowserNet(netNow);

      const burstRtts: number[] = [];
      let burstSuccesses = 0;
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        try {
          const res = await fetchWithTimeout(`/api/speedtest/ping?b=${Date.now()}-${i}`, 2500, 'HEAD');
          if (res.ok) {
            burstSuccesses += 1;
            burstRtts.push(Math.max(1, Math.round((performance.now() - t0) * 10) / 10));
          }
        } catch {
          // Record failure
        }
      }

      const recentWindow = [...probeWindowRef.current];
      for (let i = 0; i < 3; i++) recentWindow.push(i < burstSuccesses);
      const trimmedWindow = recentWindow.slice(-30);
      probeWindowRef.current = trimmedWindow;
      const packetLossPct = Math.round(
        (trimmedWindow.filter((ok) => !ok).length / Math.max(1, trimmedWindow.length)) * 100
      );

      let measuredRtt: number | null = null;
      let burstJitter = smoothedJitterRef.current;

      if (burstRtts.length > 0) {
        const sorted = [...burstRtts].sort((a, b) => a - b);
        const minRtt = sorted[0];
        const medianRtt = sorted[Math.floor(sorted.length / 2)];
        measuredRtt = medianRtt;

        if (baselineRttRef.current === null) {
          baselineRttRef.current = minRtt;
        } else if (minRtt < baselineRttRef.current) {
          baselineRttRef.current =
            Math.round((baselineRttRef.current * 0.35 + minRtt * 0.65) * 10) / 10;
        } else {
          baselineRttRef.current =
            Math.round((baselineRttRef.current * 0.96 + minRtt * 0.04) * 10) / 10;
        }

        const intraSpread = sorted.length >= 2 ? Math.max(0, medianRtt - minRtt) : 0;
        burstJitter =
          Math.round((smoothedJitterRef.current * 0.6 + intraSpread * 0.4) * 10) / 10;
        smoothedJitterRef.current = burstJitter;
      }

      const baseline = baselineRttRef.current ?? measuredRtt ?? 65;
      const excessDelayMs =
        measuredRtt !== null ? Math.max(0, Math.round((measuredRtt - baseline) * 10) / 10) : 140;

      const rawDbm =
        burstSuccesses > 0
          ? estimateDbmFromBaselineDelta({
              excessDelayMs,
              intraJitterMs: burstJitter,
              packetLossPct,
              downlinkMbps: netNow.downlinkMbps,
            })
          : -94;

      const smoothedDbm =
        smoothedDbmRef.current === null
          ? rawDbm
          : Math.round(smoothedDbmRef.current * 0.45 + rawDbm * 0.55);
      smoothedDbmRef.current = smoothedDbm;

      const stabilityPct = Math.max(
        0,
        Math.min(100, Math.round(100 - packetLossPct - Math.min(35, burstJitter * 0.8)))
      );

      setAutoTelemetry((prev) => ({
        online: netNow.online,
        rttMs: measuredRtt ?? prev.rttMs,
        baselineRttMs: baselineRttRef.current ?? prev.baselineRttMs,
        jitterMs: burstJitter,
        packetLossPct,
        stabilityPct,
        estimatedDbm: smoothedDbm,
      }));

      setHistory((prev) => {
        const next = [...prev, { t: Date.now(), rssi: smoothedDbm }];
        return next.length > 50 ? next.slice(next.length - 50) : next;
      });
    } finally {
      pollingInFlightRef.current = false;
    }
  }, []);

  const triggerManualScan = useCallback(() => {
    const bridge = getNativeBridge();
    if (bridge) {
      setScanningNative(true);
      try {
        bridge.triggerScan();
      } catch {
        // Ignore scan rate-limit
      }
      readNativeState(true);
      window.setTimeout(() => {
        readNativeState(true);
        setScanningNative(false);
      }, 900);
      return;
    }
    void pollBrowserOnce();
  }, [pollBrowserOnce, readNativeState]);

  useEffect(() => {
    const bridge = getNativeBridge();
    if (bridge) {
      setNativeAvailable(true);
      readNativeState(true);
      try {
        bridge.triggerScan();
      } catch {
        // Ignore
      }
      const handleEvent = () => {
        readNativeState(true);
        setScanningNative(false);
      };
      window.addEventListener('aston-wifi-permissions', handleEvent);
      window.addEventListener('aston-wifi-scan-ready', handleEvent);
      if (paused) {
        return () => {
          window.removeEventListener('aston-wifi-permissions', handleEvent);
          window.removeEventListener('aston-wifi-scan-ready', handleEvent);
        };
      }
      let tick = 0;
      const timer = window.setInterval(() => {
        tick += 1;
        readNativeState(tick % 6 === 0);
      }, 500);
      return () => {
        window.clearInterval(timer);
        window.removeEventListener('aston-wifi-permissions', handleEvent);
        window.removeEventListener('aston-wifi-scan-ready', handleEvent);
      };
    }

    void pollBrowserOnce();
    if (paused) return undefined;
    const timer = window.setInterval(() => {
      void pollBrowserOnce();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [paused, pollBrowserOnce, readNativeState]);

  const rssiStats = useMemo(() => {
    const fallbackVal = nativeAvailable
      ? (nativeSnapshot?.rssi ?? null)
      : (autoTelemetry.estimatedDbm ?? null);

    if (history.length === 0) {
      return { current: fallbackVal, max: fallbackVal, min: fallbackVal, avg: fallbackVal };
    }
    const vals = history.map((h) => h.rssi);
    return {
      current: vals[vals.length - 1],
      max: Math.max(...vals),
      min: Math.min(...vals),
      avg: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
    };
  }, [autoTelemetry.estimatedDbm, history, nativeAvailable, nativeSnapshot?.rssi]);

  const signalQualityLabel = useMemo(() => {
    const v = rssiStats.current;
    if (v === null) return isId ? 'Mengukur' : 'Measuring';
    if (v >= -55) return isId ? 'Kuat' : 'Strong';
    if (v >= -67) return isId ? 'Baik' : 'Good';
    if (v >= -75) return isId ? 'Cukup' : 'Fair';
    return isId ? 'Lemah' : 'Weak';
  }, [isId, rssiStats.current]);

  const connectionLabel = useMemo(() => {
    if (browserNet.type === 'wifi') return 'Wi-Fi';
    if (browserNet.type === 'ethernet') return 'LAN';
    if (browserNet.type === 'cellular') return isId ? 'Seluler' : 'Cellular';
    return browserNet.online ? 'Online' : 'Offline';
  }, [browserNet.online, browserNet.type, isId]);

  // Compact analog dial
  const dialW = 260;
  const dialH = 122;
  const dialCx = dialW / 2;
  const dialCy = 114;
  const dialR = 94;
  const currentRssi = rssiStats.current;
  const needleDeg = currentRssi !== null ? rssiToMeterDeg(currentRssi) : METER_START_DEG;
  const needleTip = polarToCartesian(dialCx, dialCy, dialR - 8, needleDeg);
  const needleBase = polarToCartesian(dialCx, dialCy, 12, needleDeg + 180);

  // Compact time graph
  const graphW = 320;
  const graphH = 88;
  const graphLeft = 28;
  const graphRight = graphW - 6;
  const graphTop = 6;
  const graphBottom = graphH - 12;
  const dbmToGraphY = (dbm: number) => {
    const clamped = Math.max(-100, Math.min(-20, dbm));
    return graphBottom - ((clamped + 100) / 80) * (graphBottom - graphTop);
  };

  const mainGraphPath = useMemo(() => {
    if (history.length < 2) return '';
    const plotW = graphRight - graphLeft;
    return history
      .map((pt, i) => {
        const x = graphLeft + (i / Math.max(1, history.length - 1)) * plotW;
        const y = dbmToGraphY(pt.rssi);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [history, graphLeft, graphRight]);

  const filteredChannelAps = useMemo(
    () => nearbyAps.filter((ap) => ap.band === channelBandFilter && ap.channel > 0).slice(0, 12),
    [channelBandFilter, nearbyAps]
  );

  const nativeNeedsPermission =
    nativeAvailable &&
    nativeSnapshot !== null &&
    (!nativeSnapshot.permissionGranted || !nativeSnapshot.locationEnabled);

  const wrapperClass = embedded
    ? 'p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0 h-full'
    : 'bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0';

  return (
    <div aria-label="WiFi Signal" className={wrapperClass}>
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-baseline gap-2 min-w-0">
          <Wifi className="w-4 h-4 text-[#E7C675] shrink-0 self-center" aria-hidden="true" />
          <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
            WiFi Signal
          </h2>
          <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
            · {nativeAvailable ? (isId ? 'Chip HP' : 'Hardware') : isId ? 'Estimasi Browser' : 'Browser Est.'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? (isId ? 'Lanjut' : 'Resume') : isId ? 'Jeda' : 'Pause'}
            className="min-h-[34px] min-w-[34px] rounded-lg bg-[#132B52] hover:bg-[#193768] text-slate-200 inline-flex items-center justify-center cursor-pointer"
          >
            {paused ? (
              <Play className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <Pause className="w-3.5 h-3.5 text-[#E7C675]" />
            )}
          </button>

          <button
            type="button"
            onClick={triggerManualScan}
            aria-label="Scan"
            className="min-h-[34px] min-w-[34px] rounded-lg bg-[#132B52] hover:bg-[#193768] text-slate-200 inline-flex items-center justify-center cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#E7C675] ${scanningNative ? 'animate-spin' : ''}`}
            />
          </button>

          <button
            type="button"
            onClick={clearStats}
            aria-label="Reset"
            className="min-h-[34px] min-w-[34px] rounded-lg bg-[#132B52] hover:bg-[#193768] text-slate-200 inline-flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Native Android Sub-View Switcher (shown only when running inside Android APK) */}
      {nativeAvailable && (
        <div
          role="tablist"
          aria-label="Tampilan WiFi"
          className="flex items-center gap-1 p-1 rounded-lg bg-[#071122] w-fit"
        >
          {(
            [
              { id: 'summary', label: isId ? 'Sinyal' : 'Signal' },
              { id: 'channel', label: 'Channel' },
              { id: 'list', label: `List (${nearbyAps.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={nativeView === tab.id}
              onClick={() => setNativeView(tab.id)}
              className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                nativeView === tab.id
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Permission Prompt on Native APK */}
      {nativeNeedsPermission && nativeSnapshot && (
        <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
          <span>
            {!nativeSnapshot.permissionGranted
              ? isId
                ? 'Izinkan akses Lokasi & Wi-Fi untuk dBm asli.'
                : 'Allow Location & Wi-Fi access for exact dBm.'
              : isId
                ? 'Aktifkan GPS / Lokasi HP.'
                : 'Enable device GPS / Location.'}
          </span>
          <button
            type="button"
            onClick={() => {
              const bridge = getNativeBridge();
              if (!bridge) return;
              if (!nativeSnapshot.permissionGranted) bridge.requestPermissions();
              else bridge.openLocationSettings?.();
            }}
            className="px-2.5 py-1 rounded-md bg-[#D4A853] text-[#081428] text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <MapPin className="w-3 h-3" />
            {!nativeSnapshot.permissionGranted ? 'Izinkan' : 'Buka Lokasi'}
          </button>
        </div>
      )}

      {/* Main Signal Summary View */}
      {(!nativeAvailable || nativeView === 'summary') && (
        <>
          {/* Compact Analog Dial + Stats */}
          <div className="flex flex-col items-center">
            <div className="w-full max-w-[248px]">
              <svg
                viewBox={`0 0 ${dialW} ${dialH}`}
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label={`RSSI ${currentRssi ?? 'mengukur'} dBm`}
              >
                <path
                  d={describeArc(dialCx, dialCy, dialR, METER_START_DEG, METER_START_DEG + METER_SWEEP_DEG)}
                  fill="none"
                  stroke="#132B52"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
                <path
                  d={describeArc(dialCx, dialCy, dialR - 14, METER_START_DEG, rssiToMeterDeg(-70))}
                  fill="none"
                  stroke="#F59E0B"
                  strokeOpacity="0.65"
                  strokeWidth="4"
                />
                <path
                  d={describeArc(dialCx, dialCy, dialR - 14, rssiToMeterDeg(-70), METER_START_DEG + METER_SWEEP_DEG)}
                  fill="none"
                  stroke="#34D399"
                  strokeOpacity="0.75"
                  strokeWidth="4"
                />

                {Array.from({ length: 10 }, (_, idx) => {
                  const dbm = -100 + idx * 10;
                  const deg = rssiToMeterDeg(dbm);
                  const p1 = polarToCartesian(dialCx, dialCy, dialR - 10, deg);
                  const p2 = polarToCartesian(dialCx, dialCy, dialR + 2, deg);
                  const lbl = polarToCartesian(dialCx, dialCy, dialR + 13, deg);
                  return (
                    <g key={dbm}>
                      <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#94A3B8" strokeWidth="1.4" />
                      {dbm >= -90 && dbm <= -20 && idx % 2 === 1 && (
                        <text
                          x={lbl.x}
                          y={lbl.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#94A3B8"
                          fontSize="9"
                          fontFamily="ui-monospace, monospace"
                        >
                          {dbm}
                        </text>
                      )}
                    </g>
                  );
                })}

                <line
                  x1={needleBase.x}
                  y1={needleBase.y}
                  x2={needleTip.x}
                  y2={needleTip.y}
                  stroke={currentRssi !== null ? '#EF4444' : '#475569'}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  className="transition-transform duration-300"
                />
                <circle cx={dialCx} cy={dialCy} r="4.5" fill={currentRssi !== null ? '#EF4444' : '#475569'} />
              </svg>
            </div>

            <div className="text-center -mt-1">
              <p className={`font-mono tabular-nums text-2xl font-extrabold leading-tight ${rssiQualityColor(currentRssi)}`}>
                {currentRssi !== null ? `${currentRssi} dBm` : '— dBm'}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-slate-300 mt-0.5">
                {signalQualityLabel} · Max {rssiStats.max ?? '—'} · Min {rssiStats.min ?? '—'} · Av{' '}
                {rssiStats.avg !== null ? rssiStats.avg.toFixed(1) : '—'}
              </p>
            </div>
          </div>

          {/* Compact History Graph */}
          <div className="pt-2 border-t border-[#1E3A63]/80">
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
              <span>{nativeAvailable ? 'RSSI Live (dBm)' : isId ? 'Stabilitas Live (dBm est.)' : 'Live Stability (dBm est.)'}</span>
              <span className="font-mono tabular-nums">{history.length} smp</span>
            </div>
            <svg
              viewBox={`0 0 ${graphW} ${graphH}`}
              className="w-full h-[84px] overflow-visible"
              role="img"
              aria-label="Grafik sinyal live"
            >
              {[-30, -60, -90].map((lvl) => {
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
                      fontSize="8.5"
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
                  fontSize="9.5"
                >
                  {isId ? 'Mengumpulkan data…' : 'Collecting…'}
                </text>
              )}
            </svg>
          </div>

          {/* Flat Unboxed Key Metrics */}
          {nativeAvailable && nativeSnapshot ? (
            <div className="pt-3 border-t border-[#1E3A63]/80 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] min-w-0">
              <div className="min-w-0">
                <p className="text-slate-400">SSID</p>
                <p className="text-white font-semibold truncate mt-0.5">
                  {nativeSnapshot.connected ? nativeSnapshot.ssid || 'Wi-Fi' : '—'}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-slate-400">Channel</p>
                <p className="font-mono tabular-nums text-[#E7C675] truncate mt-0.5">
                  {nativeSnapshot.channel ? `Ch ${nativeSnapshot.channel}` : '—'}{' '}
                  {nativeSnapshot.band ? `(${nativeSnapshot.band})` : ''}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-slate-400">Link Speed</p>
                <p className="font-mono tabular-nums text-white truncate mt-0.5">
                  {nativeSnapshot.linkSpeedMbps ? `${nativeSnapshot.linkSpeedMbps} Mbps` : '—'}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-slate-400">IP</p>
                <p className="font-mono tabular-nums text-slate-200 truncate mt-0.5">
                  {nativeSnapshot.ipAddress || '—'}
                </p>
              </div>
            </div>
          ) : (
            <div className="pt-3 border-t border-[#1E3A63]/80 space-y-2.5 text-[11px] min-w-0">
              <div className="grid grid-cols-4 gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="text-slate-400">{isId ? 'Tipe' : 'Type'}</p>
                  <p className="text-white font-semibold truncate mt-0.5">{connectionLabel}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">Ping</p>
                  <p className="font-mono tabular-nums text-white truncate mt-0.5">
                    {autoTelemetry.rttMs !== null ? `${Math.round(autoTelemetry.rttMs)} ms` : '—'}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">Jitter</p>
                  <p className="font-mono tabular-nums text-white truncate mt-0.5">
                    {autoTelemetry.jitterMs !== null ? `${autoTelemetry.jitterMs.toFixed(1)} ms` : '—'}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">{isId ? 'Stabil' : 'Stable'}</p>
                  <p className="font-mono tabular-nums text-emerald-300 truncate mt-0.5">
                    {autoTelemetry.stabilityPct}%
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {isId
                    ? 'Untuk dBm & channel asli, buka via APK Android.'
                    : 'Use Android APK for native dBm & channel scan.'}
                </span>
                <a
                  href="/Download/aim-dashboard.apk"
                  download="aim-dashboard.apk"
                  className="text-[#E7C675] font-semibold hover:underline whitespace-nowrap shrink-0"
                >
                  {isId ? 'Unduh APK' : 'Download APK'}
                </a>
              </p>
            </div>
          )}
        </>
      )}

      {/* Native APK: Channel Spectrum */}
      {nativeAvailable && nativeView === 'channel' && (
        <div className="space-y-3 flex-1 flex flex-col justify-center min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              {isId ? 'Spektrum Channel' : 'Channel Spectrum'}
            </span>
            <div className="inline-flex rounded-lg bg-[#071122] p-0.5 text-[11px]">
              {(['2.4 GHz', '5 GHz'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setChannelBandFilter(b)}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    channelBandFilter === b
                      ? 'bg-[#D4A853] text-[#081428]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>

          {filteredChannelAps.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              {isId
                ? `Belum ada AP ${channelBandFilter}. Ketuk Scan.`
                : `No ${channelBandFilter} APs found. Tap Scan.`}
            </p>
          ) : (
            <svg viewBox="0 0 340 160" className="w-full h-48 overflow-visible" role="img" aria-label={`Channel ${channelBandFilter}`}>
              {[-30, -50, -70, -90].map((lvl) => {
                const y = 135 - ((lvl + 100) / 80) * 120;
                return (
                  <g key={lvl}>
                    <line x1="28" y1={y} x2="332" y2={y} stroke="#1E3A63" strokeDasharray="2 3" strokeWidth="1" />
                    <text x="24" y={y} textAnchor="end" dominantBaseline="central" fill="#64748B" fontSize="8.5" fontFamily="ui-monospace, monospace">
                      {lvl}
                    </text>
                  </g>
                );
              })}
              <line x1="28" y1="135" x2="332" y2="135" stroke="#334155" strokeWidth="1" />
              {(channelBandFilter === '2.4 GHz' ? [1, 6, 11, 13] : [36, 48, 60, 100, 132, 149, 161]).map((ch) => {
                const minCh = channelBandFilter === '2.4 GHz' ? 0 : 32;
                const maxCh = channelBandFilter === '2.4 GHz' ? 14 : 170;
                const x = 34 + ((ch - minCh) / (maxCh - minCh)) * 292;
                return (
                  <text key={ch} x={x} y="148" textAnchor="middle" fill="#94A3B8" fontSize="8.5" fontFamily="ui-monospace, monospace">
                    {ch}
                  </text>
                );
              })}
              {filteredChannelAps.map((ap, idx) => {
                const minCh = channelBandFilter === '2.4 GHz' ? 0 : 32;
                const maxCh = channelBandFilter === '2.4 GHz' ? 14 : 170;
                const cx = 34 + ((Math.max(minCh, Math.min(maxCh, ap.channel)) - minCh) / (maxCh - minCh)) * 292;
                const halfW = channelBandFilter === '2.4 GHz' ? (ap.channelWidthMhz >= 40 ? 44 : 24) : ap.channelWidthMhz >= 80 ? 22 : 12;
                const peakY = 135 - ((Math.max(-100, Math.min(-20, ap.rssi)) + 100) / 80) * 120;
                const color = ap.isConnected ? '#22D3EE' : AP_COLORS[(idx + 1) % AP_COLORS.length];
                const d = `M ${(cx - halfW).toFixed(1)} 135 Q ${cx.toFixed(1)} ${(peakY - (135 - peakY) * 0.25).toFixed(1)} ${(cx + halfW).toFixed(1)} 135`;
                return (
                  <g key={`${ap.bssid}-${idx}`}>
                    <path d={d} fill={color} fillOpacity={ap.isConnected ? '0.24' : '0.1'} stroke={color} strokeWidth={ap.isConnected ? '2.2' : '1.4'} />
                    {idx < 5 && (
                      <text x={cx} y={Math.max(12, peakY - 4)} textAnchor="middle" fill={color} fontSize="8">
                        {ap.ssid.slice(0, 12)} ({ap.channel})
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      )}

      {/* Native APK: Nearby AP List */}
      {nativeAvailable && nativeView === 'list' && (
        <div className="flex-1 min-w-0">
          {nearbyAps.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              {isId ? 'Belum ada jaringan terdeteksi. Ketuk Scan.' : 'No nearby networks. Tap Scan.'}
            </p>
          ) : (
            <div className="divide-y divide-[#1E3A63] max-h-72 overflow-y-auto">
              {nearbyAps.map((ap, idx) => (
                <div
                  key={`${ap.bssid}-${idx}`}
                  className={`py-2 flex items-center justify-between gap-3 text-xs ${
                    ap.isConnected ? 'text-cyan-200' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-white truncate">
                      {ap.ssid}
                      {ap.isConnected ? (
                        <span className="text-cyan-300 font-normal"> · Aktif</span>
                      ) : null}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400 truncate">
                      {ap.band} Ch {ap.channel} · {securityLabel(ap.capabilities)}
                    </p>
                  </div>
                  <span className={`font-mono tabular-nums font-bold shrink-0 ${rssiQualityColor(ap.rssi)}`}>
                    {ap.rssi} dBm
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
