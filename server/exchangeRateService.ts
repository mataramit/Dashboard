import { getTodayWitaDateKey } from './goldPriceService.ts';

export interface DailyExchangeRates {
  date: string; // YYYY-MM-DD (WITA / Asia/Makassar)
  eur: number | null; // 1 EUR in IDR
  usd: number | null; // 1 USD in IDR
  cny: number | null; // 1 CNY in IDR
  updatedLabel?: string;
  source: string;
}

interface CacheEntry {
  dateKey: string;
  data: DailyExchangeRates;
  fetchedAtMs: number;
}

const PRIMARY_FX_URL = 'https://open.er-api.com/v6/latest/IDR';
const FALLBACK_FX_URL =
  'https://api.frankfurter.dev/v1/latest?base=IDR&symbols=EUR,USD,CNY';
const RETRY_INTERVAL_MS = 5 * 60 * 1000;

let memoryCache: CacheEntry | null = null;
let inFlightPromise: Promise<DailyExchangeRates> | null = null;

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
    const eur = invertToIdr(rates.EUR, 5_000, 100_000);
    const usd = invertToIdr(rates.USD, 5_000, 100_000);
    const cny = invertToIdr(rates.CNY, 500, 20_000);
    if (eur === null && usd === null && cny === null) {
      throw new Error('No valid FX rates');
    }
    const updatedLabel =
      typeof json.time_last_update_utc === 'string' && json.time_last_update_utc.trim()
        ? json.time_last_update_utc.replace(/\s+\+0000$/i, ' UTC').trim()
        : undefined;
    return {
      date: todayKey,
      eur,
      usd,
      cny,
      updatedLabel,
      source: 'open.er-api.com',
    };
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
    const eur = invertToIdr(rates.EUR, 5_000, 100_000);
    const usd = invertToIdr(rates.USD, 5_000, 100_000);
    const cny = invertToIdr(rates.CNY, 500, 20_000);
    if (eur === null && usd === null && cny === null) {
      throw new Error('No valid FX rates');
    }
    return {
      date: todayKey,
      eur,
      usd,
      cny,
      updatedLabel: typeof json.date === 'string' ? json.date.trim() : undefined,
      source: 'frankfurter.dev',
    };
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
    (memoryCache.data.eur !== null ||
      memoryCache.data.usd !== null ||
      memoryCache.data.cny !== null)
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
        eur: null,
        usd: null,
        cny: null,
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
