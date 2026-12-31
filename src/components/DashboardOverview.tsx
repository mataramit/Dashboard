import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Languages,
  QrCode,
  Quote,
  Smile,
  Sparkles,
} from 'lucide-react';
import { getDailyInspiration } from '../data/dailyInspiration';
import { appTranslations, type AppTranslation } from '../i18n/appTranslations';
import type { SupportedLocale } from '../types/fleet';
import { FileToPdfConverter } from './FileToPdfConverter';
import { PublicQrScannerView } from './qr/PublicQrScannerView';
import { TranslatorPanel } from './TranslatorPanel';

export type DashboardToolTab = 'translator' | 'pdf' | 'qr';

interface DailyGoldPricesResponse {
  date: string;
  antam: number | null;
  ubs: number | null;
  galeri24: number | null;
  updatedLabel?: string;
}

interface DailyExchangeRatesResponse {
  date: string;
  eur: number | null;
  usd: number | null;
  cny: number | null;
  updatedLabel?: string;
}

function formatGoldPriceCompact(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(value);
}

function msUntilNextWitaMidnight(): number {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Makassar',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const s = Number(parts.find((p) => p.type === 'second')?.value ?? '0');
    const elapsedSec = h * 3600 + m * 60 + s;
    const remainSec = Math.max(60, 86400 - elapsedSec + 10);
    return remainSec * 1000;
  } catch {
    return 6 * 60 * 60 * 1000;
  }
}

