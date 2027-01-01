export interface HourlyWeatherPoint {
  timeIso: string; // e.g. "2027-01-01T14:00"
  dateIso: string; // YYYY-MM-DD (WITA)
  hourLabel: string; // "14:00"
  tempC: number | null;
  humidityPct: number | null;
  rainChancePct: number | null;
  weatherCode: number | null;
}

export interface DailyWeatherSummary {
  dateIso: string; // YYYY-MM-DD (WITA)
  weatherCode: number | null;
  tempMinC: number | null;
  tempMaxC: number | null;
  rainChanceMaxPct: number | null;
  hourlyAvailable: boolean;
  hourly: HourlyWeatherPoint[];
}

export interface MataramWeatherSnapshot {
  location: string;
  latitude: number;
  longitude: number;
  timezone: 'Asia/Makassar';
  fetchedAtIso: string;
  fetchedAtWita: string;
  isFallback: boolean;
  source: string;
  current: {
    tempC: number | null;
    feelsLikeC: number | null;
    humidityPct: number | null;
    rainChancePct: number | null;
    windKmh: number | null;
    weatherCode: number | null;
    observedAtIso: string;
  };
  todayDateIso: string;
  tomorrowDateIso: string;
  dayAfterDateIso: string;
  todayHourly: HourlyWeatherPoint[];
  tomorrowHourly: HourlyWeatherPoint[];
  dayAfterTomorrow: DailyWeatherSummary | null;
  daily: DailyWeatherSummary[];
}

interface WeatherCacheEntry {
  data: MataramWeatherSnapshot;
  fetchedAtMs: number;
  lastAttemptMs: number;
}

const MATARAM_LAT = -8.5892;
const MATARAM_LON = 116.1225;
const WITA_TZ = 'Asia/Makassar';
const CACHE_TTL_MS = 15 * 60 * 1000;
const RETRY_INTERVAL_MS = 2 * 60 * 1000;

const OPEN_METEO_URL =
  `https://api.open-meteo.com/v1/forecast` +
  `?latitude=${MATARAM_LAT}&longitude=${MATARAM_LON}` +
  `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
  `&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,weather_code` +
  `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
  `&timezone=Asia%2FMakassar&forecast_days=3`;

let weatherCache: WeatherCacheEntry | null = null;
let inFlightWeather: Promise<MataramWeatherSnapshot> | null = null;

function toNumOrNull(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val * 10) / 10 : null;
}

function toIntOrNull(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : null;
}

function formatWitaParts(date: Date): { dateIso: string; hour: number; display: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: WITA_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    const hhRaw = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const hh = String(Number(hhRaw) % 24).padStart(2, '0');
    const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return {
      dateIso: `${y}-${m}-${d}`,
      hour: Number(hh),
      display: `${y}-${m}-${d} ${hh}:${mm} WITA`,
    };
  } catch {
    const iso = date.toISOString();
    return {
      dateIso: iso.slice(0, 10),
      hour: date.getUTCHours(),
      display: `${iso.slice(11, 16)} WITA`,
    };
  }
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

interface OpenMeteoPayload {
  current?: {
    time?: string;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    apparent_temperature?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    precipitation_probability?: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    relative_humidity_2m?: Array<number | null>;
    precipitation_probability?: Array<number | null>;
    weather_code?: Array<number | null>;
  };
  daily?: {
    time?: string[];
    weather_code?: Array<number | null>;
    temperature_2m_max?: Array<number | null>;
    temperature_2m_min?: Array<number | null>;
    precipitation_probability_max?: Array<number | null>;
  };
}

