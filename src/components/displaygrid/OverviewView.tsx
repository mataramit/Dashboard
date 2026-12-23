import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HardDrive,
  LayoutGrid,
  Lock,
  Unlock,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { TranslationDict } from '../../i18n/translations';
import type {
  ActivityLogEntry,
  AlertNotification,
  DeviceStatus,
  ScreenGroup,
  TVDevice,
} from '../../types/fleet';

interface OverviewViewProps {
  devices: TVDevice[];
  groups: ScreenGroup[];
  alerts: AlertNotification[];
  logs: ActivityLogEntry[];
  t: TranslationDict;
  onSelectDevice: (deviceId: string) => void;
  onAcknowledgeAlert: (alertId: string) => void;
  onAcknowledgeAll: () => void;
  onNavigateFleet: () => void;
  onNavigateLogs: () => void;
}

export function OverviewView({
  devices,
  groups,
  alerts,
  logs,
  t,
  onSelectDevice,
  onAcknowledgeAlert,
  onAcknowledgeAll,
  onNavigateFleet,
  onNavigateLogs,
}: OverviewViewProps) {
  const [matrixFilter, setMatrixFilter] = useState<'all' | DeviceStatus>('all');

  const stats = useMemo(() => {
    const online = devices.filter((d) => d.status === 'online').length;
    const warning = devices.filter((d) => d.status === 'warning').length;
    const offline = devices.filter((d) => d.status === 'offline').length;
    const locked = devices.filter((d) => d.lockPolicy.settingsLocked).length;
    const avgRam = Math.round(
      devices.reduce((s, d) => s + d.memoryStorage.ramPercent, 0) / Math.max(1, devices.length)
    );
    const avgStorage = Math.round(
      devices.reduce((s, d) => s + d.memoryStorage.storagePercent, 0) / Math.max(1, devices.length)
    );
    const connectedDevs = devices.filter((d) => d.network.connected);
    const avgSignal = Math.round(
      connectedDevs.reduce((s, d) => s + d.network.signalPercent, 0) /
        Math.max(1, connectedDevs.length)
    );
    return { online, warning, offline, locked, avgRam, avgStorage, avgSignal };
  }, [devices]);

  const filteredDevices = useMemo(() => {
    if (matrixFilter === 'all') return devices;
    return devices.filter((d) => d.status === matrixFilter);
  }, [devices, matrixFilter]);

  const groupedDeviceRows = useMemo(() => {
    const parseUnitNumber = (id: string): number | null => {
      const cleaned = id.replace(/^TV-/i, '').trim();
      const match = cleaned.match(/^(\d+)/);
      return match ? Number.parseInt(match[1], 10) : null;
    };

    const buckets = new Map<number, TVDevice[]>();
    for (const dev of filteredDevices) {
      const num = parseUnitNumber(dev.id);
      const bucketKey = num === null ? Number.POSITIVE_INFINITY : Math.floor(num / 100) * 100;
      const list = buckets.get(bucketKey);
      if (list) {
        list.push(dev);
      } else {
        buckets.set(bucketKey, [dev]);
      }
    }

    return Array.from(buckets.entries())
      .sort(([a], [b]) => a - b)
      .map(([bucketKey, items]) => ({
        key: Number.isFinite(bucketKey) ? String(bucketKey) : 'other',
        devices: items.sort((a, b) => {
          const numA = parseUnitNumber(a.id);
          const numB = parseUnitNumber(b.id);
          if (numA !== null && numB !== null && numA !== numB) return numA - numB;
          if (numA !== null && numB === null) return -1;
          if (numA === null && numB !== null) return 1;
          return a.id.localeCompare(b.id, undefined, { numeric: true });
        }),
      }));
  }, [filteredDevices]);

  const activeAlerts = useMemo(() => alerts.filter((a) => !a.acknowledged), [alerts]);

  const groupNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of groups) map.set(g.id, g.name);
    return map;
  }, [groups]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
            {t.overview.title} ({devices.length} Unit)
          </h2>
        </div>
        <button
          type="button"
          onClick={onNavigateFleet}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#E7C675] hover:text-white whitespace-nowrap shrink-0"
        >
          <span>{t.nav.fleet}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-400">{t.kpi.onlineUnits}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-white font-mono tabular-nums">
              {stats.online}
              <span className="text-sm font-normal text-slate-400"> / {devices.length}</span>
            </span>
            <span className="text-xs font-medium text-emerald-300 inline-flex items-center gap-1 tabular-nums">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {devices.length > 0 ? Math.round((stats.online / devices.length) * 100) : 0}%
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400 font-mono tabular-nums">
            {stats.warning} {t.status.warning} · {stats.offline} {t.status.offline}
          </div>
        </div>

        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-400">{t.kpi.avgMemory}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-white font-mono tabular-nums">
              {stats.avgRam}%
            </span>
            <span className="text-xs text-slate-300 font-mono tabular-nums inline-flex items-center gap-1">
              <HardDrive className="w-3.5 h-3.5 text-[#E7C675]" />
              {stats.avgStorage}% {t.kpi.avgStorage}
            </span>
          </div>
          <div className="mt-3 w-full h-1.5 bg-[#071122] rounded-sm overflow-hidden">
            <div className="h-full bg-[#D4A853] transition-all" style={{ width: `${stats.avgRam}%` }} />
          </div>
        </div>

        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-400">{t.kpi.avgSignal}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-white font-mono tabular-nums">
              {stats.avgSignal}%
            </span>
            <span className="text-xs text-slate-300 inline-flex items-center gap-1">
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              Wi-Fi 2.4 GHz
            </span>
          </div>
          <div className="mt-3 w-full h-1.5 bg-[#071122] rounded-sm overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all"
              style={{ width: `${stats.avgSignal}%` }}
            />
          </div>
        </div>

        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-400">{t.kpi.lockedUnits}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-white font-mono tabular-nums">
              {stats.locked}
              <span className="text-sm font-normal text-slate-400"> / {devices.length}</span>
            </span>
            <span className="text-xs font-medium text-slate-200 inline-flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-[#E7C675]" />
              {t.status.locked}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400 font-mono tabular-nums">
            {devices.length - stats.locked} {t.status.unlocked}
          </div>
        </div>
      </div>

      {/* Interactive Live Fleet Matrix */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h3 className="font-display text-sm font-semibold text-white">
            {t.overview.matrixTitle}
          </h3>
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#071122] border border-[#1E3A63] rounded-xl self-start sm:self-auto">
            {(
              [
                { key: 'all', label: `${t.overview.filterAll} (${devices.length})` },
                { key: 'online', label: `${t.status.online} (${stats.online})` },
                { key: 'warning', label: `${t.status.warning} (${stats.warning})` },
                { key: 'offline', label: `${t.status.offline} (${stats.offline})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setMatrixFilter(tab.key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  matrixFilter === tab.key
                    ? 'bg-[#D4A853] text-[#081428] font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredDevices.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-[#254578] rounded-xl text-xs text-slate-400">
            Belum ada unit Google TV. Klik tombol{' '}
            <strong className="text-[#E7C675]">Tambah &amp; Connect TV</strong> di atas.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2.5">
              {groupedDeviceRows.map((row) => (
                <div
                  key={row.key}
                  className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 gap-2"
                >
                  {row.devices.map((dev) => {
                    const appCount = Array.isArray(dev.installedApps)
                      ? dev.installedApps.length
                      : 0;
                    const playStoreLocked = Boolean(dev.lockPolicy?.blockPlayStore);
                    const tileColor =
                      dev.status === 'offline'
                        ? 'bg-red-500/15 border-red-400/40 text-red-200 hover:bg-red-500/25'
                        : dev.status === 'warning'
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-200 hover:bg-amber-500/25'
                          : 'bg-[#132B52] border-[#254578] text-slate-100 hover:border-[#D4A853] hover:bg-[#193768]';
                    return (
                      <button
                        key={dev.id}
                        type="button"
                        onClick={() => onSelectDevice(dev.id)}
                        title={`${dev.id} · ${dev.name} (${groupNameById.get(dev.groupId) ?? ''}) · ${dev.network.ssid} ${dev.network.signalPercent}% · ${appCount} aplikasi terinstal · Play Store ${playStoreLocked ? 'terkunci' : 'terbuka'}`}
                        className={`border rounded-lg p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] cursor-pointer ${tileColor}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[11px] font-semibold tabular-nums truncate">
                            {dev.id.replace('TV-', '')}
                          </span>
                          {dev.status === 'offline' ? (
                            <WifiOff className="w-3 h-3 text-red-300 shrink-0" />
                          ) : dev.status === 'warning' ? (
                            <AlertTriangle className="w-3 h-3 text-amber-300 shrink-0" />
                          ) : !dev.lockPolicy.settingsLocked ? (
                            <span
                              className="w-1.5 h-1.5 rounded-xs bg-amber-400 shrink-0"
                              title={t.status.unlocked}
                            />
                          ) : (
                            <span className="w-1.5 h-1.5 rounded-xs bg-emerald-400 shrink-0" />
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-1 font-mono text-[10px] tabular-nums">
                          <span className="text-slate-300 truncate">
                            {dev.network.connected
                              ? `${dev.network.signalPercent}%`
                              : 'OFF'}
                          </span>
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <span
                              className="inline-flex items-center gap-0.5 text-slate-200"
                              title={`${appCount} aplikasi terinstal`}
                            >
                              <LayoutGrid className="w-2.5 h-2.5 text-slate-400" />
                              <span>{appCount}</span>
                            </span>
                            {playStoreLocked ? (
                              <span
                                className="inline-flex items-center text-emerald-400"
                                title="Play Store terkunci"
                                aria-label="Play Store terkunci"
                              >
                                <Lock className="w-2.5 h-2.5" />
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center text-amber-400"
                                title="Play Store tidak terkunci"
                                aria-label="Play Store tidak terkunci"
                              >
                                <Unlock className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <LayoutGrid className="w-3 h-3 text-slate-400" />
                <span>Jumlah aplikasi terinstal</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Lock className="w-3 h-3 text-emerald-400" />
                <span>Play Store terkunci</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Unlock className="w-3 h-3 text-amber-400" />
                <span>Play Store terbuka</span>
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Bottom Split: Automated Alerts & Real-Time Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#1E3A63]">
            <h3 className="font-display text-sm font-semibold text-white tabular-nums">
              {t.overview.recentAlerts} ({activeAlerts.length})
            </h3>
            {activeAlerts.length > 0 && (
              <button
                type="button"
                onClick={onAcknowledgeAll}
                className="text-xs font-medium text-[#E7C675] hover:text-white whitespace-nowrap shrink-0"
              >
                {t.overview.acknowledgeAll}
              </button>
            )}
          </div>

          <div className="divide-y divide-[#1E3A63] mt-1">
            {activeAlerts.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                {t.overview.noActiveAlerts}
              </div>
            ) : (
              activeAlerts.slice(0, 6).map((alt) => (
                <div key={alt.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      {alt.severity === 'critical' ? (
                        <WifiOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      )}
                      <span className="font-mono font-semibold text-white">{alt.deviceId}</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span className="font-medium text-slate-200 truncate">{alt.deviceName}</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span className="text-slate-400 truncate">{alt.groupName}</span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1">{alt.message}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectDevice(alt.deviceId)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768] whitespace-nowrap"
                    >
                      {t.overview.inspectUnit}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlert(alt.id)}
                      className="px-2.5 py-1.5 text-xs font-medium text-[#E7C675] hover:text-white whitespace-nowrap"
                    >
                      {t.overview.acknowledge}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#1E3A63]">
            <h3 className="font-display text-sm font-semibold text-white">
              {t.overview.liveLogsTitle}
            </h3>
            <button
              type="button"
              onClick={onNavigateLogs}
              className="text-xs font-medium text-[#E7C675] hover:text-white whitespace-nowrap shrink-0"
            >
              {t.overview.viewAllLogs}
            </button>
          </div>

          <div className="divide-y divide-[#1E3A63] mt-1">
            {logs.slice(0, 7).map((entry) => (
              <div key={entry.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`font-medium ${
                        entry.severity === 'critical'
                          ? 'text-red-300'
                          : entry.severity === 'warning'
                            ? 'text-amber-300'
                            : 'text-white'
                      }`}
                    >
                      {entry.action}
                    </span>
                    {entry.deviceId && (
                      <>
                        <span className="text-slate-500" aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => onSelectDevice(entry.deviceId!)}
                          className="font-mono text-[#E7C675] hover:text-white hover:underline"
                        >
                          {entry.deviceId}
                        </button>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">{entry.details}</p>
                </div>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                  {new Date(entry.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
