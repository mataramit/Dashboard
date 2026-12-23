import React, { useMemo, useState } from 'react';
import {
  FileText,
  Languages,
  Monitor,
  Quote,
  Smile,
  Sparkles,
} from 'lucide-react';
import { getDailyInspiration } from '../data/dailyInspiration';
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
  const daily = useMemo(() => getDailyInspiration(), []);

  const DailyIcon =
    daily.item.type === 'pantun'
      ? Sparkles
      : daily.item.type === 'joke'
        ? Smile
        : Quote;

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
      <section
        aria-label={daily.typeLabel}
        className="relative overflow-hidden bg-gradient-to-br from-[#0E2242] via-[#112A52] to-[#0B1B36] border border-[#254578] rounded-2xl px-4 py-4 sm:px-6 sm:py-5"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full bg-[#D4A853]/10 blur-2xl"
        />
        <div className="relative flex items-start gap-3 sm:gap-4">
          <div className="w-9 h-9 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/35 text-[#E7C675] flex items-center justify-center shrink-0 mt-0.5">
            <DailyIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#E7C675]">
                {daily.typeLabel}
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {daily.dateLabel}
              </span>
            </div>
            <p className="text-sm sm:text-[15px] leading-relaxed text-slate-100 whitespace-pre-line font-medium">
              {daily.item.text}
            </p>
          </div>
        </div>
      </section>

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

