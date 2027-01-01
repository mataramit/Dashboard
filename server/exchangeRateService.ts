import { getTodayWitaDateKey } from './goldPriceService.ts';

export interface DailyExchangeRates {
  date: string; // YYYY-MM-DD (WITA / Asia/Makassar)
  usd: number | null; // 1 USD in IDR
  myr: number | null; // 1 MYR in IDR
  cny: number | null; // 1 CNY in IDR
  sar: number | null; // 1 SAR in IDR
  eur: number | null; // 1 EUR in IDR
  aud: number | null; // 1 AUD in IDR
  sgd: number | null; // 1 SGD in IDR
  gbp: number | null; // 1 GBP in IDR
  jpy: number | null; // 1 JPY in IDR
  krw: number | null; // 1 KRW in IDR
  updatedLabel?: string;
  updatedAtWita?: string;
  source: string;
}

interface CacheEntry {
  dateKey: string;
  data: DailyExchangeRates;
  fetchedAtMs: number;
}

const PRIMARY_FX_URL = 'https://open.er-api.com/v6/latest/IDR';
const FALLBACK_FX_URL =
  'https://api.frankfurter.dev/v1/latest?base=IDR&symbols=USD,MYR,CNY,EUR,AUD,SGD,GBP,JPY,KRW';
const RETRY_INTERVAL_MS = 5 * 60 * 1000;

let memoryCache: CacheEntry | null = null;
let inFlightPromise: Promise<DailyExchangeRates> | null = null;

function formatCurrentWitaLabel(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Makassar',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const d = parts.find((p) => p.type === 'day')?.value ?? '';
    const mon = parts.find((p) => p.type === 'month')?.value ?? '';
    const h = String(Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24).padStart(2, '0');
    const min = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return `${d} ${mon} ${h}:${min} WITA`.trim();
  } catch {
    return 'WITA';
  }
}

function invertToIdr(
  rawRate: unknown,
  minIdr: number,
  maxIdr: number
): number | null {
  if (typeof rawRate !== 'number' || !Number.isFinite(rawRate) || rawRate <= 0) {
    return null;
  }
  const idrValue = Math.round(1 / rawRate);
  if (!Number.isFinite(idrValue) || idrValue < minIdr || idrValue > maxIdr) {
    return null;
  }
  return idrValue;
}

function extractRates(rates: Record<string, unknown>) {
  return {
    usd: invertToIdr(rates.USD, 5_000, 100_000),
    myr: invertToIdr(rates.MYR, 500, 20_000),
    cny: invertToIdr(rates.CNY, 500, 20_000),
    sar: invertToIdr(rates.SAR, 500, 20_000),
    eur: invertToIdr(rates.EUR, 5_000, 100_000),
    aud: invertToIdr(rates.AUD, 2_000, 50_000),
    sgd: invertToIdr(rates.SGD, 2_000, 50_000),
    gbp: invertToIdr(rates.GBP, 5_000, 100_000),
    jpy: invertToIdr(rates.JPY, 20, 2_000),
    krw: invertToIdr(rates.KRW, 2, 500),
  };
}

function hasAnyPrimaryRate(data: DailyExchangeRates): boolean {
  return (
    data.usd !== null ||
    data.myr !== null ||
    data.cny !== null ||
    data.sar !== null ||
    data.eur !== null
  );
}

async function fetchFromOpenErApi(todayKey: string): Promise<DailyExchangeRates> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(PRIMARY_FX_URL, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; AstonInnDashboard/1.0; +https://astonim.my.id)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      result?: string;
      time_last_update_utc?: string;
      rates?: Record<string, unknown>;
    };
    const rates = json?.rates;
    if (!rates || typeof rates !== 'object') {
      throw new Error('Invalid FX payload');
    }
    const extracted = extractRates(rates);
    const updatedLabel =
      typeof json.time_last_update_utc === 'string' && json.time_last_update_utc.trim()
        ? json.time_last_update_utc.replace(/\s+\+0000$/i, ' UTC').trim()
        : undefined;
    const result: DailyExchangeRates = {
      date: todayKey,
      ...extracted,
      updatedLabel,
      updatedAtWita: formatCurrentWitaLabel(),
      source: 'open.er-api.com',
    };
    if (!hasAnyPrimaryRate(result)) {
      throw new Error('No valid FX rates');
    }
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchFromFrankfurter(todayKey: string): Promise<DailyExchangeRates> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(FALLBACK_FX_URL, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; AstonInnDashboard/1.0; +https://astonim.my.id)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      date?: string;
      rates?: Record<string, unknown>;
    };
    const rates = json?.rates;
    if (!rates || typeof rates !== 'object') {
      throw new Error('Invalid FX payload');
    }
    const extracted = extractRates(rates);
    const result: DailyExchangeRates = {
      date: todayKey,
      ...extracted,
      sar: extracted.sar ?? memoryCache?.data.sar ?? null,
      updatedLabel: typeof json.date === 'string' ? json.date.trim() : undefined,
      updatedAtWita: formatCurrentWitaLabel(),
      source: 'frankfurter.dev',
    };
    if (!hasAnyPrimaryRate(result)) {
      throw new Error('No valid FX rates');
    }
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchLiveExchangeRates(
  todayKey: string
): Promise<DailyExchangeRates> {
  let data: DailyExchangeRates;
  try {
    data = await fetchFromOpenErApi(todayKey);
  } catch {
    data = await fetchFromFrankfurter(todayKey);
  }
  memoryCache = {
    dateKey: todayKey,
    data,
    fetchedAtMs: Date.now(),
  };
  return data;
}

export async function getDailyExchangeRates(): Promise<DailyExchangeRates> {
  const todayKey = getTodayWitaDateKey();

  // Cached for today (auto-refreshes when date rolls past 00:00 WITA)
  if (
    memoryCache &&
    memoryCache.dateKey === todayKey &&
    hasAnyPrimaryRate(memoryCache.data)
  ) {
    return memoryCache.data;
  }

  // Throttle retries on failure
  if (
    memoryCache &&
    memoryCache.dateKey === todayKey &&
    Date.now() - memoryCache.fetchedAtMs < RETRY_INTERVAL_MS
  ) {
    return memoryCache.data;
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = fetchLiveExchangeRates(todayKey)
    .catch(() => {
      const fallback: DailyExchangeRates = memoryCache?.data ?? {
        date: todayKey,
        usd: null,
        myr: null,
        cny: null,
        sar: null,
        eur: null,
        aud: null,
        sgd: null,
        gbp: null,
        jpy: null,
        krw: null,
        updatedAtWita: formatCurrentWitaLabel(),
        source: 'open.er-api.com',
      };
      if (!memoryCache || memoryCache.dateKey !== todayKey) {
        memoryCache = {
          dateKey: todayKey,
          data: fallback,
          fetchedAtMs: Date.now(),
        };
      }
      return fallback;
    })
    .finally(() => {
      inFlightPromise = null;
    });

  return inFlightPromise;
}
