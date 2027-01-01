import React, { useEffect, useMemo, useState } from 'react';
import {
  CloudSun,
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
import { WeatherPanel } from './dashboard/WeatherPanel';
import { FileToPdfConverter } from './FileToPdfConverter';
import { PublicQrScannerView } from './qr/PublicQrScannerView';
import { TranslatorPanel } from './TranslatorPanel';

export type DashboardToolTab = 'weather' | 'translator' | 'pdf' | 'qr';

interface DailyGoldPricesResponse {
  date: string;
  antam: number | null;
  ubs: number | null;
  galeri24: number | null;
  updatedLabel?: string;
}

type CurrencyCode =
  | 'usd'
  | 'myr'
  | 'cny'
  | 'sar'
  | 'eur'
  | 'aud'
  | 'sgd'
  | 'gbp'
  | 'jpy'
  | 'krw';

interface DailyExchangeRatesResponse {
  date: string;
  usd: number | null;
  myr: number | null;
  cny: number | null;
  sar: number | null;
  eur: number | null;
  aud: number | null;
  sgd: number | null;
  gbp: number | null;
  jpy: number | null;
  krw: number | null;
  updatedLabel?: string;
  updatedAtWita?: string;
  source?: string;
}

const FX_CACHE_KEY = 'aston_fx_rates_cache_v2';

const PRIMARY_CURRENCIES: Array<{
  code: CurrencyCode;
  iso: string;
  symbol: string;
  badgeClass: string;
}> = [
  {
    code: 'usd',
    iso: 'USD',
    symbol: '$',
    badgeClass: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
  },
  {
    code: 'myr',
    iso: 'MYR',
    symbol: 'RM',
    badgeClass: 'bg-sky-500/15 border-sky-400/40 text-sky-200',
  },
  {
    code: 'cny',
    iso: 'CNY',
    symbol: '¥',
    badgeClass: 'bg-rose-500/15 border-rose-400/40 text-rose-200',
  },
  {
    code: 'sar',
    iso: 'SAR',
    symbol: '﷼',
    badgeClass: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
  },
];

const PRIMARY_CURRENCY_CODES: CurrencyCode[] = PRIMARY_CURRENCIES.map((c) => c.code);

function formatNumberByLocale(value: number | null, locale: SupportedLocale): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'id-ID', {
    maximumFractionDigits: 0,
  }).format(value);
}

function readJsonStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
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
  onToolChange?: (tool: DashboardToolTab) => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  t = appTranslations.id,
  locale = 'id',
  requestedTool = null,
  onToolChange,
}) => {
  const isEn = locale === 'en';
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
    return 'weather';
  });
  const daily = useMemo(() => getDailyInspiration(), []);
  const [goldPrices, setGoldPrices] = useState<DailyGoldPricesResponse | null>(
    null
  );
  const [exchangeRates, setExchangeRates] = useState<DailyExchangeRatesResponse | null>(
    () => readJsonStorage<DailyExchangeRatesResponse>(FX_CACHE_KEY)
  );
  const [usingFxCache, setUsingFxCache] = useState(false);

  const selectTool = (next: DashboardToolTab) => {
    setActiveTool(next);
    onToolChange?.(next);
  };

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
          // Silent fail: summary stays clean if upstream gold source is down
        });
    };

    const loadRates = () => {
      fetch('/api/exchange-rates', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active) return;
          if (!data) {
            setUsingFxCache(true);
            return;
          }
          const parsed: DailyExchangeRatesResponse = {
            date: String(data.date || ''),
            usd: typeof data.usd === 'number' ? data.usd : null,
            myr: typeof data.myr === 'number' ? data.myr : null,
            cny: typeof data.cny === 'number' ? data.cny : null,
            sar: typeof data.sar === 'number' ? data.sar : null,
            eur: typeof data.eur === 'number' ? data.eur : null,
            aud: typeof data.aud === 'number' ? data.aud : null,
            sgd: typeof data.sgd === 'number' ? data.sgd : null,
            gbp: typeof data.gbp === 'number' ? data.gbp : null,
            jpy: typeof data.jpy === 'number' ? data.jpy : null,
            krw: typeof data.krw === 'number' ? data.krw : null,
            updatedLabel:
              typeof data.updatedLabel === 'string' ? data.updatedLabel : undefined,
            updatedAtWita:
              typeof data.updatedAtWita === 'string' ? data.updatedAtWita : undefined,
            source: typeof data.source === 'string' ? data.source : undefined,
          };
          const hasAny = PRIMARY_CURRENCY_CODES.some((k) => parsed[k] !== null);
          if (hasAny) {
            setExchangeRates(parsed);
            writeJsonStorage(FX_CACHE_KEY, parsed);
            setUsingFxCache(false);
          } else {
            setUsingFxCache(true);
          }
        })
        .catch(() => {
          if (active) setUsingFxCache(true);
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
      key: 'weather',
      label: isEn ? 'Weather' : 'Cuaca',
      icon: CloudSun,
    },
    {
      key: 'translator',
      label: isEn ? 'Translator' : 'Terjemahan',
      icon: Languages,
    },
    {
      key: 'pdf',
      label: isEn ? 'File to PDF' : 'File ke PDF',
      icon: FileText,
    },
    {
      key: 'qr',
      label: isEn ? 'QR Scan' : 'Scan QR',
      icon: QrCode,
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0 max-w-full">
      <section
        aria-label={daily.typeLabel}
        className="relative overflow-visible bg-gradient-to-br from-[#0E2242] via-[#112A52] to-[#0B1B36] border border-[#254578] rounded-2xl px-4 py-4 sm:px-6 sm:py-5"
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

        {/* Gold Prices Bar (compact single-line: A / U / G) */}
        {goldPrices && (
          <div
            title={
              isEn
                ? `Gold price per 1g${goldPrices.updatedLabel ? ` (${goldPrices.updatedLabel})` : ''} · Auto-updates 00:00 WITA — Antam: Rp${formatNumberByLocale(goldPrices.antam, locale)} | UBS: Rp${formatNumberByLocale(goldPrices.ubs, locale)} | Galeri 24: Rp${formatNumberByLocale(goldPrices.galeri24, locale)}`
                : `Harga emas 1g hari ini${goldPrices.updatedLabel ? ` (${goldPrices.updatedLabel})` : ''} · Update otomatis 00:00 WITA — Antam: Rp${formatNumberByLocale(goldPrices.antam, locale)} | UBS: Rp${formatNumberByLocale(goldPrices.ubs, locale)} | Galeri 24: Rp${formatNumberByLocale(goldPrices.galeri24, locale)}`
            }
            className="relative mt-3 pt-2.5 border-t border-[#254578]/70 flex items-center justify-between gap-2 text-[11px] sm:text-xs tabular-nums whitespace-nowrap overflow-x-auto"
          >
            <span
              title={`Antam 1g: Rp${formatNumberByLocale(goldPrices.antam, locale)}`}
              className="inline-flex items-center gap-1.5 shrink-0"
            >
              <span className="w-[18px] h-[18px] rounded bg-[#D4A853]/20 border border-[#D4A853]/45 text-[#E7C675] font-extrabold text-[10px] leading-none inline-flex items-center justify-center shrink-0">
                A
              </span>
              <span className="text-slate-100 font-semibold">
                <span className="hidden min-[440px]:inline text-slate-400 font-normal mr-0.5">Rp</span>
                {formatNumberByLocale(goldPrices.antam, locale)}
              </span>
            </span>

            <span className="w-px h-3 bg-[#254578] shrink-0" aria-hidden="true" />

            <span
              title={`UBS 1g: Rp${formatNumberByLocale(goldPrices.ubs, locale)}`}
              className="inline-flex items-center gap-1.5 shrink-0"
            >
              <span className="w-[18px] h-[18px] rounded bg-sky-500/15 border border-sky-400/40 text-sky-300 font-extrabold text-[10px] leading-none inline-flex items-center justify-center shrink-0">
                U
              </span>
              <span className="text-slate-100 font-semibold">
                <span className="hidden min-[440px]:inline text-slate-400 font-normal mr-0.5">Rp</span>
                {formatNumberByLocale(goldPrices.ubs, locale)}
              </span>
            </span>

            <span className="w-px h-3 bg-[#254578] shrink-0" aria-hidden="true" />

            <span
              title={`Galeri 24 1g: Rp${formatNumberByLocale(goldPrices.galeri24, locale)}`}
              className="inline-flex items-center gap-1.5 shrink-0"
            >
              <span className="w-[18px] h-[18px] rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-extrabold text-[10px] leading-none inline-flex items-center justify-center shrink-0">
                G
              </span>
              <span className="text-slate-100 font-semibold">
                <span className="hidden min-[440px]:inline text-slate-400 font-normal mr-0.5">Rp</span>
                {formatNumberByLocale(goldPrices.galeri24, locale)}
              </span>
            </span>
          </div>
        )}

        {/* Priority Exchange Rates Bar (compact single-line symbol badges only) */}
        <div
          title={
            usingFxCache
              ? isEn
                ? 'Exchange rates in IDR (cached)'
                : 'Kurs ke IDR (data cache)'
              : isEn
                ? 'Exchange rates in IDR'
                : 'Kurs ke IDR'
          }
          className={`relative ${goldPrices ? 'mt-2 pt-2' : 'mt-3 pt-2.5'} border-t border-[#254578]/70 flex items-center justify-between gap-1.5 sm:gap-3 text-[11px] sm:text-xs tabular-nums whitespace-nowrap overflow-x-auto`}
        >
          {PRIMARY_CURRENCIES.map((cur, idx) => {
            const value = exchangeRates?.[cur.code] ?? null;
            return (
              <React.Fragment key={cur.code}>
                {idx > 0 && (
                  <span
                    className="w-px h-3 bg-[#254578] shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span
                  title={
                    isEn
                      ? `1 ${cur.iso} (${cur.symbol}) = Rp${formatNumberByLocale(value, locale)}`
                      : `1 ${cur.iso} (${cur.symbol}) = Rp${formatNumberByLocale(value, locale)}`
                  }
                  className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0"
                >
                  <span
                    className={`min-w-[18px] h-[18px] px-1 rounded border font-extrabold text-[10px] leading-none inline-flex items-center justify-center shrink-0 ${cur.badgeClass}`}
                  >
                    {cur.symbol}
                  </span>
                  <span className="text-slate-100 font-semibold">
                    <span className="hidden sm:inline text-slate-400 font-normal mr-0.5">Rp</span>
                    {formatNumberByLocale(value, locale)}
                  </span>
                </span>
              </React.Fragment>
            );
          })}
        </div>
      </section>

      <nav
        aria-label={isEn ? 'Dashboard Tool Menu' : 'Menu Alat Dashboard'}
        className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-1.5 flex overflow-x-auto gap-1.5 w-full sm:w-auto sm:inline-flex"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTool === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => selectTool(tab.key)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#132B52] text-[#E7C675] border border-[#254578]'
                  : 'text-slate-300 hover:text-white hover:bg-[#132B52]/50 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {activeTool === 'weather' && <WeatherPanel />}

      {activeTool === 'translator' && (
        <TranslatorPanel t={t.translator} locale={locale} />
      )}

      {activeTool === 'pdf' && <FileToPdfConverter locale={locale} />}

      {activeTool === 'qr' && <PublicQrScannerView />}
    </div>
  );
};
