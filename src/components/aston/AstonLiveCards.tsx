import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Gauge,
  Loader2,
  RefreshCw,
  Server,
  ShieldAlert,
  Square,
  Wifi,
} from 'lucide-react';
import type { AstonNavTarget, AstonReportCard } from '../../services/astonClient';
import {
  executeSpeedtest,
  probeAllSpeedtestServers,
  SPEEDTEST_SERVER_PRESETS,
  type SpeedtestPhase,
  type SpeedtestProgressUpdate,
} from '../../utils/speedtestEngine';

interface LiveCardProps {
  card: AstonReportCard;
  onNavigate: (target: AstonNavTarget) => void;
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
}

interface NativeNearbyAp {
  ssid: string;
  bssid: string;
  rssi: number;
  frequencyMhz: number;
  channel: number;
  band: string;
  capabilities: string;
  isConnected: boolean;
}

interface SignalReportState {
  mode: 'loading' | 'native' | 'browser' | 'error';
  permissionNeeded?: boolean;
  ssid?: string;
  bssid?: string;
  rssiDbm: number | null;
  signalPct: number | null;
  band?: string;
  channel?: number | null;
  linkSpeedMbps?: number | null;
  wifiStandard?: string;
  ipAddress?: string;
  gatewayIp?: string;
  rttMs?: number | null;
  jitterMs?: number | null;
  packetLossPct?: number;
  stabilityPct?: number;
  effectiveType?: string;
  downlinkMbps?: number;
  edgeCity?: string | null;
  edgeColo?: string | null;
  nearbyAps: NativeNearbyAp[];
  message?: string;
}

interface PmsCheckResult {
  ok: boolean;
  host: string;
  status: 'online' | 'degraded' | 'offline';
  latencyMs: number | null;
  httpLatencyMs: number | null;
  httpStatus: number | null;
  checkedAt: string;
  error?: string;
}

function dbmToPct(dbm: number): number {
  if (dbm >= -50) return 100;
  if (dbm <= -100) return 0;
  return Math.round(Math.max(0, Math.min(100, 2 * (dbm + 100))));
}

function rateSignal(dbm: number | null): { label: string; color: string; bar: string } {
  if (dbm === null) {
    return { label: 'Tidak terukur', color: 'text-slate-300', bar: 'bg-slate-500' };
  }
  if (dbm >= -55) {
    return { label: 'Sangat Bagus', color: 'text-emerald-300', bar: 'bg-emerald-400' };
  }
  if (dbm >= -67) {
    return { label: 'Bagus', color: 'text-emerald-300', bar: 'bg-emerald-400' };
  }
  if (dbm >= -75) {
    return { label: 'Cukup', color: 'text-amber-200', bar: 'bg-amber-400' };
  }
  return { label: 'Lemah', color: 'text-rose-200', bar: 'bg-rose-400' };
}

function phaseLabel(phase: SpeedtestPhase): string {
  switch (phase) {
    case 'ping':
      return 'Mengukur Ping & Jitter...';
    case 'download':
      return 'Menguji Download...';
    case 'upload':
      return 'Menguji Upload...';
    case 'done':
      return 'Selesai';
    case 'cancelled':
      return 'Dibatalkan';
    case 'error':
      return 'Gagal';
    default:
      return 'Mencari server terdekat...';
  }
}

