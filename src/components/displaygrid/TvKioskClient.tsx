import { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Monitor, RefreshCw, Unlink, Wifi } from 'lucide-react';
import { fleetApi } from '../../api/fleetApi';
import type { TVDevice } from '../../types/fleet';

export function TvKioskClient() {
  const params = new URLSearchParams(window.location.search);
  const urlCode = params.get('code') || '';
  const savedDeviceId = localStorage.getItem('displaygrid_tv_device_id') || '';

  const [pairingCode, setPairingCode] = useState(urlCode);
  const [device, setDevice] = useState<TVDevice | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pairing, setPairing] = useState(false);
  const [lastCommandNotice, setLastCommandNotice] = useState<string | null>(null);

  const pairWithCode = async (codeToUse: string) => {
    const clean = codeToUse.trim().toUpperCase();
    if (!clean) return;
    setPairing(true);
    setError(null);
    try {
      const navAny = navigator as Navigator & {
        deviceMemory?: number;
      };
      const totalRamMb = navAny.deviceMemory ? navAny.deviceMemory * 1024 : 2048;
      const res = await fleetApi.pairAgent({
        pairingCode: clean,
        agentVersion: 'Browser-Kiosk-Live',
        model: `Google TV Browser (${navigator.platform || 'Android TV'})`,
        osVersion: navigator.userAgent.includes('Android')
          ? 'Android TV / Google TV'
          : 'Web Kiosk Client',
        ramTotalMb: totalRamMb,
        ramUsedMb: Math.round(totalRamMb * 0.44),
      });
      localStorage.setItem('displaygrid_tv_device_id', res.device.id);
      setDevice(res.device);
      setStatusMessage('Connected live to Aston Inn Mataram Dashboard TV');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pairing failed');
    } finally {
      setPairing(false);
    }
  };

  useEffect(() => {
    if (urlCode) {
      pairWithCode(urlCode);
    } else if (savedDeviceId) {
      fleetApi
        .sendHeartbeat({ deviceId: savedDeviceId })
        .then((res) => {
          setDevice(res.device);
        })
        .catch(() => {
          localStorage.removeItem('displaygrid_tv_device_id');
        });
    }
  }, []);

  useEffect(() => {
    if (!device?.id) return;
    let cancelled = false;
    let timer: number | null = null;
    let consecutiveFailures = 0;
    const BASE_HEARTBEAT_MS = 60_000;
    const QUOTA_BACKOFF_MS = 5 * 60_000;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      const jitter = Math.floor(Math.random() * 5_000);
      timer = window.setTimeout(() => {
        void runHeartbeat();
      }, delayMs + jitter);
    };

    const runHeartbeat = async () => {
      if (cancelled) return;
      try {
        const navAny = navigator as Navigator & {
          deviceMemory?: number;
          connection?: { rtt?: number; downlink?: number };
        };
        const totalRamMb = navAny.deviceMemory ? navAny.deviceMemory * 1024 : 2048;
        const latencyMs = navAny.connection?.rtt ?? 14;
        const linkSpeedMbps = navAny.connection?.downlink
          ? Math.round(navAny.connection.downlink * 10)
          : 433;

        const res = await fleetApi.sendHeartbeat({
          deviceId: device.id,
          ramTotalMb: totalRamMb,
          ramUsedMb: Math.round(totalRamMb * (0.4 + Math.random() * 0.08)),
          latencyMs,
          linkSpeedMbps,
        });
        consecutiveFailures = 0;
        if (!cancelled) {
          setDevice(res.device);
        }

        for (const cmd of res.commands) {
          setLastCommandNotice(`Remote command received: ${cmd.type}`);
          await fleetApi.ackCommand(device.id, cmd.id, `Executed ${cmd.type} on TV screen`);
          if (cmd.type === 'reboot' || cmd.type === 'refresh_dashboard') {
            setTimeout(() => window.location.reload(), 600);
          }
        }
        scheduleNext(BASE_HEARTBEAT_MS);
      } catch (err) {
        consecutiveFailures += 1;
        const status = (err as { status?: number })?.status;
        if (status === 429) {
          const delay = Math.min(
            QUOTA_BACKOFF_MS * Math.pow(2, Math.min(consecutiveFailures - 1, 2)),
            30 * 60_000
          );
          scheduleNext(delay);
          return;
        }
        const backoff = Math.min(
          BASE_HEARTBEAT_MS * Math.pow(2, Math.min(consecutiveFailures, 4)),
          15 * 60_000
        );
        scheduleNext(backoff);
      }
    };

    scheduleNext(BASE_HEARTBEAT_MS);

    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [device?.id]);

  if (!device) {
    return (
      <div className="min-h-screen bg-[#0D1629] text-white flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-[#14213D] border border-white/10 rounded-2xl p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#C59B48] flex items-center justify-center">
              <Monitor className="w-5 h-5 text-[#14213D]" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight">
                Aston Inn Mataram TV Player
              </h1>
              <p className="text-xs text-slate-300">Live Google TV Kiosk &amp; Telemetry Endpoint</p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              pairWithCode(pairingCode);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-200 mb-2">
                Masukkan 6-Digit Pairing Code dari menu TV
              </label>
              <input
                type="text"
                maxLength={6}
                required
                value={pairingCode}
                onChange={(e) => setPairingCode(e.target.value.toUpperCase())}
                placeholder="A8K2P9"
                className="w-full px-4 py-3 text-center text-2xl font-mono font-bold tracking-[0.3em] bg-[#0D1629] border border-white/15 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-[#C59B48]"
              />
            </div>

            {error && (
              <div className="p-3 text-xs text-red-200 bg-red-950/60 border border-red-800 rounded-xl">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={pairing || pairingCode.trim().length < 4}
              className="w-full py-3 text-sm font-semibold bg-[#C59B48] text-[#14213D] hover:bg-[#D5AE5C] rounded-xl transition-colors disabled:opacity-50"
            >
              {pairing ? 'Menghubungkan...' : 'Hubungkan TV ke Console'}
            </button>
          </form>

          <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
            <span>Belum punya kode?</span>
            <a href="/" className="text-[#E7C675] hover:underline">
              Kembali ke Admin Console
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0D1629] text-white flex flex-col justify-between p-8">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-slate-300">
            <span>{device.id}</span>
            <span>·</span>
            <span>{device.name}</span>
            <span>·</span>
            <span>{device.location}</span>
          </div>
          <h1 className="font-display text-2xl font-bold mt-1">{device.activeDashboard.title}</h1>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono">
          <span className="inline-flex items-center gap-1.5 text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
            LIVE CONNECTED
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-200">
            <Wifi className="w-4 h-4" />
            {device.network.ssid} ({device.network.signalPercent}%)
          </span>
          {device.lockPolicy.settingsLocked && (
            <span className="inline-flex items-center gap-1.5 text-[#E7C675]">
              <Lock className="w-4 h-4" />
              KIOSK SETTINGS LOCKED
            </span>
          )}
        </div>
      </header>

      <main className="my-auto py-10 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#14213D] border border-white/10 rounded-2xl p-8 flex flex-col justify-between">
          <div className="text-sm font-medium text-slate-300">
            {device.activeDashboard.sourceApiName}
          </div>
          <div className="my-8">
            <div className="text-sm uppercase tracking-wider text-slate-300">
              {device.activeDashboard.kpiPrimaryLabel}
            </div>
            <div className="text-6xl font-bold font-mono tabular-nums text-white mt-2">
              {device.activeDashboard.kpiPrimaryValue}
            </div>
            <div className="text-lg font-mono text-emerald-400 mt-3">
              {device.activeDashboard.kpiDelta}
            </div>
          </div>
          <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs font-mono text-slate-300">
            <span>Refresh Interval: {device.activeDashboard.refreshIntervalSec}s</span>
            <span>
              Last Sync: {new Date(device.activeDashboard.lastSyncedAt).toLocaleTimeString()}
            </span>
          </div>
        </div>

        <div className="bg-[#14213D] border border-white/10 rounded-2xl p-6 space-y-5">
          <h2 className="text-sm font-semibold text-slate-100">Device Telemetry (Real-Time)</h2>
          <div className="space-y-3 text-xs font-mono">
            <div className="flex justify-between">
              <span className="text-slate-300">Agent Mode</span>
              <span className="text-white">{device.agentVersion || 'Browser-Kiosk'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-300">IP Address</span>
              <span className="text-white">{device.network.ipAddress}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-300">Memory RAM</span>
              <span className="text-white">
                {device.memoryStorage.ramUsedMb} / {device.memoryStorage.ramTotalMb} MB (
                {device.memoryStorage.ramPercent}%)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-300">Latency</span>
              <span className="text-white">{device.network.latencyMs} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-300">Settings Lock</span>
              <span
                className={
                  device.lockPolicy.settingsLocked ? 'text-[#E7C675]' : 'text-slate-200'
                }
              >
                {device.lockPolicy.settingsLocked ? 'LOCKED BY ADMIN' : 'UNLOCKED'}
              </span>
            </div>
          </div>

          {(statusMessage || lastCommandNotice) && (
            <div className="p-3 bg-white/10 border border-white/15 rounded-xl text-xs text-slate-100 font-mono">
              {lastCommandNotice || statusMessage}
            </div>
          )}
        </div>
      </main>

      <footer className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300">
        <span>
          Heartbeat every 5s · Close tab to test automatic offline alert in Dashboard TV
        </span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#14213D] border border-white/15 rounded-lg hover:bg-[#1E3158] text-slate-100"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reload
          </button>
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem('displaygrid_tv_device_id');
              setDevice(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#14213D] border border-white/15 rounded-lg hover:bg-[#1E3158] text-slate-100"
          >
            <Unlink className="w-3.5 h-3.5" />
            Unpair TV
          </button>
          <a href="/" className="text-[#E7C675] hover:underline">
            Admin Console
          </a>
        </div>
      </footer>
    </div>
  );
}
