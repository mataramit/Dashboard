import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Gauge,
  ListFilter,
  MapPin,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import type { SupportedLocale } from '../../types/fleet';
import { FeatureManualButton } from '../FeatureManualButton';

interface AndroidWifiBridge {
  isAvailable: () => boolean;
  getBridgeVersion?: () => string;
  clearCacheAndData?: () => void;
  saveBase64File?: (base64Data: string, fileName: string, mimeType: string) => boolean;
  printPage?: (jobName: string) => boolean;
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
  txLinkSpeedMbps?: number;
  rxLinkSpeedMbps?: number;
  frequencyMhz: number | null;
  channel: number | null;
  band: string;
  ipAddress: string;
  gatewayIp?: string;
  wifiStandard?: string;
  deviceModel?: string;
  androidVersion?: string;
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
  effectiveType?: string;
  downlinkMbps?: number;
  rttMs?: number;
}

interface AutoProbeTelemetry {
  active: boolean;
  online: boolean;
  rttMs: number | null;
  baselineRttMs: number | null;
  excessDelayMs: number | null;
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

type AnalyzerMode = 'meter' | 'channel' | 'graph' | 'list';

interface HistorySample {
  t: number;
  rssi: number;
  rttMs: number | null;
}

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

function estimateDbmFromBaselineDelta(params: {
  excessDelayMs: number;
  intraJitterMs: number;
  packetLossPct: number;
  downlinkMbps?: number;
}): number {
  const { excessDelayMs, intraJitterMs, packetLossPct, downlinkMbps } = params;

  let dbm = -45;

  if (excessDelayMs <= 12) {
    dbm -= excessDelayMs * 0.35;
  } else if (excessDelayMs <= 40) {
    dbm -= 4.2 + (excessDelayMs - 12) * 0.4;
  } else if (excessDelayMs <= 105) {
    dbm -= 15.4 + (excessDelayMs - 40) * 0.22;
  } else {
    dbm -= 29.7 + Math.min(14, (excessDelayMs - 105) * 0.08);
  }

  const jitterPenalty = Math.max(0, intraJitterMs - 8) * 0.22;
  dbm -= Math.min(10, jitterPenalty);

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
    return await fetch(url, {
      method,
      cache: 'no-store',
      signal: controller.signal,
    });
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

function securityBadgeFromCaps(caps: string): string {
  if (!caps) return 'Open';
  if (caps.includes('WPA3')) return 'WPA3';
  if (caps.includes('WPA2')) return 'WPA2';
  if (caps.includes('WPA')) return 'WPA';
  if (caps.includes('WEP')) return 'WEP';
  return 'Open';
}

export const WifiAnalyzerPanel: React.FC<{ locale?: SupportedLocale }> = ({
  locale = 'id',
}) => {
  const isId = locale === 'id';
  const [mode, setMode] = useState<AnalyzerMode>('meter');
  const [paused, setPaused] = useState<boolean>(false);
  const [channelBandFilter, setChannelBandFilter] = useState<'2.4 GHz' | '5 GHz'>(
    '5 GHz'
  );

  // Native Android Hardware Bridge state
  const [nativeAvailable, setNativeAvailable] = useState<boolean>(() =>
    Boolean(getNativeBridge())
  );
  const [nativeSnapshot, setNativeSnapshot] = useState<NativeWifiSnapshot | null>(
    null
  );
  const [nearbyAps, setNearbyAps] = useState<NativeNearbyAp[]>([]);
  const [scanningNative, setScanningNative] = useState<boolean>(false);

  const [history, setHistory] = useState<HistorySample[]>([]);
  const [browserNet, setBrowserNet] = useState<BrowserNetInfo>(() =>
    readBrowserNetInfo()
  );
  const [autoTelemetry, setAutoTelemetry] = useState<AutoProbeTelemetry>({
    active: false,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    rttMs: null,
    baselineRttMs: null,
    excessDelayMs: null,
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

  const baselineRttRef = useRef<number | null>(null);
  const smoothedJitterRef = useRef<number>(0);
  const smoothedDbmRef = useRef<number | null>(null);
  const probeWindowRef = useRef<boolean[]>([]);
  const pollingInFlightRef = useRef<boolean>(false);
  const warmedUpRef = useRef<boolean>(false);
  const metaLoadedRef = useRef<boolean>(false);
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
      const rawSnap = bridge.getConnectionSnapshotJson();
      const snap = JSON.parse(rawSnap) as NativeWifiSnapshot;
      setNativeSnapshot(snap);

      if (!lastBandAutoSetRef.current && snap.band) {
        if (snap.band === '2.4 GHz' || snap.band === '5 GHz') {
          setChannelBandFilter(snap.band);
          lastBandAutoSetRef.current = true;
        }
      }

      if (snap.connected && typeof snap.rssi === 'number') {
        const rssiVal = snap.rssi;
        setHistory((prev) => {
          const next = [
            ...prev,
            { t: Date.now(), rssi: rssiVal, rttMs: null },
          ];
          return next.length > 90 ? next.slice(next.length - 90) : next;
        });
      }

      if (alsoReadNearby) {
        const rawList = bridge.getNearbyNetworksJson();
        const list = JSON.parse(rawList) as NativeNearbyAp[];
        if (Array.isArray(list)) {
          setNearbyAps(list);
        }
      }
    } catch {
      // Ignore transient bridge parse errors
    }
    return true;
  }, []);

  const pollBrowserOnce = useCallback(async () => {
    if (pollingInFlightRef.current) return;
    pollingInFlightRef.current = true;

    try {
      const netNow = readBrowserNetInfo();
      setBrowserNet(netNow);

      let pingMeta: {
        clientIp?: string | null;
        colo?: string | null;
        city?: string | null;
      } = {};

      if (!warmedUpRef.current || !metaLoadedRef.current) {
        try {
          const metaRes = await fetchWithTimeout(
            `/api/speedtest/ping?t=${Date.now()}`,
            3500,
            'GET'
          );
          if (metaRes.ok) {
            warmedUpRef.current = true;
            metaLoadedRef.current = true;
            pingMeta = (await metaRes
              .json()
              .catch(() => ({}))) as typeof pingMeta;
          }
        } catch {
          // Proceed to burst probes
        }
      }

      const burstRtts: number[] = [];
      let burstSuccesses = 0;

      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        try {
          const res = await fetchWithTimeout(
            `/api/speedtest/ping?b=${Date.now()}-${i}`,
            2500,
            'HEAD'
          );
          const elapsed = performance.now() - t0;
          if (res.ok) {
            burstSuccesses += 1;
            burstRtts.push(Math.max(1, Math.round(elapsed * 10) / 10));
          }
        } catch {
          // Record individual burst failure
        }
      }

      const probeOk = burstSuccesses > 0;
      const recentWindow = [...probeWindowRef.current];
      for (let i = 0; i < 3; i++) {
        recentWindow.push(i < burstSuccesses);
      }
      const trimmedWindow = recentWindow.slice(-30);
      probeWindowRef.current = trimmedWindow;

      const failedCount = trimmedWindow.filter((ok) => !ok).length;
      const packetLossPct = Math.round(
        (failedCount / Math.max(1, trimmedWindow.length)) * 100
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
            Math.round((baselineRttRef.current * 0.35 + minRtt * 0.65) * 10) /
            10;
        } else {
          baselineRttRef.current =
            Math.round((baselineRttRef.current * 0.96 + minRtt * 0.04) * 10) /
            10;
        }

        const intraSpread =
          sorted.length >= 2 ? Math.max(0, medianRtt - minRtt) : 0;
        burstJitter =
          Math.round(
            (smoothedJitterRef.current * 0.6 + intraSpread * 0.4) * 10
          ) / 10;
        smoothedJitterRef.current = burstJitter;
      }

      const baseline = baselineRttRef.current ?? measuredRtt ?? 65;
      const excessDelayMs =
        measuredRtt !== null
          ? Math.max(0, Math.round((measuredRtt - baseline) * 10) / 10)
          : 140;

      const rawDbm = probeOk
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
        Math.min(
          100,
          Math.round(100 - packetLossPct - Math.min(35, burstJitter * 0.8))
        )
      );

      setAutoTelemetry((prev) => ({
        active: true,
        online: netNow.online,
        rttMs: measuredRtt ?? prev.rttMs,
        baselineRttMs: baselineRttRef.current ?? prev.baselineRttMs,
        excessDelayMs: probeOk ? excessDelayMs : prev.excessDelayMs,
        jitterMs: burstJitter,
        packetLossPct,
        stabilityPct,
        estimatedDbm: smoothedDbm,
        signalPercent: dbmToSignalPercent(smoothedDbm),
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
            rssi: smoothedDbm,
            rttMs: measuredRtt,
          },
        ];
        return next.length > 60 ? next.slice(next.length - 60) : next;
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

      const handlePermOrScan = () => {
        readNativeState(true);
        setScanningNative(false);
      };
      window.addEventListener('aston-wifi-permissions', handlePermOrScan);
      window.addEventListener('aston-wifi-scan-ready', handlePermOrScan);

      if (paused) {
        return () => {
          window.removeEventListener('aston-wifi-permissions', handlePermOrScan);
          window.removeEventListener('aston-wifi-scan-ready', handlePermOrScan);
        };
      }

      let tick = 0;
      const timer = window.setInterval(() => {
        tick += 1;
        readNativeState(tick % 6 === 0);
      }, 500);

      return () => {
        window.clearInterval(timer);
        window.removeEventListener('aston-wifi-permissions', handlePermOrScan);
        window.removeEventListener('aston-wifi-scan-ready', handlePermOrScan);
      };
    }

    // Browser Fallback Mode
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
      return {
        current: fallbackVal,
        max: fallbackVal,
        min: fallbackVal,
        avg: fallbackVal,
        durationSec: 0,
      };
    }
    const vals = history.map((h) => h.rssi);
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
    };
  }, [
    autoTelemetry.estimatedDbm,
    history,
    nativeAvailable,
    nativeSnapshot?.rssi,
  ]);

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
    const excess = autoTelemetry.excessDelayMs ?? 0;
    if (!autoTelemetry.online || loss > 10 || jitter >= 25 || excess >= 80) {
      return {
        label: isId
          ? 'Tinggi (Sinyal Lemah / Padat)'
          : 'High Congestion / Weak Link',
        color: 'text-rose-300 border-rose-400/35 bg-rose-500/10',
      };
    }
    if (jitter >= 12 || loss > 0 || excess >= 30) {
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
    autoTelemetry.excessDelayMs,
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

  const filteredChannelAps = useMemo(() => {
    return nearbyAps
      .filter((ap) => ap.band === channelBandFilter && ap.channel > 0)
      .slice(0, 12);
  }, [channelBandFilter, nearbyAps]);

  const nativeNeedsPermission =
    nativeAvailable &&
    nativeSnapshot !== null &&
    (!nativeSnapshot.permissionGranted || !nativeSnapshot.locationEnabled);

  return (
    <section
      aria-label="WiFi Signal Analyzer"
      className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3.5 sm:p-5 space-y-3.5 text-slate-100 overflow-hidden min-w-0 max-w-full"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Wifi className="w-4 h-4 sm:w-5 sm:h-5 text-[#E7C675] shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
              WiFi Signal Analyzer
            </h2>
            {nativeAvailable ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/35">
                <Smartphone className="w-3 h-3" />
                <span>{isId ? 'Chip HP Asli' : 'Phone Hardware'}</span>
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#132B52] text-slate-300 border border-[#254578]">
                {isId ? 'Mode Browser (Est.)' : 'Browser Mode (Est.)'}
              </span>
            )}
          </div>
          <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 truncate">
            {nativeAvailable
              ? paused
                ? isId
                  ? 'Sensor Chip Wi-Fi Android · Dijeda'
                  : 'Android Wi-Fi Hardware · Paused'
                : isId
                  ? 'Live Chip Wi-Fi Android (500ms)'
                  : 'Live Android Wi-Fi Hardware (500ms)'
              : paused
                ? isId
                  ? 'Kalibrasi Baseline Server · Dijeda'
                  : 'Server Baseline Calibration · Paused'
                : isId
                  ? 'Otomatis Live · Kalibrasi Baseline Server'
                  : 'Auto Live · Server Baseline Calibrated'}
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
            onClick={triggerManualScan}
            aria-label={isId ? 'Scan sekarang' : 'Scan now'}
            className="min-h-[36px] min-w-[36px] px-2.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#E7C675] ${
                scanningNative ? 'animate-spin' : ''
              }`}
            />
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

      {/* Native Permission / Location Prompt */}
      {nativeNeedsPermission && nativeSnapshot && (
        <div className="rounded-xl border border-amber-400/45 bg-amber-500/15 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="space-y-0.5 text-amber-100">
            <p className="font-bold">
              {!nativeSnapshot.permissionGranted
                ? isId
                  ? 'Izin Lokasi & Wi-Fi Diperlukan'
                  : 'Location & Wi-Fi Permission Required'
                : isId
                  ? 'Aktifkan GPS / Lokasi HP'
                  : 'Turn On Phone Location'}
            </p>
            <p className="text-[11px] text-amber-200/90">
              {isId
                ? 'Android mewajibkan izin & layanan Lokasi aktif agar RSSI dBm, SSID, BSSID, dan Channel asli terbaca.'
                : 'Android requires Location permission and GPS service enabled to read exact RSSI, SSID, and Channel.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const bridge = getNativeBridge();
              if (!bridge) return;
              if (!nativeSnapshot.permissionGranted) {
                bridge.requestPermissions();
              } else {
                bridge.openLocationSettings?.();
              }
            }}
            className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] font-bold text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-auto"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>
              {!nativeSnapshot.permissionGranted
                ? isId
                  ? 'Izinkan Akses'
                  : 'Grant Access'
                : isId
                  ? 'Buka Pengaturan Lokasi'
                  : 'Open Location'}
            </span>
          </button>
        </div>
      )}

      {/* Mode: Meter */}
      {mode === 'meter' && (
        <div className="space-y-3 min-w-0">
          {/* Analog Signal dBm Dial */}
          <div className="rounded-xl border border-[#1E3A63] bg-[#071122] p-3 sm:p-4 flex flex-col items-center">
            <div className="w-full max-w-[310px]">
              <svg
                viewBox={`0 0 ${dialW} ${dialH}`}
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label={`RSSI ${currentRssi ?? 'mengukur'} dBm`}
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
                  {nativeAvailable ? 'dBm (Hardware)' : 'dBm (Est.)'}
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
                {nativeAvailable ? 'RSSI = ' : 'Signal ≈ '}
                {currentRssi !== null ? `${currentRssi} dBm` : '— dBm'}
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

          {/* Connected AP / Telemetry Box */}
          {nativeAvailable && nativeSnapshot ? (
            <div className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3.5 py-3 font-mono text-xs space-y-1 min-w-0">
              <p className="text-white font-semibold truncate">
                {nativeSnapshot.connected
                  ? `Connected to "${nativeSnapshot.ssid || 'Wi-Fi'}"`
                  : isId
                    ? 'Wi-Fi Tidak Terhubung'
                    : 'Wi-Fi Not Connected'}
              </p>
              <p className="text-slate-300 tabular-nums truncate">
                MAC = {nativeSnapshot.bssid || '—'}
              </p>
              <p className="text-slate-300 tabular-nums">
                Link Speed ={' '}
                {nativeSnapshot.linkSpeedMbps
                  ? `${nativeSnapshot.linkSpeedMbps} Mbps`
                  : '—'}
                {nativeSnapshot.wifiStandard
                  ? ` · ${nativeSnapshot.wifiStandard}`
                  : ''}
              </p>
              <p className="text-slate-300 tabular-nums truncate">
                IP address = {nativeSnapshot.ipAddress || '—'}
                {nativeSnapshot.gatewayIp
                  ? ` · GW ${nativeSnapshot.gatewayIp}`
                  : ''}
              </p>
              <p className="text-[#E7C675] tabular-nums">
                Frequency ={' '}
                {nativeSnapshot.frequencyMhz
                  ? `${nativeSnapshot.frequencyMhz} MHz`
                  : '—'}{' '}
                {nativeSnapshot.channel
                  ? `· Ch ${nativeSnapshot.channel}`
                  : ''}
                {nativeSnapshot.band ? ` (${nativeSnapshot.band})` : ''}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3.5 py-3 font-mono text-xs space-y-1 min-w-0">
              <p className="text-white font-semibold truncate">
                Koneksi Aktif = {connectionLabel}
              </p>
              <p className="text-slate-300 tabular-nums">
                Ping Server ={' '}
                {autoTelemetry.rttMs !== null
                  ? `${autoTelemetry.rttMs.toFixed(1)} ms`
                  : isId
                    ? 'mengukur...'
                    : 'measuring...'}{' '}
                (Floor{' '}
                {autoTelemetry.baselineRttMs !== null
                  ? `${autoTelemetry.baselineRttMs.toFixed(0)} ms`
                  : '—'}
                )
              </p>
              <p className="text-slate-300 tabular-nums">
                Delay = +
                {autoTelemetry.excessDelayMs !== null
                  ? autoTelemetry.excessDelayMs.toFixed(1)
                  : '0.0'}{' '}
                ms · Jitter ={' '}
                {autoTelemetry.jitterMs !== null
                  ? `${autoTelemetry.jitterMs.toFixed(1)} ms`
                  : '0.0 ms'}{' '}
                · Stabil = {autoTelemetry.stabilityPct}%
              </p>
              <p className="text-slate-300 tabular-nums truncate">
                IP = {autoTelemetry.clientIp || '—'}
                {autoTelemetry.edgeColo ? ` · POP ${autoTelemetry.edgeColo}` : ''}
                {autoTelemetry.edgeCity ? ` (${autoTelemetry.edgeCity})` : ''}
              </p>
              <div className="text-[11px] font-sans text-amber-200/90 pt-2 border-t border-[#1E3A63]/80 leading-relaxed space-y-2">
                <p>
                  {isId
                    ? 'Browser Chrome memblokir akses langsung ke chip Wi-Fi HP sehingga angka di atas adalah estimasi dari ping server. Buka lewat APK Android Aston Mataram untuk membaca RSSI dBm asli, SSID, dan Channel langsung dari HP.'
                    : 'Web browsers block direct Wi-Fi chip access, so values above are server-latency estimates. Open inside the Aston Android APK to read native hardware dBm, SSID, and Channel.'}
                </p>
                <a
                  href="/Download/Aston%20Inn%20Mataram%20-%20Dashboard.apk"
                  download="Aston Inn Mataram - Dashboard.apk"
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold whitespace-nowrap transition-colors"
                >
                  <span>{isId ? 'Download APK Android' : 'Download Android APK'}</span>
                </a>
              </div>
            </div>
          )}

          {/* Mini Time-Series Signal Graph */}
          <div className="rounded-xl border border-[#1E3A63] bg-[#071122] p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
              <span>
                {nativeAvailable
                  ? 'RSSI Hardware History (dBm)'
                  : 'Signal & Link Stability (dBm eq.)'}
              </span>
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

      {/* Mode: Channel Spectrum (Native APK) OR Link Quality (Browser) */}
      {mode === 'channel' && (
        <div className="space-y-3 min-w-0">
          {nativeAvailable ? (
            <div className="rounded-xl border border-[#1E3A63] bg-[#071122] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Radio className="w-4 h-4 text-[#E7C675]" />
                  <span>
                    {isId ? 'Spektrum Channel Wi-Fi' : 'Wi-Fi Channel Spectrum'}
                  </span>
                </div>
                <div className="inline-flex rounded-lg border border-[#1E3A63] bg-[#0E2242] p-0.5 text-[11px]">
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
                <div className="py-8 text-center text-xs text-slate-400">
                  {isId
                    ? `Belum ada AP ${channelBandFilter} terdeteksi. Ketuk Scan untuk memindai.`
                    : `No ${channelBandFilter} APs detected yet. Tap Scan.`}
                </div>
              ) : (
                <div className="space-y-2">
                  <svg
                    viewBox="0 0 340 160"
                    className="w-full h-44 sm:h-52 overflow-visible"
                    role="img"
                    aria-label={`Grafik channel ${channelBandFilter}`}
                  >
                    {[-30, -50, -70, -90].map((lvl) => {
                      const y =
                        135 -
                        ((lvl - -100) / (-20 - -100)) * (135 - 15);
                      return (
                        <g key={lvl}>
                          <line
                            x1="28"
                            y1={y}
                            x2="332"
                            y2={y}
                            stroke="#1E3A63"
                            strokeDasharray="2 3"
                            strokeWidth="1"
                          />
                          <text
                            x="24"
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

                    <line
                      x1="28"
                      y1="135"
                      x2="332"
                      y2="135"
                      stroke="#334155"
                      strokeWidth="1"
                    />

                    {(channelBandFilter === '2.4 GHz'
                      ? [1, 3, 6, 9, 11, 13]
                      : [36, 48, 60, 100, 132, 149, 161]
                    ).map((ch) => {
                      const minCh = channelBandFilter === '2.4 GHz' ? 0 : 32;
                      const maxCh = channelBandFilter === '2.4 GHz' ? 14 : 170;
                      const x = 34 + ((ch - minCh) / (maxCh - minCh)) * 292;
                      return (
                        <text
                          key={ch}
                          x={x}
                          y="148"
                          textAnchor="middle"
                          fill="#94A3B8"
                          fontSize="8.5"
                          fontFamily="ui-monospace, monospace"
                        >
                          {ch}
                        </text>
                      );
                    })}

                    {filteredChannelAps.map((ap, idx) => {
                      const minCh = channelBandFilter === '2.4 GHz' ? 0 : 32;
                      const maxCh = channelBandFilter === '2.4 GHz' ? 14 : 170;
                      const cx =
                        34 +
                        (Math.max(minCh, Math.min(maxCh, ap.channel)) - minCh) /
                          (maxCh - minCh) *
                          292;
                      const halfW =
                        channelBandFilter === '2.4 GHz'
                          ? ap.channelWidthMhz >= 40
                            ? 44
                            : 24
                          : ap.channelWidthMhz >= 80
                            ? 22
                            : 12;
                      const peakY =
                        135 -
                        ((Math.max(-100, Math.min(-20, ap.rssi)) - -100) /
                          (-20 - -100)) *
                          (135 - 15);
                      const color = ap.isConnected
                        ? '#22D3EE'
                        : AP_COLORS[(idx + 1) % AP_COLORS.length];
                      const d = `M ${(cx - halfW).toFixed(1)} 135 Q ${cx.toFixed(
                        1
                      )} ${(peakY - (135 - peakY) * 0.25).toFixed(1)} ${(
                        cx + halfW
                      ).toFixed(1)} 135`;

                      return (
                        <g key={`${ap.bssid}-${idx}`}>
                          <path
                            d={d}
                            fill={color}
                            fillOpacity={ap.isConnected ? '0.24' : '0.1'}
                            stroke={color}
                            strokeWidth={ap.isConnected ? '2.2' : '1.4'}
                          />
                          {idx < 5 && (
                            <text
                              x={cx}
                              y={Math.max(12, peakY - 4)}
                              textAnchor="middle"
                              fill={color}
                              fontSize="8"
                              fontWeight={ap.isConnected ? 'bold' : 'normal'}
                            >
                              {ap.ssid.slice(0, 12)} ({ap.channel})
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {filteredChannelAps.slice(0, 6).map((ap, idx) => {
                      const color = ap.isConnected
                        ? '#22D3EE'
                        : AP_COLORS[(idx + 1) % AP_COLORS.length];
                      return (
                        <span
                          key={`${ap.bssid}-chip-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-[#1E3A63] bg-[#0E2242] text-[10px] font-mono"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          <span className="text-white truncate max-w-[110px]">
                            {ap.ssid}
                          </span>
                          <span className="text-slate-400">
                            Ch {ap.channel} · {ap.rssi} dBm
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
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
                  <p className="text-[10px] text-slate-400">Delay</p>
                  <p className="text-xs sm:text-sm font-bold text-white tabular-nums mt-0.5">
                    +
                    {autoTelemetry.excessDelayMs !== null
                      ? `${autoTelemetry.excessDelayMs.toFixed(1)} ms`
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
                    ? 'Sinyal lemah — cek jarak ke Access Point terdekat.'
                    : 'Weak link — check distance to nearest AP.'}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Time-Series Graph Mode */}
      {mode === 'graph' && (
        <div className="space-y-3 min-w-0">
          <div className="rounded-xl border border-[#1E3A63] bg-[#071122] p-3">
            <div className="flex items-center justify-between text-xs text-slate-300 mb-2">
              <span className="font-semibold">
                {nativeAvailable
                  ? isId
                    ? 'Grafik RSSI Hardware Real-Time'
                    : 'Real-Time Hardware RSSI Graph'
                  : isId
                    ? 'Grafik Stabilitas Sinyal Real-Time'
                    : 'Real-Time Link Stability Graph'}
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
              {nativeAvailable && nativeSnapshot?.ssid
                ? `${nativeSnapshot.ssid} (Ch ${nativeSnapshot.channel ?? '—'})`
                : connectionLabel}
            </span>
            <span className="font-mono tabular-nums text-slate-300 shrink-0">
              {currentRssi !== null ? `${currentRssi} dBm` : '—'}
              {nativeAvailable && nativeSnapshot?.linkSpeedMbps
                ? ` · ${nativeSnapshot.linkSpeedMbps} Mbps`
                : autoTelemetry.rttMs !== null
                  ? ` · ${autoTelemetry.rttMs.toFixed(1)} ms`
                  : ''}
            </span>
          </div>
        </div>
      )}

      {/* Nearby AP List (Native APK) OR Telemetry Detail (Browser) */}
      {mode === 'list' && (
        <div className="space-y-2.5 min-w-0">
          {nativeAvailable ? (
            <div className="rounded-xl border border-[#1E3A63] bg-[#071122] overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[#1E3A63] flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-white">
                  {isId
                    ? `Daftar Wi-Fi Sekitar (${nearbyAps.length})`
                    : `Nearby Networks (${nearbyAps.length})`}
                </span>
                <button
                  type="button"
                  onClick={triggerManualScan}
                  className="text-[11px] font-semibold text-[#E7C675] hover:underline cursor-pointer"
                >
                  {scanningNative
                    ? isId
                      ? 'Memindai...'
                      : 'Scanning...'
                    : isId
                      ? 'Scan Ulang'
                      : 'Rescan'}
                </button>
              </div>
              {nearbyAps.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-400">
                  {isId
                    ? 'Belum ada daftar Wi-Fi sekitar. Pastikan izin Lokasi aktif lalu ketuk Scan Ulang.'
                    : 'No nearby networks yet. Ensure Location is enabled and tap Rescan.'}
                </div>
              ) : (
                <div className="divide-y divide-[#1E3A63] max-h-80 overflow-y-auto">
                  {nearbyAps.map((ap, idx) => (
                    <div
                      key={`${ap.bssid}-${idx}`}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                        ap.isConnected ? 'bg-cyan-500/10' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-bold text-white truncate">
                            {ap.ssid}
                          </span>
                          {ap.isConnected && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/35 text-[10px] font-bold shrink-0">
                              Aktif
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-slate-400 truncate">
                          {ap.bssid} · {ap.band} Ch {ap.channel} (
                          {ap.channelWidthMhz}MHz) ·{' '}
                          {securityBadgeFromCaps(ap.capabilities)}
                        </p>
                      </div>
                      <span
                        className={`font-mono tabular-nums font-bold shrink-0 ${rssiQualityColor(
                          ap.rssi
                        )}`}
                      >
                        {ap.rssi} dBm
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-[#1E3A63] bg-[#071122] divide-y divide-[#1E3A63] text-xs overflow-hidden">
              {[
                {
                  label: isId ? 'Jenis Koneksi' : 'Connection Type',
                  value: connectionLabel,
                },
                {
                  label: isId ? 'Estimasi Sinyal' : 'Estimated Signal',
                  value:
                    currentRssi !== null
                      ? `${currentRssi} dBm (${autoTelemetry.signalPercent ?? 0}%) · ${signalQualityLabel}`
                      : '—',
                },
                {
                  label: isId ? 'Ping Server / Baseline' : 'Server Ping / Baseline',
                  value: `${
                    autoTelemetry.rttMs !== null
                      ? `${autoTelemetry.rttMs.toFixed(1)} ms`
                      : '—'
                  } / ${
                    autoTelemetry.baselineRttMs !== null
                      ? `${autoTelemetry.baselineRttMs.toFixed(1)} ms`
                      : '—'
                  }`,
                },
                {
                  label: isId ? 'Delay & Jitter' : 'Excess Delay & Jitter',
                  value: `+${
                    autoTelemetry.excessDelayMs !== null
                      ? `${autoTelemetry.excessDelayMs.toFixed(1)} ms`
                      : '0.0 ms'
                  } · Jitter ${
                    autoTelemetry.jitterMs !== null
                      ? `${autoTelemetry.jitterMs.toFixed(1)} ms`
                      : '0.0 ms'
                  }`,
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
              id: 'channel',
              label: nativeAvailable
                ? 'Channel'
                : isId
                  ? 'Kualitas'
                  : 'Quality',
              icon: nativeAvailable ? Radio : ShieldCheck,
            },
            { id: 'graph', label: isId ? 'Grafik' : 'Graph', icon: Activity },
            {
              id: 'list',
              label: nativeAvailable ? 'List' : 'Detail',
              icon: ListFilter,
            },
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
