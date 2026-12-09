import React from 'react';
import { LogIn, UserPlus } from 'lucide-react';
import { appTranslations, type AppTranslation } from '../i18n/appTranslations';
import type { PmsStatusResult } from '../types';
import type { SupportedLocale } from '../types/fleet';
import { DashboardRemoteHostCard } from '../aston-remote/components/DashboardRemoteHostCard';
import { FeatureManualButton } from './FeatureManualButton';
import { PmsStatusBar } from './PmsStatusBar';
import { TranslatorPanel } from './TranslatorPanel';

interface DashboardOverviewProps {
  pmsCurrent: PmsStatusResult | null;
  pmsChecking: boolean;
  onRefreshPms: () => void;
  t?: AppTranslation;
  locale?: SupportedLocale;
  canRequestAccess?: boolean;
  onOpenRequestAccess?: () => void;
  onOpenLogin?: () => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  pmsCurrent,
  pmsChecking,
  onRefreshPms,
  t = appTranslations.id,
  locale = 'id',
  canRequestAccess = false,
  onOpenRequestAccess,
  onOpenLogin,
}) => {
  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {canRequestAccess && onOpenRequestAccess ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenRequestAccess}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>{t.nav.requestAccess}</span>
            </button>
            {onOpenLogin && (
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-slate-100 text-xs font-semibold whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
                <span>{t.nav.login}</span>
              </button>
            )}
          </div>
        ) : (
          <div />
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
          <PmsStatusBar
            compact
            current={pmsCurrent}
            isChecking={pmsChecking}
            onRefresh={onRefreshPms}
            t={t.pms}
          />
          <FeatureManualButton feature="dashboard" locale={locale} />
        </div>
      </div>

      <TranslatorPanel t={t.translator} locale={locale} />

      <DashboardRemoteHostCard />
    </div>
  );
};