export const AstonSpeedtestCardView: React.FC<LiveCardProps> = ({
  card,
  onNavigate,
}) => {
  const [state, setState] = useState<{
    running: boolean;
    phase: SpeedtestPhase;
    statusText: string;
    progress: number;
    serverName: string;
    serverLocation: string;
    currentMbps: number;
    pingMs: number | null;
    jitterMs: number | null;
    downloadMbps: number | null;
    uploadMbps: number | null;
    fallbackNotice?: string;
    error?: string;
  }>({
    running: false,
    phase: 'idle',
    statusText: 'Menyiapkan pengujian...',
    progress: 0,
    serverName: '-',
    serverLocation: '-',
    currentMbps: 0,
    pingMs: null,
    jitterMs: null,
    downloadMbps: null,
    uploadMbps: null,
  });

  const abortRef = useRef<AbortController | null>(null);
  const autoStartedRef = useRef(false);

  const runTest = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setState({
      running: true,
      phase: 'idle',
      statusText: 'Mencari server terdekat...',
      progress: 0.05,
      serverName: 'Memindai...',
      serverLocation: '-',
      currentMbps: 0,
      pingMs: null,
      jitterMs: null,
      downloadMbps: null,
      uploadMbps: null,
      fallbackNotice: undefined,
      error: undefined,
    });

    try {
      const probed = await probeAllSpeedtestServers(controller.signal);
      if (controller.signal.aborted) return;

      const pref = (card.footerNote || 'auto').trim().toLowerCase();
      const preferredPreset =
        pref && pref !== 'auto'
          ? probed.servers.find((s) => s.id === pref && s.status === 'ready')
          : undefined;
      const selected =
        preferredPreset ||
        probed.servers.find((s) => s.id === probed.defaultServerId) ||
        probed.servers.find((s) => s.status === 'ready') || {
          ...SPEEDTEST_SERVER_PRESETS[SPEEDTEST_SERVER_PRESETS.length - 1],
          pingMs: null,
          status: 'ready' as const,
        };

      const onProgress = (u: SpeedtestProgressUpdate) => {
        if (controller.signal.aborted) return;
        const overall =
          u.phase === 'ping'
            ? 0.12
            : u.phase === 'download'
              ? 0.15 + u.progressRatio * 0.42
              : u.phase === 'upload'
                ? 0.57 + u.progressRatio * 0.41
                : u.phase === 'done'
                  ? 1
                  : 0.05;
        setState({
          running: u.phase !== 'done' && u.phase !== 'error' && u.phase !== 'cancelled',
          phase: u.phase,
          statusText: phaseLabel(u.phase),
          progress: overall,
          serverName: u.activeServerName || selected.name,
          serverLocation: u.activeServerLocation || selected.city,
          currentMbps: u.currentMbps,
          pingMs: u.pingMs,
          jitterMs: u.jitterMs,
          downloadMbps: u.downloadMbps,
          uploadMbps: u.uploadMbps,
          fallbackNotice: u.fallbackNotice,
        });
      };

      const finalRes = await executeSpeedtest(selected, controller.signal, onProgress);
      if (controller.signal.aborted) return;
      setState({
        running: false,
        phase: 'done',
        statusText: 'Pengujian selesai',
        progress: 1,
        serverName: finalRes.serverName,
        serverLocation: finalRes.serverLocation,
        currentMbps: finalRes.downloadMbps ?? 0,
        pingMs: finalRes.pingMs,
        jitterMs: finalRes.jitterMs,
        downloadMbps: finalRes.downloadMbps,
        uploadMbps: finalRes.uploadMbps,
        fallbackNotice: finalRes.fallbackNotice,
      });
    } catch (err) {
      if (controller.signal.aborted) {
        setState((prev) => ({
          ...prev,
          running: false,
          phase: 'cancelled',
          statusText: 'Dibatalkan',
        }));
        return;
      }
      setState((prev) => ({
        ...prev,
        running: false,
        phase: 'error',
        statusText: 'Gagal menjalankan speed test',
        error: err instanceof Error ? err.message : 'Koneksi terganggu saat pengujian.',
      }));
    }
  }, [card.footerNote]);

  useEffect(() => {
    if (!autoStartedRef.current) {
      autoStartedRef.current = true;
      void runTest();
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [runTest]);

  const pct = Math.max(4, Math.min(100, Math.round(state.progress * 100)));

  return (
    <div className="mt-2.5 rounded-xl border border-[#254578] bg-[#081428] overflow-hidden">
      <div className="px-3 py-2.5 bg-[#0E2242] border-b border-[#1E3A63] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Gauge className="w-4 h-4 text-[#E7C675] shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-white leading-snug">{card.title}</p>
            <p className="text-[10px] text-slate-300 truncate">
              {state.serverName} · {state.serverLocation}
            </p>
          </div>
        </div>
        {card.navTarget && (
          <button
            type="button"
            onClick={() => onNavigate(card.navTarget!)}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#D4A853]/15 border border-[#D4A853]/40 text-[#E7C675] hover:bg-[#D4A853]/25 text-[10px] font-semibold cursor-pointer"
          >
            <span>{card.navTarget.label}</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-slate-200 font-medium">
            {state.running && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E7C675]" />}
            <span>{state.statusText}</span>
          </span>
          <span className="font-mono text-[#E7C675] font-bold tabular-nums">
            {state.running && (state.phase === 'download' || state.phase === 'upload')
              ? `${state.currentMbps.toFixed(1)} Mbps`
              : `${pct}%`}
          </span>
        </div>

        <div className="w-full h-1.5 rounded-full bg-[#132B52] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              state.phase === 'error'
                ? 'bg-rose-400'
                : state.phase === 'done'
                  ? 'bg-emerald-400'
                  : 'bg-[#D4A853]'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-2">
            <p className="text-[9px] uppercase tracking-wide text-emerald-200/80">Download</p>
            <p className="text-sm font-extrabold text-emerald-300 tabular-nums">
              {state.downloadMbps !== null ? `${state.downloadMbps.toFixed(1)} Mbps` : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-2">
            <p className="text-[9px] uppercase tracking-wide text-sky-200/80">Upload</p>
            <p className="text-sm font-extrabold text-sky-300 tabular-nums">
              {state.uploadMbps !== null ? `${state.uploadMbps.toFixed(1)} Mbps` : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-[#254578] bg-[#0E2242] px-2.5 py-1.5">
            <p className="text-[9px] uppercase tracking-wide text-slate-400">Ping</p>
            <p className="text-xs font-bold text-white tabular-nums">
              {state.pingMs !== null ? `${state.pingMs.toFixed(1)} ms` : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-[#254578] bg-[#0E2242] px-2.5 py-1.5">
            <p className="text-[9px] uppercase tracking-wide text-slate-400">Jitter</p>
            <p className="text-xs font-bold text-white tabular-nums">
              {state.jitterMs !== null ? `${state.jitterMs.toFixed(1)} ms` : '—'}
            </p>
          </div>
        </div>

        {state.fallbackNotice && (
          <p className="text-[10px] text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-lg px-2 py-1.5">
            {state.fallbackNotice}
          </p>
        )}

        {state.error && (
          <p className="text-[10px] text-rose-200 bg-rose-500/15 border border-rose-400/30 rounded-lg px-2 py-1.5">
            {state.error}
          </p>
        )}

        <div className="flex items-center gap-2">
          {state.running ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="flex-1 min-h-[34px] px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3 h-3" />
              <span>Batal</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void runTest()}
              className="flex-1 min-h-[34px] px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Uji Ulang</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const AstonSignalQualityCardView: React.FC<LiveCardProps> = ({
  card,
  onNavigate,
}) => {
  const [sig, setSig] = useState<SignalReportState>({
    mode: 'loading',
    rssiDbm: null,
    signalPct: null,
    nearbyAps: [],
  });
  const autoStartedRef = useRef(false);

  const measureSignal = useCallback(async () => {
    setSig((prev) => ({ ...prev, mode: 'loading', message: undefined }));

    // 1. Check native Android APK WiFi Hardware Bridge first
    const bridge = typeof window !== 'undefined' ? window.AstonAndroidWifi : undefined;
    let hasBridge = false;
    try {
      hasBridge = Boolean(bridge?.isAvailable());
    } catch {
      hasBridge = false;
    }

    if (hasBridge && bridge) {
      try {
        const permOk = bridge.hasWifiPermissions();
        const rawSnap = bridge.getConnectionSnapshotJson();
        const snap = JSON.parse(rawSnap) as NativeWifiSnapshot;
        let nearby: NativeNearbyAp[] = [];
        if (permOk) {
          try {
            bridge.triggerScan();
            const rawList = bridge.getNearbyNetworksJson();
            const parsed = JSON.parse(rawList) as NativeNearbyAp[];
            if (Array.isArray(parsed)) {
              nearby = [...parsed].sort((a, b) => b.rssi - a.rssi).slice(0, 5);
            }
          } catch {
            // Ignore scan read failure
          }
        }
        const rssi = typeof snap.rssi === 'number' ? snap.rssi : null;
        setSig({
          mode: 'native',
          permissionNeeded: !permOk,
          ssid: snap.ssid || (snap.connected ? 'WiFi Terhubung' : 'Tidak terhubung'),
          bssid: snap.bssid || '-',
          rssiDbm: rssi,
          signalPct: rssi !== null ? dbmToPct(rssi) : null,
          band: snap.band || '-',
          channel: snap.channel ?? null,
          linkSpeedMbps: snap.linkSpeedMbps ?? null,
          wifiStandard: snap.wifiStandard,
          ipAddress: snap.ipAddress || '-',
          gatewayIp: snap.gatewayIp,
          nearbyAps: nearby,
          message: !snap.connected ? 'Perangkat sedang tidak terhubung ke WiFi.' : undefined,
        });
        return;
      } catch {
        // Fallback to browser probe below
      }
    }

    // 2. Browser / Web live latency + jitter + packet loss burst probe
    try {
      const nav = navigator as Navigator & {
        connection?: { effectiveType?: string; downlink?: number };
      };
      const conn = nav.connection;
      let metaIp: string | undefined;
      let metaColo: string | null = null;
      let metaCity: string | null = null;

      try {
        const metaRes = await fetch(`/api/speedtest/ping?t=${Date.now()}`, { cache: 'no-store' });
        if (metaRes.ok) {
          const meta = (await metaRes.json().catch(() => ({}))) as {
            clientIp?: string | null;
            colo?: string | null;
            city?: string | null;
          };
          metaIp = meta.clientIp || undefined;
          metaColo = meta.colo || null;
          metaCity = meta.city || null;
        }
      } catch {
        // proceed to burst
      }

      const rtts: number[] = [];
      let okCount = 0;
      const attempts = 4;
      for (let i = 0; i < attempts; i += 1) {
        const t0 = performance.now();
        try {
          const res = await fetch(`/api/speedtest/ping?b=${Date.now()}-${i}`, {
            method: 'HEAD',
            cache: 'no-store',
          });
          if (res.ok) {
            okCount += 1;
            rtts.push(Math.max(1, Math.round((performance.now() - t0) * 10) / 10));
          }
        } catch {
          // count as lost
        }
      }

      const lossPct = Math.round(((attempts - okCount) / attempts) * 100);
      const minRtt = rtts.length > 0 ? Math.min(...rtts) : null;
      let jitter = 0;
      for (let i = 1; i < rtts.length; i += 1) {
        jitter += Math.abs(rtts[i] - rtts[i - 1]);
      }
      const avgJitter = rtts.length > 1 ? Math.round((jitter / (rtts.length - 1)) * 10) / 10 : 0;

      // Estimate equivalent dBm using same curve as WifiAnalyzerPanel
      let estDbm = -45;
      if (minRtt === null) {
        estDbm = -95;
      } else if (minRtt > 180) {
        estDbm = -82;
      } else if (minRtt > 100) {
        estDbm = -71;
      } else if (minRtt > 55) {
        estDbm = -60;
      } else {
        estDbm = -49;
      }
      estDbm -= Math.min(10, Math.max(0, avgJitter - 8) * 0.25);
      estDbm -= Math.min(20, lossPct * 0.45);
      estDbm = Math.round(Math.max(-96, Math.min(-40, estDbm)));

      setSig({
        mode: 'browser',
        rssiDbm: estDbm,
        signalPct: dbmToPct(estDbm),
        rttMs: minRtt,
        jitterMs: avgJitter,
        packetLossPct: lossPct,
        stabilityPct: Math.max(0, 100 - lossPct - Math.min(25, Math.round(avgJitter * 0.4))),
        effectiveType: conn?.effectiveType,
        downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : undefined,
        ipAddress: metaIp,
        edgeCity: metaCity,
        edgeColo: metaColo,
        nearbyAps: [],
      });
    } catch (err) {
      setSig({
        mode: 'error',
        rssiDbm: null,
        signalPct: null,
        nearbyAps: [],
        message: err instanceof Error ? err.message : 'Gagal mengukur kualitas sinyal.',
      });
    }
  }, []);

  useEffect(() => {
    if (!autoStartedRef.current) {
      autoStartedRef.current = true;
      void measureSignal();
    }
  }, [measureSignal]);

  const rating = rateSignal(sig.rssiDbm);

  return (
    <div className="mt-2.5 rounded-xl border border-[#254578] bg-[#081428] overflow-hidden">
      <div className="px-3 py-2.5 bg-[#0E2242] border-b border-[#1E3A63] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Wifi className="w-4 h-4 text-[#E7C675] shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-white leading-snug">{card.title}</p>
            <p className="text-[10px] text-slate-300 truncate">
              {sig.mode === 'native'
                ? 'Sinyal WiFi Hardware (Android APK)'
                : sig.mode === 'browser'
                  ? 'Estimasi Kualitas Koneksi (Browser)'
                  : 'Memeriksa sinyal...'}
            </p>
          </div>
        </div>
        {card.navTarget && (
          <button
            type="button"
            onClick={() => onNavigate(card.navTarget!)}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#D4A853]/15 border border-[#D4A853]/40 text-[#E7C675] hover:bg-[#D4A853]/25 text-[10px] font-semibold cursor-pointer"
          >
            <span>{card.navTarget.label}</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="p-3 space-y-2.5">
        {sig.mode === 'loading' ? (
          <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-[#E7C675]" />
            <span>Mengukur kualitas sinyal sekarang...</span>
          </div>
        ) : sig.mode === 'error' ? (
          <p className="text-[11px] text-rose-200 bg-rose-500/15 border border-rose-400/30 rounded-lg px-2.5 py-2">
            {sig.message}
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className={`text-lg font-extrabold tabular-nums leading-none ${rating.color}`}>
                  {sig.rssiDbm !== null ? `${sig.rssiDbm} dBm` : '—'}
                </p>
                <p className={`text-[11px] font-semibold mt-1 ${rating.color}`}>
                  {rating.label}
                  {sig.signalPct !== null ? ` · ${sig.signalPct}%` : ''}
                </p>
              </div>
              <div className="text-right text-[10px] text-slate-300 space-y-0.5">
                {sig.mode === 'native' ? (
                  <>
                    <p className="font-semibold text-white">{sig.ssid}</p>
                    <p>
                      {sig.band || '-'} · Ch {sig.channel ?? '-'}
                      {sig.linkSpeedMbps ? ` · ${sig.linkSpeedMbps} Mbps` : ''}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-white">
                      Ping {sig.rttMs !== null && sig.rttMs !== undefined ? `${sig.rttMs} ms` : '—'}
                    </p>
                    <p>
                      Jitter {sig.jitterMs ?? 0} ms · Loss {sig.packetLossPct ?? 0}%
                    </p>
                  </>
                )}
              </div>
            </div>

            {sig.signalPct !== null && (
              <div className="w-full h-1.5 rounded-full bg-[#132B52] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${rating.bar}`}
                  style={{ width: `${sig.signalPct}%` }}
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              {sig.mode === 'native' ? (
                <>
                  <div className="rounded-lg bg-[#0E2242] border border-[#1E3A63] px-2.5 py-1.5">
                    <span className="text-slate-400 block">IP / Gateway</span>
                    <span className="text-white font-semibold truncate block">
                      {sig.ipAddress || '-'}
                      {sig.gatewayIp ? ` / ${sig.gatewayIp}` : ''}
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#0E2242] border border-[#1E3A63] px-2.5 py-1.5">
                    <span className="text-slate-400 block">BSSID</span>
                    <span className="text-white font-mono truncate block">
                      {sig.bssid || '-'}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-lg bg-[#0E2242] border border-[#1E3A63] px-2.5 py-1.5">
                    <span className="text-slate-400 block">Stabilitas</span>
                    <span className="text-white font-semibold tabular-nums">
                      {sig.stabilityPct ?? 0}%
                      {sig.effectiveType ? ` · ${sig.effectiveType.toUpperCase()}` : ''}
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#0E2242] border border-[#1E3A63] px-2.5 py-1.5">
                    <span className="text-slate-400 block">IP / Lokasi Edge</span>
                    <span className="text-white font-semibold truncate block">
                      {sig.ipAddress || '-'}
                      {sig.edgeColo ? ` (${sig.edgeColo})` : ''}
                    </span>
                  </div>
                </>
              )}
            </div>

            {sig.permissionNeeded && (
              <button
                type="button"
                onClick={() => window.AstonAndroidWifi?.requestPermissions()}
                className="w-full min-h-[34px] px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Izinkan Akses Lokasi/WiFi Android</span>
              </button>
            )}

            {sig.nearbyAps.length > 0 && (
              <div className="rounded-lg border border-[#1E3A63] divide-y divide-[#1E3A63]/70">
                <div className="px-2.5 py-1.5 bg-[#0E2242] text-[10px] font-semibold text-slate-300">
                  Access Point Terdekat ({sig.nearbyAps.length})
                </div>
                {sig.nearbyAps.map((ap) => (
                  <div
                    key={ap.bssid}
                    className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px]"
                  >
                    <span className="truncate text-white font-medium">
                      {ap.ssid || '<Hidden>'}
                      {ap.isConnected ? ' (Aktif)' : ''}
                    </span>
                    <span className="shrink-0 tabular-nums text-slate-300">
                      Ch {ap.channel} · {ap.rssi} dBm
                    </span>
                  </div>
                ))}
              </div>
            )}

            {sig.message && (
              <p className="text-[10px] text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-lg px-2 py-1.5">
                {sig.message}
              </p>
            )}
          </>
        )}

        <button
          type="button"
          onClick={() => void measureSignal()}
          disabled={sig.mode === 'loading'}
          className="w-full min-h-[34px] px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{sig.mode === 'native' ? 'Scan Ulang WiFi' : 'Ukur Ulang Sinyal'}</span>
        </button>
      </div>
    </div>
  );
};

export const AstonPmsStatusCardView: React.FC<LiveCardProps> = ({
  card,
  onNavigate,
}) => {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PmsCheckResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const autoRef = useRef(false);

  const checkNow = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/pms-status?t=${Date.now()}`, { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as PmsCheckResult | null;
      if (!json) throw new Error('Respons server PMS tidak valid.');
      setData(json);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal memeriksa status PMS.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!autoRef.current) {
      autoRef.current = true;
      void checkNow();
    }
  }, [checkNow]);

  const statusTone =
    data?.status === 'online'
      ? 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30'
      : data?.status === 'degraded'
        ? 'text-amber-200 bg-amber-500/15 border-amber-400/30'
        : 'text-rose-200 bg-rose-500/15 border-rose-400/30';

  return (
    <div className="mt-2.5 rounded-xl border border-[#254578] bg-[#081428] overflow-hidden">
      <div className="px-3 py-2.5 bg-[#0E2242] border-b border-[#1E3A63] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Server className="w-4 h-4 text-[#E7C675] shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-white leading-snug">{card.title}</p>
            <p className="text-[10px] text-slate-300 truncate">{card.subtitle}</p>
          </div>
        </div>
        {card.navTarget && (
          <button
            type="button"
            onClick={() => onNavigate(card.navTarget!)}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#D4A853]/15 border border-[#D4A853]/40 text-[#E7C675] hover:bg-[#D4A853]/25 text-[10px] font-semibold cursor-pointer"
          >
            <span>{card.navTarget.label}</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="p-3 space-y-2">
        {loading ? (
          <div className="py-3 flex items-center justify-center gap-2 text-xs text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-[#E7C675]" />
            <span>Mengecek latensi Sentec PMS...</span>
          </div>
        ) : err ? (
          <p className="text-[11px] text-rose-200 bg-rose-500/15 border border-rose-400/30 rounded-lg px-2.5 py-2">
            {err}
          </p>
        ) : data ? (
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className={`rounded-lg border px-2.5 py-2 ${statusTone}`}>
              <p className="text-[9px] uppercase opacity-80">Status</p>
              <p className="font-bold uppercase flex items-center gap-1">
                <Activity className="w-3.5 h-3.5" />
                <span>{data.status}</span>
              </p>
            </div>
            <div className="rounded-lg border border-[#254578] bg-[#0E2242] px-2.5 py-2">
              <p className="text-[9px] uppercase text-slate-400">Latensi</p>
              <p className="font-bold text-white tabular-nums">
                {data.latencyMs !== null ? `${data.latencyMs} ms` : '—'}
              </p>
            </div>
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => void checkNow()}
          disabled={loading}
          className="w-full min-h-[34px] px-3 py-1.5 rounded-lg bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#E7C675]" />
          <span>Cek Ulang PMS</span>
        </button>
      </div>
    </div>
  );
};
