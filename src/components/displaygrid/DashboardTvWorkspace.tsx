import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  Globe,
  Layers,
  LayoutGrid,
  Monitor,
  Plug,
  RefreshCw,
  Tv,
} from 'lucide-react';
import { fleetApi } from '../../api/fleetApi';
import { appTranslations, type AppTranslation } from '../../i18n/appTranslations';
import { SUPPORTED_LOCALES, translations } from '../../i18n/translations';
import type { FleetSnapshot, SupportedLocale } from '../../types/fleet';
import { FeatureManualButton } from '../FeatureManualButton';
import { AddTvModal } from './AddTvModal';
import { AlertsLogsView } from './AlertsLogsView';
import { DeviceInspectorDrawer } from './DeviceInspectorDrawer';
import { FleetTableView } from './FleetTableView';
import { OverviewView } from './OverviewView';
import { ScreenGroupsView } from './ScreenGroupsView';
import { TvSetupGuideView } from './TvSetupGuideView';

type SubTab = 'overview' | 'fleet' | 'groups' | 'alerts' | 'tvsetup';

interface DashboardTvWorkspaceProps {
  locale?: SupportedLocale;
  onChangeLocale?: (nextLocale: SupportedLocale) => void;
  appLabels?: AppTranslation['tvWorkspace'];
}

