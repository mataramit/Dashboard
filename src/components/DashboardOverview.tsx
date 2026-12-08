import React from 'react';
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
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  pmsCurrent,
  pmsChecking,
  onRefreshPms,
  t = appTranslations.id,
  locale = 'id',
}) => {
  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex items-center justify-end">
        <FeatureManualButton feature="dashboard" locale={locale} />
      </div>

      <PmsStatusBar
        current={pmsCurrent}
        isChecking={pmsChecking}
        onRefresh={onRefreshPms}
        t={t.pms}
      />

      <TranslatorPanel t={t.translator} locale={locale} />

      <DashboardRemoteHostCard />
    </div>
  );
};

