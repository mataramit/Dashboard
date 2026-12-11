import React from 'react';
import { appTranslations, type AppTranslation } from '../i18n/appTranslations';
import type { SupportedLocale } from '../types/fleet';
import { DashboardRemoteHostCard } from '../aston-remote/components/DashboardRemoteHostCard';
import { FileToPdfConverter } from './FileToPdfConverter';
import { TranslatorPanel } from './TranslatorPanel';

interface DashboardOverviewProps {
  t?: AppTranslation;
  locale?: SupportedLocale;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  t = appTranslations.id,
  locale = 'id',
}) => {
  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      <TranslatorPanel t={t.translator} locale={locale} />

      <FileToPdfConverter locale={locale} />

      <DashboardRemoteHostCard />
    </div>
  );
};