export function DashboardTvWorkspace({
  locale: controlledLocale,
  onChangeLocale,
  appLabels = appTranslations.id.tvWorkspace,
}: DashboardTvWorkspaceProps = {}) {
  const [snapshot, setSnapshot] = useState<FleetSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<SubTab>('overview');
  const [internalLocale, setInternalLocale] = useState<SupportedLocale>('id');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [fleetGroupFilter, setFleetGroupFilter] = useState<string>('all');
  const [openAddTv, setOpenAddTv] = useState(false);

  const locale = controlledLocale ?? internalLocale;
  const handleLocaleChange = (nextLocale: SupportedLocale) => {
    setInternalLocale(nextLocale);
    onChangeLocale?.(nextLocale);
  };

  const t = translations[locale];

  const loadInitialFleet = useCallback(() => {
    setLoading(true);
    setError(null);
    fleetApi
      .getFleet()
      .then((data) => {
        setSnapshot(data);
        setLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : appLabels.connectErrorDesc);
        setLoading(false);
      });
  }, [appLabels.connectErrorDesc]);

  useEffect(() => {
    let active = true;
    let pollTimer: number | null = null;
    let eventSource: EventSource | null = null;
    let sseErrors = 0;

    const scheduleFallbackPoll = (delayMs = 120_000) => {
      if (!active || pollTimer !== null) return;
      pollTimer = window.setTimeout(() => {
        pollTimer = null;
        if (!active) return;
        if (document.visibilityState !== 'visible') {
          scheduleFallbackPoll(120_000);
          return;
        }
        fleetApi
          .getFleet()
          .then((data) => {
            if (active) {
              setSnapshot(data);
              setLoading(false);
              setError(null);
            }
            scheduleFallbackPoll(120_000);
          })
          .catch((err) => {
            const status = (err as { status?: number })?.status;
            scheduleFallbackPoll(status === 429 ? 5 * 60_000 : 120_000);
          });
      }, delayMs);
    };

    fleetApi
      .getFleet()
      .then((data) => {
        if (!active) return;
        setSnapshot(data);
        setLoading(false);

        eventSource = new EventSource('/api/stream', { withCredentials: true });
        eventSource.addEventListener('snapshot', (ev) => {
          sseErrors = 0;
          try {
            const parsed = JSON.parse((ev as MessageEvent).data) as FleetSnapshot;
            if (active) {
              setSnapshot(parsed);
              setLoading(false);
              setError(null);
            }
          } catch {
            // ignore malformed chunk
          }
        });

        eventSource.onerror = () => {
          sseErrors += 1;
          if (sseErrors >= 2) {
            eventSource?.close();
            eventSource = null;
            scheduleFallbackPoll(120_000);
          }
        };
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : appLabels.connectErrorDesc);
        setLoading(false);
        const status = (err as { status?: number })?.status;
        scheduleFallbackPoll(status === 429 ? 5 * 60_000 : 120_000);
      });

    return () => {
      active = false;
      eventSource?.close();
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
    };
  }, [appLabels.connectErrorDesc]);

  const selectedDevice = useMemo(() => {
    if (!snapshot || !selectedDeviceId) return null;
    return snapshot.devices.find((d) => d.id === selectedDeviceId) ?? null;
  }, [snapshot, selectedDeviceId]);

  const unreadAlertCount = useMemo(() => {
    if (!snapshot) return 0;
    return snapshot.alerts.filter((a) => !a.acknowledged).length;
  }, [snapshot]);

  const onlineCount = useMemo(() => {
    if (!snapshot) return 0;
    return snapshot.devices.filter((d) => d.status === 'online').length;
  }, [snapshot]);

  if (loading && !snapshot) {
    return (
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-6 space-y-3">
        <div className="h-4 w-48 bg-[#132B52] rounded animate-pulse" />
        <div className="h-3 w-full bg-[#132B52] rounded animate-pulse" />
        <div className="h-3 w-4/5 bg-[#132B52] rounded animate-pulse" />
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <div className="bg-[#0E2242] border border-red-400/35 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold text-white">
            {appLabels.connectErrorTitle}
          </h2>
          <p className="text-sm text-red-200 mt-1">
            {error ?? appLabels.connectErrorDesc}
          </p>
        </div>
        <button
          type="button"
          onClick={loadInitialFleet}
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {appLabels.retry}
        </button>
      </div>
    );
  }

  const subNavItems: Array<{
    id: SubTab;
    label: string;
    icon: typeof LayoutGrid;
    count?: number;
  }> = [
    { id: 'overview', label: t.nav.overview, icon: LayoutGrid },
    { id: 'fleet', label: t.nav.fleet, icon: Monitor, count: snapshot.devices.length },
    { id: 'groups', label: t.nav.groups, icon: Layers },
    {
      id: 'alerts',
      label: t.nav.alertsLogs,
      icon: Bell,
      count: unreadAlertCount > 0 ? unreadAlertCount : undefined,
    },
    { id: 'tvsetup', label: t.nav.tvSetup, icon: Plug },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Integrated Workspace Toolbar */}
      <section
        aria-label={appLabels.toolbarAria}
        className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
              <Monitor className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-white leading-tight">
                {appLabels.title}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300 mt-0.5">
                <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>{t.header.liveStream}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-[#E7C675] tabular-nums">
                  {onlineCount}/{snapshot.devices.length} Online
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 py-1.5 bg-[#132B52] border border-[#254578] rounded-xl max-w-full">
              <Globe className="w-3.5 h-3.5 text-[#E7C675] shrink-0" aria-hidden="true" />
              <select
                aria-label={t.nav.language}
                value={locale}
                onChange={(e) => handleLocaleChange(e.target.value as SupportedLocale)}
                className="text-xs font-medium text-white bg-transparent focus:outline-none max-w-full"
              >
                {SUPPORTED_LOCALES.map((loc) => (
                  <option key={loc.code} value={loc.code} className="bg-[#0E2242] text-slate-100">
                    {loc.region} · {loc.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setSubTab('alerts')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                unreadAlertCount > 0
                  ? 'border-red-400/40 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                  : 'border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768]'
              }`}
            >
              <Bell className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.header.alerts}</span>
              <span className="font-mono tabular-nums font-semibold">({unreadAlertCount})</span>
            </button>

            <FeatureManualButton feature="dashboard-tv" locale={locale} />

            <button
              type="button"
              onClick={() => setOpenAddTv(true)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 sm:px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] transition-colors whitespace-nowrap shrink-0"
            >
              <Tv className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.header.addTv}</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation bar */}
        <div className="flex items-center gap-1.5 p-1 bg-[#071122] border border-[#1E3A63] rounded-xl overflow-x-auto">
          {subNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSubTab(item.id);
                  if (item.id !== 'fleet') setFleetGroupFilter('all');
                }}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#D4A853] text-[#081428] font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? 'text-[#081428]' : 'text-[#E7C675]'
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isActive
                        ? 'text-[#081428] font-bold'
                        : item.id === 'alerts'
                          ? 'text-red-300 font-semibold'
                          : 'text-slate-400'
                    }`}
                  >
                    ({item.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Workspace View */}
      {subTab === 'overview' && (
        <OverviewView
          devices={snapshot.devices}
          groups={snapshot.groups}
          alerts={snapshot.alerts}
          logs={snapshot.logs}
          t={t}
          onSelectDevice={(id) => setSelectedDeviceId(id)}
          onAcknowledgeAlert={(id) => fleetApi.acknowledgeAlert(id)}
          onAcknowledgeAll={() => fleetApi.acknowledgeAllAlerts()}
          onNavigateFleet={() => setSubTab('fleet')}
          onNavigateLogs={() => setSubTab('alerts')}
        />
      )}

      {subTab === 'fleet' && (
        <FleetTableView
          devices={snapshot.devices}
          groups={snapshot.groups}
          t={t}
          initialGroupFilter={fleetGroupFilter}
          onSelectDevice={(id) => setSelectedDeviceId(id)}
          onUpdateDevice={async (deviceId, payload) => {
            await fleetApi.updateDevice(deviceId, payload);
          }}
          onBulkLock={async (ids, locked) => {
            await fleetApi.bulkLockPolicy(ids, {
              settingsLocked: locked,
              blockPlayStore: locked,
              blockSystemSettings: false,
              blockWifiChange: false,
              blockAppInstall: false,
              blockUsbDebug: false,
              blockVolumeAndInput: false,
            });
          }}
          onBulkUninstall={async (ids, pkg) => {
            await fleetApi.bulkUninstallApp(ids, pkg);
          }}
          onBulkClearData={async (ids, pkg) => {
            await fleetApi.bulkClearAppData(ids, pkg);
          }}
          onBulkCheckoutReset={async (ids) => {
            await fleetApi.bulkCheckoutReset(ids);
          }}
          onBulkReboot={async (ids) => {
            await fleetApi.bulkDeviceAction(ids, 'reboot');
          }}
          onBulkAssignGroup={async (ids, grpId) => {
            await fleetApi.assignGroup(ids, grpId);
          }}
          onDeleteDevice={async (deviceId) => {
            await fleetApi.deleteDevice(deviceId);
            if (selectedDeviceId === deviceId) setSelectedDeviceId(null);
          }}
          onBulkDelete={async (ids) => {
            await fleetApi.bulkDeleteDevices(ids);
            if (selectedDeviceId && ids.includes(selectedDeviceId)) {
              setSelectedDeviceId(null);
            }
          }}
          onCreateGroup={async (payload) => {
            const res = await fleetApi.createGroup(payload);
            return res.group;
          }}
        />
      )}

      {subTab === 'groups' && (
        <ScreenGroupsView
          groups={snapshot.groups}
          devices={snapshot.devices}
          t={t}
          onCreateGroup={async (payload) => {
            await fleetApi.createGroup(payload);
          }}
          onUpdateGroup={async (groupId, payload) => {
            await fleetApi.updateGroup(groupId, payload);
          }}
          onDeleteGroup={async (groupId) => {
            await fleetApi.deleteGroup(groupId);
          }}
          onApplyGroupPolicy={async (groupId, payload) => {
            await fleetApi.applyGroupPolicy(groupId, payload);
          }}
          onInspectGroupDevices={(groupId) => {
            setFleetGroupFilter(groupId);
            setSubTab('fleet');
          }}
        />
      )}

      {subTab === 'alerts' && (
        <AlertsLogsView
          alerts={snapshot.alerts}
          logs={snapshot.logs}
          t={t}
          onSelectDevice={(id) => setSelectedDeviceId(id)}
          onAcknowledgeAlert={(id) => fleetApi.acknowledgeAlert(id)}
          onAcknowledgeAll={() => fleetApi.acknowledgeAllAlerts()}
        />
      )}

      {subTab === 'tvsetup' && (
        <TvSetupGuideView
          devices={snapshot.devices}
          sheetsSync={snapshot.sheetsSync ?? null}
          onSnapshotUpdate={(next) => setSnapshot(next)}
          onOpenAddTv={() => setOpenAddTv(true)}
          onClearDemo={async () => {
            await fleetApi.clearDemoDevices();
          }}
          onSeedDemo={async () => {
            await fleetApi.seedDemoDevices();
          }}
          onTestAdb={async (ip) => fleetApi.testAdbConnect(ip)}
        />
      )}

      <AddTvModal
        open={openAddTv}
        groups={snapshot.groups}
        onClose={() => setOpenAddTv(false)}
        onEnrollTv={async (payload) => {
          const res = await fleetApi.enrollRealTv(payload);
          return res.device;
        }}
        onCreateGroup={async (payload) => {
          const res = await fleetApi.createGroup(payload);
          return res.group;
        }}
      />

      <DeviceInspectorDrawer
        device={selectedDevice}
        groups={snapshot.groups}
        t={t}
        onClose={() => setSelectedDeviceId(null)}
        onUpdateDevice={async (deviceId, payload) => {
          const res = await fleetApi.updateDevice(deviceId, payload);
          if (res.device.id !== deviceId) {
            setSelectedDeviceId(res.device.id);
          }
        }}
        onUpdateLockPolicy={async (deviceId, policy) => {
          await fleetApi.updateLockPolicy(deviceId, policy);
        }}
        onUninstallApp={async (deviceId, pkg) => {
          await fleetApi.uninstallApp(deviceId, pkg);
        }}
        onClearAppData={async (deviceId, pkg) => {
          await fleetApi.clearAppData(deviceId, pkg);
        }}
        onCheckoutReset={async (deviceId) => {
          await fleetApi.checkoutReset(deviceId);
        }}
        onDeviceAction={async (deviceId, action) => {
          await fleetApi.deviceAction(deviceId, action);
        }}
        onAssignGroup={async (deviceId, groupId) => {
          await fleetApi.assignGroup([deviceId], groupId);
        }}
        onDeleteDevice={async (deviceId) => {
          await fleetApi.deleteDevice(deviceId);
          setSelectedDeviceId(null);
        }}
        onCreateGroup={async (payload) => {
          const res = await fleetApi.createGroup(payload);
          return res.group;
        }}
      />
    </div>
  );
}