interface DashboardOverviewProps {
  t?: AppTranslation;
  locale?: SupportedLocale;
  requestedTool?: { tool: DashboardToolTab; nonce: number } | null;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  t = appTranslations.id,
  locale = 'id',
  requestedTool = null,
}) => {
  const isId = locale === 'id';
  const [activeTool, setActiveTool] = useState<DashboardToolTab>(() => {
    if (requestedTool?.tool) return requestedTool.tool;
    try {
      const pathClean = window.location.pathname.replace(/^\/ris(?=\/|$)/, '') || '/';
      if (/^\/qr\/?$/i.test(pathClean)) return 'qr';
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'qr') return 'qr';
    } catch {
      // Ignore URL access errors
    }
    return 'translator';
  });
  const daily = useMemo(() => getDailyInspiration(), []);
  const [goldPrices, setGoldPrices] = useState<DailyGoldPricesResponse | null>(
    null
  );
  const [exchangeRates, setExchangeRates] =
    useState<DailyExchangeRatesResponse | null>(null);

  useEffect(() => {
    if (requestedTool?.tool) {
      setActiveTool(requestedTool.tool);
    }
  }, [requestedTool]);

  useEffect(() => {
    let active = true;
    let midnightTimer: number | null = null;

    const loadGold = () => {
      fetch('/api/gold-prices', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active || !data) return;
          if (
            data.antam !== null ||
            data.ubs !== null ||
            data.galeri24 !== null
          ) {
            setGoldPrices({
              date: String(data.date || ''),
              antam: typeof data.antam === 'number' ? data.antam : null,
              ubs: typeof data.ubs === 'number' ? data.ubs : null,
              galeri24:
                typeof data.galeri24 === 'number' ? data.galeri24 : null,
              updatedLabel:
                typeof data.updatedLabel === 'string'
                  ? data.updatedLabel
                  : undefined,
            });
          }
        })
        .catch(() => {
          // Silent fail: quote stays clean even if upstream gold source is down
        });
    };

    const loadRates = () => {
      fetch('/api/exchange-rates', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active || !data) return;
          if (data.eur !== null || data.usd !== null || data.cny !== null) {
            setExchangeRates({
              date: String(data.date || ''),
              eur: typeof data.eur === 'number' ? data.eur : null,
              usd: typeof data.usd === 'number' ? data.usd : null,
              cny: typeof data.cny === 'number' ? data.cny : null,
              updatedLabel:
                typeof data.updatedLabel === 'string'
                  ? data.updatedLabel
                  : undefined,
            });
          }
        })
        .catch(() => {
          // Silent fail: quote & gold stay clean even if FX source is down
        });
    };

    const scheduleMidnightRefresh = () => {
      midnightTimer = window.setTimeout(() => {
        if (!active) return;
        loadGold();
        loadRates();
        scheduleMidnightRefresh();
      }, msUntilNextWitaMidnight());
    };

    loadGold();
    loadRates();
    scheduleMidnightRefresh();

    return () => {
      active = false;
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
    };
  }, []);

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
      key: 'qr',
      label: isId ? 'Scan QR' : 'QR Scan',
      icon: QrCode,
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

        {goldPrices && (
          <div
            title={`Harga emas 1g hari ini${goldPrices.updatedLabel ? ` (${goldPrices.updatedLabel})` : ''} · Update otomatis jam 00:00 WITA — Antam: Rp${formatGoldPriceCompact(goldPrices.antam)} | UBS: Rp${formatGoldPriceCompact(goldPrices.ubs)} | Galeri24: Rp${formatGoldPriceCompact(goldPrices.galeri24)}`}
            className="relative mt-3 pt-2.5 border-t border-[#254578]/70 flex items-center justify-between gap-1.5 sm:gap-4 whitespace-nowrap overflow-hidden text-[10px] min-[375px]:text-[10.5px] sm:text-xs tabular-nums"
          >
            <span className="inline-flex items-center gap-1 min-w-0">
              <span className="w-4 h-4 rounded bg-[#D4A853]/20 border border-[#D4A853]/45 text-[#E7C675] font-bold text-[9px] sm:text-[10px] inline-flex items-center justify-center shrink-0">
                A
              </span>
              <span className="text-slate-100 font-semibold">
                <span className="hidden sm:inline text-slate-400 font-normal mr-0.5">Rp</span>
                {formatGoldPriceCompact(goldPrices.antam)}
              </span>
            </span>

            <span className="w-px h-3 bg-[#254578] shrink-0" aria-hidden="true" />

            <span className="inline-flex items-center gap-1 min-w-0">
              <span className="w-4 h-4 rounded bg-sky-500/15 border border-sky-400/40 text-sky-300 font-bold text-[9px] sm:text-[10px] inline-flex items-center justify-center shrink-0">
                U
              </span>
              <span className="text-slate-100 font-semibold">
                <span className="hidden sm:inline text-slate-400 font-normal mr-0.5">Rp</span>
                {formatGoldPriceCompact(goldPrices.ubs)}
              </span>
            </span>

            <span className="w-px h-3 bg-[#254578] shrink-0" aria-hidden="true" />

            <span className="inline-flex items-center gap-1 min-w-0">
              <span className="w-4 h-4 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-bold text-[9px] sm:text-[10px] inline-flex items-center justify-center shrink-0">
                G
              </span>
              <span className="text-slate-100 font-semibold">
                <span className="hidden sm:inline text-slate-400 font-normal mr-0.5">Rp</span>
                {formatGoldPriceCompact(goldPrices.galeri24)}
              </span>
            </span>
          </div>
        )}

        {exchangeRates && (
          <div
            title={`Kurs Rupiah hari ini${exchangeRates.updatedLabel ? ` (${exchangeRates.updatedLabel})` : ''} · Update otomatis jam 00:00 WITA — EUR: Rp${formatGoldPriceCompact(exchangeRates.eur)} | USD: Rp${formatGoldPriceCompact(exchangeRates.usd)} | CNY: Rp${formatGoldPriceCompact(exchangeRates.cny)}`}
            className={`relative ${goldPrices ? 'mt-2 pt-2' : 'mt-3 pt-2.5'} border-t border-[#254578]/70 flex items-center justify-between gap-1.5 sm:gap-4 whitespace-nowrap overflow-hidden text-[10px] min-[375px]:text-[10.5px] sm:text-xs tabular-nums`}
          >
            <span className="inline-flex items-center gap-1 min-w-0">
              <span className="w-4 h-4 rounded bg-indigo-500/15 border border-indigo-400/40 text-indigo-300 font-bold text-[9px] sm:text-[10px] inline-flex items-center justify-center shrink-0">
                €
              </span>
              <span className="text-slate-100 font-semibold">
                <span className="hidden sm:inline text-slate-400 font-normal mr-0.5">Rp</span>
                {formatGoldPriceCompact(exchangeRates.eur)}
              </span>
            </span>

            <span className="w-px h-3 bg-[#254578] shrink-0" aria-hidden="true" />

            <span className="inline-flex items-center gap-1 min-w-0">
              <span className="w-4 h-4 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 font-bold text-[9px] sm:text-[10px] inline-flex items-center justify-center shrink-0">
                $
              </span>
              <span className="text-slate-100 font-semibold">
                <span className="hidden sm:inline text-slate-400 font-normal mr-0.5">Rp</span>
                {formatGoldPriceCompact(exchangeRates.usd)}
              </span>
            </span>

            <span className="w-px h-3 bg-[#254578] shrink-0" aria-hidden="true" />

            <span className="inline-flex items-center gap-1 min-w-0">
              <span className="w-4 h-4 rounded bg-rose-500/15 border border-rose-400/40 text-rose-300 font-bold text-[9px] sm:text-[10px] inline-flex items-center justify-center shrink-0">
                ¥
              </span>
              <span className="text-slate-100 font-semibold">
                <span className="hidden sm:inline text-slate-400 font-normal mr-0.5">Rp</span>
                {formatGoldPriceCompact(exchangeRates.cny)}
              </span>
            </span>
          </div>
        )}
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

      {activeTool === 'qr' && <PublicQrScannerView />}
    </div>
  );
};
