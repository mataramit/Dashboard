export interface DailyGoldPrices {
  date: string; // YYYY-MM-DD (WITA / Asia/Makassar)
  antam: number | null; // 1g selling price in IDR
  ubs: number | null; // 1g selling price in IDR
  galeri24: number | null; // 1g selling price in IDR
  updatedLabel?: string;
  source: string;
}

interface CacheEntry {
  dateKey: string;
  data: DailyGoldPrices;
  fetchedAtMs: number;
}

const GALERI24_URL = 'https://galeri24.co.id/harga-emas';
const RETRY_INTERVAL_MS = 5 * 60 * 1000;

// Pure in-memory cache (no disk/DB persistence). Automatically refreshes at 00:00 WITA.
let memoryCache: CacheEntry | null = null;
let inFlightPromise: Promise<DailyGoldPrices> | null = null;

export function getTodayWitaDateKey(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function parseIdrNumber(raw: string): number | null {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return null;
  const num = Number(digits);
  // Sanity bounds for 1g gold in IDR (between 500k and 50M)
  if (!Number.isFinite(num) || num < 500_000 || num > 50_000_000) return null;
  return num;
}

function extractOneGramPrice(html: string, sectionId: string): {
  price: number | null;
  updatedLabel?: string;
} {
  const escapedId = sectionId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sectionRegex = new RegExp(`id="${escapedId}"[\\s\\S]{0,6000}`, 'i');
  const match = html.match(sectionRegex);
  if (!match) return { price: null };

  const text = match[0]
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const updatedMatch = text.match(/Diperbarui\s+([A-Za-z]+,\s*\d+\s+[A-Za-z]+\s+\d{4})/i);
  const updatedLabel = updatedMatch?.[1]?.trim();

  // Match the "1 RpX.XXX.XXX" row specifically (not 0.5, 10, 100, 1000)
  const oneGramMatch = text.match(/(?:^|\s)1\s+Rp\s*([\d.]+)/i);
  const price = oneGramMatch?.[1] ? parseIdrNumber(oneGramMatch[1]) : null;

  return { price, updatedLabel };
}

async function fetchLiveGoldPrices(todayKey: string): Promise<DailyGoldPrices> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(GALERI24_URL, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; AstonInnDashboard/1.0; +https://astonim.my.id)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const html = await res.text();
    const antam = extractOneGramPrice(html, 'ANTAM');
    const ubs = extractOneGramPrice(html, 'UBS');
    const galeri24 = extractOneGramPrice(html, 'GALERI 24');

    const data: DailyGoldPrices = {
      date: todayKey,
      antam: antam.price,
      ubs: ubs.price,
      galeri24: galeri24.price,
      updatedLabel: galeri24.updatedLabel || antam.updatedLabel || ubs.updatedLabel,
      source: 'galeri24.co.id',
    };

    const hasAny =
      data.antam !== null || data.ubs !== null || data.galeri24 !== null;
    if (hasAny) {
      memoryCache = {
        dateKey: todayKey,
        data,
        fetchedAtMs: Date.now(),
      };
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

export async function getDailyGoldPrices(): Promise<DailyGoldPrices> {
  const todayKey = getTodayWitaDateKey();

  // Already cached for today (refreshes automatically when date rolls past 00:00 WITA)
  if (
    memoryCache &&
    memoryCache.dateKey === todayKey &&
    (memoryCache.data.antam !== null ||
      memoryCache.data.ubs !== null ||
      memoryCache.data.galeri24 !== null)
  ) {
    return memoryCache.data;
  }

  // Throttle retries on failure so we don't hammer the upstream site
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

  inFlightPromise = fetchLiveGoldPrices(todayKey)
    .catch(() => {
      const fallback: DailyGoldPrices = memoryCache?.data ?? {
        date: todayKey,
        antam: null,
        ubs: null,
        galeri24: null,
        source: 'galeri24.co.id',
      };
      // Remember failure timestamp briefly so we retry after 5 minutes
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
