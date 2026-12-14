import React, { useState } from 'react';
import { FileText, Languages, Monitor } from 'lucide-react';
import { appTranslations, type AppTranslation } from '../i18n/appTranslations';
import type { SupportedLocale } from '../types/fleet';
import { DashboardRemoteHostCard } from '../aston-remote/components/DashboardRemoteHostCard';
import { FileToPdfConverter } from './FileToPdfConverter';
import { TranslatorPanel } from './TranslatorPanel';

interface DashboardOverviewProps {
  t?: AppTranslation;
  locale?: SupportedLocale;
}

type DashboardToolTab = 'translator' | 'pdf' | 'remote';

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  t = appTranslations.id,
  locale = 'id',
}) => {
  const isId = locale === 'id';
  const [activeTool, setActiveTool] = useState<DashboardToolTab>('translator');

  const tabs: Array<{
    key: DashboardToolTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: 'translator',
      label: isId ? 'Terjemahan' : 'Translator',
      icon: Languages,
    },
    {
      key: 'pdf',
      label: isId ? 'File ke PDF' : 'File to PDF',
      icon: FileText,
    },
    {
      key: 'remote',
      label: isId ? 'Remote PC' : 'Remote Host',
      icon: Monitor,
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0 max-w-full">
      <nav
        aria-label={isId ? 'Menu Alat Dashboard' : 'Dashboard Tool Menu'}
        className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-1.5 grid grid-cols-3 sm:inline-flex gap-1.5 w-full sm:w-auto"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTool === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTool(tab.key)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[40px] px-2 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                isActive
                  ? 'bg-[#132B52] text-[#E7C675] border border-[#254578]'
                  : 'text-slate-300 hover:text-white hover:bg-[#132B52]/50 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {activeTool === 'translator' && (
        <TranslatorPanel t={t.translator} locale={locale} />
      )}

      {activeTool === 'pdf' && <FileToPdfConverter locale={locale} />}

      {activeTool === 'remote' && <DashboardRemoteHostCard />}
    </div>
  );
};

