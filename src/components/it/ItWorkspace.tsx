import React, { useEffect, useMemo, useState } from 'react';
import {
  Database,
  MessageSquare,
  Monitor,
  ShieldCheck,
  Tv,
  Users,
  Wifi,
} from 'lucide-react';
import type { AppTranslation } from '../../i18n/appTranslations';
import type { useSignageAdmin } from '../../hooks/useSignageAdmin';
import type { SupportedLocale } from '../../types/fleet';
import { DashboardTvWorkspace } from '../displaygrid/DashboardTvWorkspace';
import { FeatureManualButton } from '../FeatureManualButton';
import { SignageManager } from '../SignageManager';
import { SpeedtestPanel } from '../SpeedtestPanel';
import { UsersManager } from '../UsersManager';
import { OnlineUsersPanel } from '../dashboard/OnlineUsersPanel';
import { DatabaseSettingsPanel } from './DatabaseSettingsPanel';
import { WhatsAppGatewayPanel } from './WhatsAppGatewayPanel';
import { WifiAnalyzerPanel } from './WifiAnalyzerPanel';

export type ItSubTab =
  | 'signage'
  | 'dashboard-tv'
  | 'it-speedtest'
  | 'it-wifi'
  | 'whatsapp'
  | 'users'
  | 'database';

interface ItWorkspaceProps {
  canSignage: boolean;
  canDashboardTv: boolean;
  canItSpeedtest: boolean;
  canItWifi: boolean;
  canUsers: boolean;
  signage: ReturnType<typeof useSignageAdmin>;
  onPreviewScreen: (slug: string) => void;
  appT: AppTranslation;
  locale: SupportedLocale;
  onChangeLocale: (next: SupportedLocale) => void;
  currentUserEmail?: string;
  onUsersChanged: () => void;
  pendingAccessCount?: number;
  requestedSubTab?: { tab: ItSubTab; nonce: number } | null;
}

export const ItWorkspace: React.FC<ItWorkspaceProps> = ({
  canSignage,
  canDashboardTv,
  canItSpeedtest,
  canItWifi,
  canUsers,
  signage,
  onPreviewScreen,
  appT,
  locale,
  onChangeLocale,
  currentUserEmail,
  onUsersChanged,
  pendingAccessCount = 0,
  requestedSubTab = null,
}) => {
  const visibleSubTabs = useMemo(() => {
    const list: Array<{
      id: ItSubTab;
      label: string;
      icon: typeof Tv;
      badge?: number;
    }> = [];
    if (canSignage) {
      list.push({ id: 'signage', label: appT.nav.signage, icon: Tv });
    }
    if (canDashboardTv) {
      list.push({
        id: 'dashboard-tv',
        label: appT.nav.dashboardTv,
        icon: Monitor,
      });
    }
    if (canItWifi || canItSpeedtest) {
      list.push({
        id: 'it-wifi',
        label: 'Wifi',
        icon: Wifi,
      });
    }
    if (canUsers) {
      list.push({
        id: 'whatsapp',
        label: 'WhatsApp',
        icon: MessageSquare,
      });
      list.push({
        id: 'users',
        label: appT.nav.users,
        icon: Users,
        badge: pendingAccessCount > 0 ? pendingAccessCount : undefined,
      });
      list.push({
        id: 'database',
        label: 'Database',
        icon: Database,
      });
    }
    return list;
  }, [
    appT.nav.dashboardTv,
    appT.nav.signage,
    appT.nav.users,
    canDashboardTv,
    canItSpeedtest,
    canItWifi,
    canSignage,
    canUsers,
    pendingAccessCount,
  ]);

  const [subTab, setSubTab] = useState<ItSubTab>(() => {
    if (canSignage) return 'signage';
    if (canDashboardTv) return 'dashboard-tv';
    if (canItWifi || canItSpeedtest) return 'it-wifi';
    return 'users';
  });

  useEffect(() => {
    if (
      visibleSubTabs.length > 0 &&
      !visibleSubTabs.some((t) => t.id === subTab)
    ) {
      setSubTab(visibleSubTabs[0].id);
    }
  }, [subTab, visibleSubTabs]);

  useEffect(() => {
    if (!requestedSubTab) return;
    const mappedTab: ItSubTab =
      requestedSubTab.tab === 'it-speedtest' ? 'it-wifi' : requestedSubTab.tab;
    if (visibleSubTabs.some((t) => t.id === mappedTab)) {
      setSubTab(mappedTab);
    }
  }, [requestedSubTab, visibleSubTabs]);

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0 max-w-full">
      {/* Compact Unified IT Navigation Header */}
      <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3.5 sm:p-5 space-y-3 overflow-hidden">
        <div className="flex items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold text-white leading-tight truncate">
                Menu IT &amp; Sistem
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                {visibleSubTabs.map((t) => t.label).join(' · ')}
              </p>
            </div>
          </div>

          <FeatureManualButton
            feature="it"
            locale={locale}
            compactMobile
            className="!min-h-[36px] !min-w-[36px] !px-2.5"
          />
        </div>

        {visibleSubTabs.length > 1 && (
          <div
            role="tablist"
            aria-label="Sub-menu IT"
            className="grid grid-cols-2 min-[420px]:grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 max-w-full"
          >
            {visibleSubTabs.map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSubTab(tab.id)}
                  className={`min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap min-w-0 border cursor-pointer ${
                    active
                      ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                      : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span
                      className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold tabular-nums inline-flex items-center justify-center leading-none shrink-0 ${
                        active
                          ? 'bg-[#081428] text-[#E7C675]'
                          : 'bg-[#D4A853] text-[#081428]'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {subTab === 'signage' && canSignage && (
        <SignageManager
          screens={signage.screens}
          events={signage.events}
          connectedScreenSlugs={signage.connectedScreenSlugs}
          driveConnected={signage.driveConnected}
          onConnectDrive={signage.connectGoogleDrive}
          onListDriveMedia={signage.listDriveMediaFiles}
          onPickDriveMedia={signage.pickDriveMediaEntry}
          onDeleteDriveFile={signage.deleteDriveMediaFile}
          onCreateScreen={signage.createScreen}
          onUpdateScreen={signage.updateScreen}
          onDeleteScreen={signage.deleteScreen}
          onUploadMedia={signage.uploadMediaFiles}
          onCreateEvent={signage.createEvent}
          onUpdateEvent={signage.updateEvent}
          onDeleteEvent={signage.deleteEvent}
          onPreviewScreen={onPreviewScreen}
          t={appT.signage}
          locale={locale}
        />
      )}

      {subTab === 'dashboard-tv' && canDashboardTv && (
        <DashboardTvWorkspace
          locale={locale}
          onChangeLocale={onChangeLocale}
          appLabels={appT.tvWorkspace}
        />
      )}

      {subTab === 'it-wifi' && (canItWifi || canItSpeedtest) && (
        <section
          aria-label="Wifi"
          className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#1E3A63] items-stretch min-w-0 max-w-full"
        >
          <SpeedtestPanel locale={locale} embedded />
          <WifiAnalyzerPanel locale={locale} embedded />
        </section>
      )}

      {subTab === 'whatsapp' && canUsers && <WhatsAppGatewayPanel />}

      {subTab === 'users' && canUsers && (
        <div className="space-y-4 sm:space-y-5">
          <OnlineUsersPanel isAuthenticated />
          <UsersManager
            currentUserEmail={currentUserEmail}
            onUsersChanged={onUsersChanged}
            locale={locale}
          />
        </div>
      )}

      {subTab === 'database' && canUsers && <DatabaseSettingsPanel />}
    </div>
  );
};