async function fetchOpenMeteoWeather(): Promise<MataramWeatherSnapshot> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(OPEN_METEO_URL, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AstonInnDashboard/1.0; +https://astonim.my.id)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const json = (await res.json()) as OpenMeteoPayload;
    const now = new Date();
    const witaNow = formatWitaParts(now);
    const todayDateIso = witaNow.dateIso;
    const tomorrowDateIso = addDaysIso(todayDateIso, 1);
    const dayAfterDateIso = addDaysIso(todayDateIso, 2);

    const hourlyByDate = new Map<string, HourlyWeatherPoint[]>();
    const hTimes = Array.isArray(json.hourly?.time) ? json.hourly!.time : [];
    const hTemps = Array.isArray(json.hourly?.temperature_2m) ? json.hourly!.temperature_2m : [];
    const hHums = Array.isArray(json.hourly?.relative_humidity_2m) ? json.hourly!.relative_humidity_2m : [];
    const hRains = Array.isArray(json.hourly?.precipitation_probability) ? json.hourly!.precipitation_probability : [];
    const hCodes = Array.isArray(json.hourly?.weather_code) ? json.hourly!.weather_code : [];

    for (let i = 0; i < hTimes.length; i += 1) {
      const timeIso = String(hTimes[i] || '');
      if (timeIso.length < 13) continue;
      const dateIso = timeIso.slice(0, 10);
      const hourLabel = timeIso.slice(11, 16);
      const point: HourlyWeatherPoint = {
        timeIso,
        dateIso,
        hourLabel,
        tempC: toNumOrNull(hTemps[i]),
        humidityPct: toIntOrNull(hHums[i]),
        rainChancePct: toIntOrNull(hRains[i]),
        weatherCode: toIntOrNull(hCodes[i]),
      };
      const list = hourlyByDate.get(dateIso) ?? [];
      list.push(point);
      hourlyByDate.set(dateIso, list);
    }

    const todayHourlyAll = hourlyByDate.get(todayDateIso) ?? [];
    const currentHourPrefix = `${String(witaNow.hour).padStart(2, '0')}:`;
    const currentHourPoint =
      todayHourlyAll.find((p) => p.hourLabel.startsWith(currentHourPrefix)) ??
      todayHourlyAll[0] ??
      null;

    const tomorrowHourly = hourlyByDate.get(tomorrowDateIso) ?? [];
    const dayAfterHourly = hourlyByDate.get(dayAfterDateIso) ?? [];

    const dTimes = Array.isArray(json.daily?.time) ? json.daily!.time : [];
    const dCodes = Array.isArray(json.daily?.weather_code) ? json.daily!.weather_code : [];
    const dMax = Array.isArray(json.daily?.temperature_2m_max) ? json.daily!.temperature_2m_max : [];
    const dMin = Array.isArray(json.daily?.temperature_2m_min) ? json.daily!.temperature_2m_min : [];
    const dRainMax = Array.isArray(json.daily?.precipitation_probability_max)
      ? json.daily!.precipitation_probability_max
      : [];

    const daily: DailyWeatherSummary[] = [];
    for (let i = 0; i < dTimes.length; i += 1) {
      const dateIso = String(dTimes[i] || '').slice(0, 10);
      if (!dateIso) continue;
      const hrs = hourlyByDate.get(dateIso) ?? [];
      daily.push({
        dateIso,
        weatherCode: toIntOrNull(dCodes[i]),
        tempMinC: toNumOrNull(dMin[i]),
        tempMaxC: toNumOrNull(dMax[i]),
        rainChanceMaxPct: toIntOrNull(dRainMax[i]),
        hourlyAvailable: hrs.length > 0,
        hourly: hrs,
      });
    }

    const dayAfterSummary =
      daily.find((d) => d.dateIso === dayAfterDateIso) ??
      (dayAfterHourly.length > 0
        ? {
            dateIso: dayAfterDateIso,
            weatherCode: dayAfterHourly[Math.floor(dayAfterHourly.length / 2)]?.weatherCode ?? null,
            tempMinC: null,
            tempMaxC: null,
            rainChanceMaxPct: null,
            hourlyAvailable: true,
            hourly: dayAfterHourly,
          }
        : null);

    return {
      location: 'Cakranegara, Kota Mataram',
      latitude: MATARAM_LAT,
      longitude: MATARAM_LON,
      timezone: WITA_TZ,
      fetchedAtIso: now.toISOString(),
      fetchedAtWita: witaNow.display,
      isFallback: false,
      source: 'open-meteo.com',
      current: {
        tempC: toNumOrNull(json.current?.temperature_2m),
        feelsLikeC: toNumOrNull(json.current?.apparent_temperature),
        humidityPct: toIntOrNull(json.current?.relative_humidity_2m),
        rainChancePct:
          toIntOrNull(json.current?.precipitation_probability) ??
          currentHourPoint?.rainChancePct ??
          null,
        windKmh: toNumOrNull(json.current?.wind_speed_10m),
        weatherCode: toIntOrNull(json.current?.weather_code),
        observedAtIso:
          typeof json.current?.time === 'string' ? json.current.time : now.toISOString(),
      },
      todayDateIso,
      tomorrowDateIso,
      dayAfterDateIso,
      todayHourly: todayHourlyAll,
      tomorrowHourly,
      dayAfterTomorrow: dayAfterSummary,
      daily,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function getMataramWeather(): Promise<MataramWeatherSnapshot> {
  const nowMs = Date.now();
  if (weatherCache && nowMs - weatherCache.fetchedAtMs < CACHE_TTL_MS && !weatherCache.data.isFallback) {
    return weatherCache.data;
  }
  if (weatherCache && nowMs - weatherCache.lastAttemptMs < RETRY_INTERVAL_MS && weatherCache.data.isFallback) {
    return weatherCache.data;
  }
  if (inFlightWeather) {
    return inFlightWeather;
  }

  inFlightWeather = fetchOpenMeteoWeather()
    .then((snap) => {
      weatherCache = {
        data: snap,
        fetchedAtMs: Date.now(),
        lastAttemptMs: Date.now(),
      };
      return snap;
    })
    .catch(() => {
      const now = new Date();
      const witaNow = formatWitaParts(now);
      if (weatherCache) {
        const stale: MataramWeatherSnapshot = {
          ...weatherCache.data,
          isFallback: true,
        };
        weatherCache = {
          data: stale,
          fetchedAtMs: weatherCache.fetchedAtMs,
          lastAttemptMs: Date.now(),
        };
        return stale;
      }
      const emptyFallback: MataramWeatherSnapshot = {
        location: 'Cakranegara, Kota Mataram',
        latitude: MATARAM_LAT,
        longitude: MATARAM_LON,
        timezone: WITA_TZ,
        fetchedAtIso: now.toISOString(),
        fetchedAtWita: witaNow.display,
        isFallback: true,
        source: 'open-meteo.com',
        current: {
          tempC: null,
          feelsLikeC: null,
          humidityPct: null,
          rainChancePct: null,
          windKmh: null,
          weatherCode: null,
          observedAtIso: '',
        },
        todayDateIso: witaNow.dateIso,
        tomorrowDateIso: addDaysIso(witaNow.dateIso, 1),
        dayAfterDateIso: addDaysIso(witaNow.dateIso, 2),
        todayHourly: [],
        tomorrowHourly: [],
        dayAfterTomorrow: null,
        daily: [],
      };
      weatherCache = {
        data: emptyFallback,
        fetchedAtMs: 0,
        lastAttemptMs: Date.now(),
      };
      return emptyFallback;
    })
    .finally(() => {
      inFlightWeather = null;
    });

  return inFlightWeather;
}
