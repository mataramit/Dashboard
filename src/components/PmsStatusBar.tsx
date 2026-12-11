import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { appTranslations, type AppTranslation } from '../i18n/appTranslations';
import type { PmsStatusResult } from '../types';
import { SignalBars } from './SignalBars';

interface PmsStatusBarProps {
  current: PmsStatusResult | null;
  isChecking: boolean;
  onRefresh: () => void;
  t?: AppTranslation['pms'];
  compact?: boolean;
  iconOnly?: boolean;
}

function getSimpleStatusLabel(
  current: PmsStatusResult | null,
  isChecking: boolean,
  t: AppTranslation['pms']
): { text: string; colorClass: string } {
  if (!current && isChecking) {
    return { text: t.checking, colorClass: 'text-slate-200' };
  }
  if (!current || current.status === 'offline' || current.latencyMs === null) {
    return { text: t.offline, colorClass: 'text-red-300' };
  }
  if (current.latencyMs <= 120) {
    return { text: t.excellent, colorClass: 'text-emerald-300' };
  }
  if (current.latencyMs <= 240) {
    return { text: t.smooth, colorClass: 'text-emerald-300' };
  }
  if (current.latencyMs <= 420) {
    return { text: t.slow, colorClass: 'text-amber-300' };
  }
  return { text: t.weak, colorClass: 'text-red-300' };
}

export const PmsStatusBar: React.FC<PmsStatusBarProps> = ({
  current,
  isChecking,
  onRefresh,
  t = appTranslations.id.pms,
  compact = false,
  iconOnly = false,
}) => {
  const [imgError, setImgError] = useState(false);
  const statusInfo = getSimpleStatusLabel(current, isChecking, t);

  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={onRefresh}
        disabled={isChecking}
        aria-label={t.ariaLabel}
        title={`${t.ariaLabel} (${current?.host || 'apse1.pms.sentec.io'})`}
        className="inline-flex items-center justify-center min-h-[34px] sm:min-h-[40px] min-w-[34px] sm:min-w-[40px] px-1.5 sm:px-2 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-70 transition-colors shrink-0 cursor-pointer"
      >
        <SignalBars
          status={current ? current.status : 'checking'}
          latencyMs={current?.latencyMs ?? null}
          size="sm"
          surface="dark"
        />
      </button>
    );
  }

  if (compact) {
    return (
      <div
        role="status"
        aria-label={t.ariaLabel}
        title={`${t.ariaLabel} (${current?.host || 'apse1.pms.sentec.io'})`}
        className="inline-flex items-center gap-2 min-h-[38px] px-2.5 py-1 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-100 max-w-full shrink-0"
      >
        <SignalBars
          status={current ? current.status : 'checking'}
          latencyMs={current?.latencyMs ?? null}
          size="sm"
          surface="dark"
        />
        <span className="text-[11px] font-semibold text-slate-300">
          Sentec
        </span>
        <span className="font-mono text-xs font-semibold text-white tabular-nums whitespace-nowrap">
          {current?.latencyMs !== null && current?.latencyMs !== undefined
            ? `${current.latencyMs}ms`
            : '--'}
        </span>
        <span
          className={`text-[11px] font-semibold whitespace-nowrap ${statusInfo.colorClass}`}
        >
          {statusInfo.text}
        </span>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isChecking}
          aria-label={t.recheckAria}
          title={t.recheckAria}
          className="min-h-[26px] min-w-[26px] -mr-1 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-[#193768] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label={t.ariaLabel}
      className="relative overflow-hidden rounded-2xl bg-[#0E2242] border border-[#1E3A63] text-white"
    >
      {/* Background Hospitality Photo with Fallback */}
      {!imgError && (
        <img
          src="/src/assets/images/aston_inn_mataram_lobby_1794808714174.jpg"
          alt="Lobby Aston Inn Mataram"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
      )}

      {/* Measured Dark Navy Scrim for WCAG AA Contrast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-[#071122]/94 via-[#0E2242]/88 to-[#0B1B36]/82"
      />

      <div className="relative z-10 px-4 py-5 sm:px-7 sm:py-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 sm:gap-5">
        {/* Aston Inn Mataram Hospitality Title */}
        <div className="space-y-1 max-w-xl min-w-0">
          <p className="text-xs font-medium tracking-wide text-[#E7C675]">
            {t.tagline}
          </p>
          <h1 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-white">
            Aston Inn Mataram - Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            {t.subtitle}
          </p>
        </div>

        {/* Simple Merged PMS Connection Status */}
        <div className="flex items-center justify-between sm:justify-start gap-3 sm:gap-4 rounded-xl bg-[#071122]/80 backdrop-blur-md border border-[#254578] px-3.5 py-3 sm:px-5 sm:py-3.5 shrink-0 max-w-full">
          <div className="flex items-center gap-3 min-w-0">
            <SignalBars
              status={current ? current.status : 'checking'}
              latencyMs={current?.latencyMs ?? null}
              size="lg"
              surface="dark"
            />

            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="font-mono text-lg sm:text-2xl font-semibold text-white tabular-nums">
                  {current?.latencyMs !== null && current?.latencyMs !== undefined
                    ? `${current.latencyMs} ms`
                    : '-- ms'}
                </span>
                <span className={`text-xs sm:text-sm font-semibold ${statusInfo.colorClass}`}>
                  {statusInfo.text}
                </span>
              </div>
              <p className="font-mono text-[11px] sm:text-xs text-slate-300 truncate">
                apse1.pms.sentec.io
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isChecking}
            aria-label={t.recheckAria}
            title={t.recheckAria}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-200 hover:text-white hover:bg-white/10 disabled:opacity-50 transition-colors shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </section>
  );
};
