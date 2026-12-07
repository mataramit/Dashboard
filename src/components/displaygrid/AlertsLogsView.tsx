import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, WifiOff } from 'lucide-react';
import type { TranslationDict } from '../../i18n/translations';
import type { ActivityLogEntry, AlertNotification, LogCategory } from '../../types/fleet';

interface AlertsLogsViewProps {
  alerts: AlertNotification[];
  logs: ActivityLogEntry[];
  t: TranslationDict;
  onSelectDevice: (deviceId: string) => void;
  onAcknowledgeAlert: (alertId: string) => void;
  onAcknowledgeAll: () => void;
}

export function AlertsLogsView({
  alerts,
  logs,
  t,
  onSelectDevice,
  onAcknowledgeAlert,
  onAcknowledgeAll,
}: AlertsLogsViewProps) {
  const [catFilter, setCatFilter] = useState<'all' | LogCategory>('all');

  const filteredLogs = useMemo(() => {
    if (catFilter === 'all') return logs;
    return logs.filter((l) => l.category === catFilter);
  }, [logs, catFilter]);

  const unackCount = alerts.filter((a) => !a.acknowledged).length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-white">{t.alertsLogs.title}</h2>
      </div>

      {/* Automated Offline & Technical Fault Alerts */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5">
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#1E3A63]">
          <h3 className="font-display text-sm font-semibold text-white tabular-nums">
            {t.alertsLogs.activeIncidents} ({unackCount} active / {alerts.length} total)
          </h3>
          {unackCount > 0 && (
            <button
              type="button"
              onClick={onAcknowledgeAll}
              className="text-xs font-medium text-[#E7C675] hover:text-white"
            >
              {t.overview.acknowledgeAll}
            </button>
          )}
        </div>

        <div className="divide-y divide-[#1E3A63] mt-1">
          {alerts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              {t.overview.noActiveAlerts}
            </div>
          ) : (
            alerts.map((alt) => (
              <div
                key={alt.id}
                className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  alt.acknowledged ? 'opacity-60' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {alt.severity === 'critical' ? (
                      <WifiOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    )}
                    <span className="font-mono font-semibold text-white">{alt.deviceId}</span>
                    <span className="text-slate-500" aria-hidden="true">·</span>
                    <span className="font-medium text-slate-200">{alt.deviceName}</span>
                    <span className="text-slate-500" aria-hidden="true">·</span>
                    <span className="text-slate-400">{alt.groupName}</span>
                    <span className="text-slate-500" aria-hidden="true">·</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {new Date(alt.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1">{alt.message}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectDevice(alt.deviceId)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768]"
                  >
                    {t.overview.inspectUnit}
                  </button>
                  {!alt.acknowledged ? (
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlert(alt.id)}
                      className="px-2.5 py-1.5 text-xs font-medium text-[#E7C675] hover:text-white"
                    >
                      {t.overview.acknowledge}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      OK
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Real-Time Activity Stream */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1E3A63] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-display text-sm font-semibold text-white">
            {t.alertsLogs.activityStream}
          </h3>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#071122] border border-[#1E3A63] rounded-xl">
            {(
              [
                { id: 'all', label: t.alertsLogs.allCategories },
                { id: 'network', label: 'Network' },
                { id: 'apps', label: 'Apps' },
                { id: 'security', label: 'Security' },
                { id: 'schedule', label: 'Schedule' },
                { id: 'api', label: 'API Sync' },
                { id: 'system', label: 'System' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatFilter(cat.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  catFilter === cat.id
                    ? 'bg-[#D4A853] text-[#081428] font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#071122] border-b border-[#1E3A63] text-slate-400 font-semibold">
                <th className="py-2.5 px-5">Time</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Device</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Details</th>
                <th className="py-2.5 px-5">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E3A63]">
              {filteredLogs.slice(0, 60).map((entry) => (
                <tr key={entry.id} className="hover:bg-[#132B52]">
                  <td className="py-2.5 px-5 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-300 whitespace-nowrap">
                    {entry.category}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {entry.deviceId ? (
                      <button
                        type="button"
                        onClick={() => onSelectDevice(entry.deviceId!)}
                        className="font-mono font-semibold text-[#E7C675] hover:text-white hover:underline"
                      >
                        {entry.deviceId}
                      </button>
                    ) : (
                      <span className="text-slate-400">{entry.deviceName ?? 'Fleet'}</span>
                    )}
                  </td>
                  <td
                    className={`py-2.5 px-4 font-medium whitespace-nowrap ${
                      entry.severity === 'critical'
                        ? 'text-red-300'
                        : entry.severity === 'warning'
                          ? 'text-amber-300'
                          : 'text-white'
                    }`}
                  >
                    {entry.action}
                  </td>
                  <td className="py-2.5 px-4 text-slate-300 max-w-md truncate">{entry.details}</td>
                  <td className="py-2.5 px-5 font-mono text-slate-400 whitespace-nowrap">{entry.actor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
