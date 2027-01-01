import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  Loader2,
  MapPin,
  RefreshCw,
  Sun,
  Thermometer,
  Umbrella,
  Wind,
  AlertTriangle,
} from 'lucide-react';
import { useAppLocale } from '../../i18n/LocaleContext';

export interface HourlyWeatherPoint {
  timeIso: string;
  dateIso: string;
  hourLabel: string;
  tempC: number | null;
  humidityPct: number | null;
  rainChancePct: number | null;
  weatherCode: number | null;
}

export interface DailyWeatherSummary {
  dateIso: string;
  weatherCode: number | null;
  tempMinC: number | null;
  tempMaxC: number | null;
  rainChanceMaxPct: number | null;
  hourlyAvailable: boolean;
  hourly: HourlyWeatherPoint[];
}

export interface WeatherSnapshotDto {
  ok?: boolean;
  location: string;
  timezone: string;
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

const WEATHER_CACHE_KEY = 'aston_weather_mataram_v1';

function readCachedWeather(): WeatherSnapshotDto | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherSnapshotDto;
    if (!parsed || !parsed.current) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveCachedWeather(snap: WeatherSnapshotDto): void {
  try {
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(snap));
  } catch {
    // Ignore storage quota errors
  }
}

function getWmoInfo(
  code: number | null,
  locale: string
): { label: string; Icon: React.ComponentType<{ className?: string }>; tone: string } {
  const isEn = locale === 'en';
  if (code === null) {
    return {
      label: isEn ? 'Unavailable' : 'Tidak tersedia',
      Icon: Cloud,
      tone: 'text-slate-300',
    };
  }
  if (code === 0) {
    return {
      label: isEn ? 'Clear Sky' : 'Cerah',
      Icon: Sun,
      tone: 'text-amber-300',
    };
  }
  if (code === 1 || code === 2) {
    return {
      label: isEn ? 'Partly Cloudy' : 'Cerah Berawan',
      Icon: CloudSun,
      tone: 'text-[#E7C675]',
    };
  }
  if (code === 3) {
    return {
      label: isEn ? 'Overcast' : 'Berawan Tebal',
      Icon: Cloud,
      tone: 'text-slate-300',
    };
  }
  if (code === 45 || code === 48) {
    return {
      label: isEn ? 'Foggy' : 'Berkabut',
      Icon: CloudFog,
      tone: 'text-slate-300',
    };
  }
  if (code >= 51 && code <= 57) {
    return {
      label: isEn ? 'Drizzle' : 'Gerimis',
      Icon: CloudDrizzle,
      tone: 'text-sky-300',
    };
  }
  if ((code >= 61 && code <= 65) || (code >= 80 && code <= 81)) {
    return {
      label: isEn ? 'Rain' : 'Hujan',
      Icon: CloudRain,
      tone: 'text-sky-300',
    };
  }
  if (code === 66 || code === 67 || code === 82) {
    return {
      label: isEn ? 'Heavy Rain' : 'Hujan Lebat',
      Icon: CloudRain,
      tone: 'text-blue-300',
    };
  }
  if (code >= 95) {
    return {
      label: isEn ? 'Thunderstorm' : 'Badai Petir',
      Icon: CloudLightning,
      tone: 'text-amber-300',
    };
  }
  return {
    label: isEn ? 'Cloudy' : 'Berawan',
    Icon: Cloud,
    tone: 'text-slate-300',
  };
}

function getCurrentWitaHour(): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    return Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  } catch {
    return 0;
  }
}

function formatDayLabel(isoDate: string, locale: string): string {
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    if (!y || !m || !d) return isoDate;
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
      timeZone: 'Asia/Makassar',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
    }).format(dt);
  } catch {
    return isoDate;
  }
}

function formatTemp(value: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${Math.round(value)}°`;
}

type ForecastDayTab = 'today' | 'tomorrow' | 'dayAfter';

export const WeatherPanel: React.FC = () => {
  const { locale, t } = useAppLocale();
  const [data, setData] = useState<WeatherSnapshotDto | null>(() => readCachedWeather());
  const [loading, setLoading] = useState<boolean>(!readCachedWeather());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usingLocalCache, setUsingLocalCache] = useState<boolean>(false);
  const [selectedDay, setSelectedDay] = useState<ForecastDayTab>('today');

  const fetchWeather = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/weather', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as WeatherSnapshotDto;
      if (!json || !json.current) throw new Error('Invalid weather response');

      const hasCurrent = json.current.tempC !== null;
      if (hasCurrent) {
        setData(json);
        saveCachedWeather(json);
        setUsingLocalCache(Boolean(json.isFallback));
      } else {
        const cached = readCachedWeather();
        if (cached && cached.current.tempC !== null) {
          setData({ ...cached, isFallback: true });
          setUsingLocalCache(true);
        } else {
          setData(json);
          setUsingLocalCache(true);
        }
      }
    } catch {
      const cached = readCachedWeather();
      if (cached && cached.current.tempC !== null) {
        setData({ ...cached, isFallback: true });
        setUsingLocalCache(true);
      } else {
        setErrorMsg(
          t(
            'Layanan cuaca sedang tidak dapat dijangkau. Silakan coba muat ulang sebentar lagi.',
            'Weather service is currently unreachable. Please try refreshing again shortly.'
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void fetchWeather();
    const timer = window.setInterval(() => {
      void fetchWeather();
    }, 15 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [fetchWeather]);

  const currentHour = useMemo(() => getCurrentWitaHour(), []);
  const currentMeta = getWmoInfo(data?.current.weatherCode ?? null, locale);
  const CurrentIcon = currentMeta.Icon;

  const todayDisplayHours = useMemo(() => {
    if (!data) return [];
    const upcoming = data.todayHourly.filter((h) => {
      const hh = Number(h.hourLabel.slice(0, 2));
      return Number.isFinite(hh) && hh >= currentHour;
    });
    return upcoming.length > 0 ? upcoming : data.todayHourly;
  }, [currentHour, data]);

  const dayAfter = data?.dayAfterTomorrow ?? null;

  const activeHourlyList: HourlyWeatherPoint[] = useMemo(() => {
    if (!data) return [];
    if (selectedDay === 'today') return todayDisplayHours;
    if (selectedDay === 'tomorrow') return data.tomorrowHourly;
    return dayAfter?.hourlyAvailable ? dayAfter.hourly : [];
  }, [data, dayAfter, selectedDay, todayDisplayHours]);

  return (
    <section
      aria-label={t('Prakiraan Cuaca Cakranegara / Kota Mataram', 'Weather Forecast Cakranegara / Mataram City')}
      className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#E7C675] shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-white truncate">
              {t('Cuaca Cakranegara / Kota Mataram', 'Cakranegara / Mataram City Weather')}
            </h2>
          </div>
          <p className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
            {data?.fetchedAtWita
              ? t(
                  `Diperbarui ${data.fetchedAtWita} · Sumber: ${data.source || 'Open-Meteo'}`,
                  `Updated ${data.fetchedAtWita} · Source: ${data.source || 'Open-Meteo'}`
                )
              : t('Zona waktu: WITA (Asia/Makassar)', 'Timezone: WITA (Asia/Makassar)')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchWeather()}
          disabled={loading}
          className="min-h-[34px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-60 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E7C675]" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 text-[#E7C675]" />
          )}
          <span>{t('Muat Ulang', 'Refresh')}</span>
        </button>
      </div>

      {/* Fallback notice */}
      {(usingLocalCache || data?.isFallback) && data?.current.tempC !== null && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100 flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>
            {t(
              'Menampilkan data cache terakhir karena pembaruan API cuaca sementara gagal.',
              'Showing last cached weather data because the live weather API is temporarily unavailable.'
            )}
          </span>
        </div>
      )}

      {errorMsg && !data?.current.tempC ? (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 p-4 text-xs text-rose-100 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      ) : loading && !data ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-[#E7C675]" />
          <span>{t('Memuat prakiraan cuaca Mataram...', 'Loading Mataram weather forecast...')}</span>
        </div>
      ) : data && data.current.tempC !== null ? (
        <>
          {/* Current Conditions */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 rounded-xl border border-[#254578] bg-[#081428] p-4 flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#132B52] border border-[#254578] flex items-center justify-center shrink-0">
                <CurrentIcon className={`w-8 h-8 ${currentMeta.tone}`} />
              </div>
              <div className="min-w-0">
                <p className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums leading-none">
                  {formatTemp(data.current.tempC)}C
                </p>
                <p className={`text-xs sm:text-sm font-semibold mt-1 ${currentMeta.tone}`}>
                  {currentMeta.label}
                </p>
              </div>
            </div>

            <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-xl border border-[#1E3A63] bg-[#081428] px-3 py-2.5">
                <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-400">
                  <Droplets className="w-3 h-3 text-sky-300" />
                  {t('Kelembapan', 'Humidity')}
                </span>
                <p className="text-base font-bold text-white tabular-nums mt-1">
                  {data.current.humidityPct !== null ? `${data.current.humidityPct}%` : '—'}
                </p>
              </div>

              <div className="rounded-xl border border-[#1E3A63] bg-[#081428] px-3 py-2.5">
                <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-400">
                  <Umbrella className="w-3 h-3 text-indigo-300" />
                  {t('Peluang Hujan', 'Rain Chance')}
                </span>
                <p className="text-base font-bold text-sky-200 tabular-nums mt-1">
                  {data.current.rainChancePct !== null ? `${data.current.rainChancePct}%` : '—'}
                </p>
              </div>

              <div className="rounded-xl border border-[#1E3A63] bg-[#081428] px-3 py-2.5">
                <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-400">
                  <Thermometer className="w-3 h-3 text-amber-300" />
                  {t('Terasa', 'Feels Like')}
                </span>
                <p className="text-base font-bold text-white tabular-nums mt-1">
                  {formatTemp(data.current.feelsLikeC)}C
                </p>
              </div>

              <div className="rounded-xl border border-[#1E3A63] bg-[#081428] px-3 py-2.5">
                <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-400">
                  <Wind className="w-3 h-3 text-emerald-300" />
                  {t('Angin', 'Wind')}
                </span>
                <p className="text-base font-bold text-white tabular-nums mt-1">
                  {data.current.windKmh !== null ? `${data.current.windKmh} km/j` : '—'}
                </p>
              </div>
            </div>
          </div>

          {/* Day switcher */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedDay('today')}
                className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  selectedDay === 'today'
                    ? 'bg-[#D4A853] border-[#E7C675] text-[#081428]'
                    : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                }`}
              >
                {t('Hari Ini (Per Jam)', 'Today (Hourly)')}
              </button>
              <button
                type="button"
                onClick={() => setSelectedDay('tomorrow')}
                className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  selectedDay === 'tomorrow'
                    ? 'bg-[#D4A853] border-[#E7C675] text-[#081428]'
                    : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                }`}
              >
                {t('Besok (Per Jam)', 'Tomorrow (Hourly)')}
              </button>
              <button
                type="button"
                onClick={() => setSelectedDay('dayAfter')}
                className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  selectedDay === 'dayAfter'
                    ? 'bg-[#D4A853] border-[#E7C675] text-[#081428]'
                    : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                }`}
              >
                {dayAfter?.hourlyAvailable
                  ? t('Lusa (Per Jam)', 'Day After (Hourly)')
                  : t('Lusa (Ringkasan)', 'Day After (Summary)')}
              </button>
            </div>

            {activeHourlyList.length > 0 ? (
              <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1">
                {activeHourlyList.map((pt) => {
                  const meta = getWmoInfo(pt.weatherCode, locale);
                  const HourIcon = meta.Icon;
                  const isNowHour =
                    selectedDay === 'today' &&
                    pt.hourLabel.startsWith(`${String(currentHour).padStart(2, '0')}:`);
                  return (
                    <div
                      key={pt.timeIso}
                      className={`min-w-[82px] shrink-0 rounded-xl border px-2.5 py-2.5 text-center space-y-1.5 ${
                        isNowHour
                          ? 'bg-[#132B52] border-[#D4A853]/70'
                          : 'bg-[#081428] border-[#1E3A63]'
                      }`}
                    >
                      <p className="text-[10px] font-semibold text-slate-300 tabular-nums">
                        {isNowHour ? t('Sekarang', 'Now') : pt.hourLabel}
                      </p>
                      <div className="flex justify-center">
                        <HourIcon className={`w-5 h-5 ${meta.tone}`} />
                      </div>
                      <p className="text-sm font-bold text-white tabular-nums">
                        {formatTemp(pt.tempC)}
                      </p>
                      <p className="text-[10px] text-sky-300 tabular-nums inline-flex items-center justify-center gap-0.5">
                        <Umbrella className="w-2.5 h-2.5" />
                        {pt.rainChancePct !== null ? `${pt.rainChancePct}%` : '—'}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : selectedDay === 'dayAfter' && dayAfter ? (
              <div className="rounded-xl border border-[#254578] bg-[#081428] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {(() => {
                    const meta = getWmoInfo(dayAfter.weatherCode, locale);
                    const DayIcon = meta.Icon;
                    return (
                      <>
                        <DayIcon className={`w-8 h-8 ${meta.tone} shrink-0`} />
                        <div>
                          <p className="text-xs font-bold text-white">
                            {formatDayLabel(dayAfter.dateIso, locale)}
                          </p>
                          <p className={`text-xs ${meta.tone}`}>{meta.label}</p>
                        </div>
                      </>
                    );
                  })()}
                </div>
                <div className="flex items-center gap-4 text-xs tabular-nums">
                  <span className="text-slate-200">
                    {t('Suhu', 'Temp')}: <strong>{formatTemp(dayAfter.tempMinC)}</strong> –{' '}
                    <strong>{formatTemp(dayAfter.tempMaxC)}</strong>C
                  </span>
                  <span className="text-sky-300 inline-flex items-center gap-1">
                    <Umbrella className="w-3.5 h-3.5" />
                    {t('Maks', 'Max')}{' '}
                    <strong>
                      {dayAfter.rainChanceMaxPct !== null ? `${dayAfter.rainChanceMaxPct}%` : '—'}
                    </strong>
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[#1E3A63] bg-[#081428] px-3 py-4 text-center text-xs text-slate-400">
                {t(
                  'Data prakiraan per jam untuk periode ini belum tersedia.',
                  'Hourly forecast data for this period is not available yet.'
                )}
              </div>
            )}

            {/* Compact 3-day summary strip */}
            {data.daily.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                {data.daily.map((day, idx) => {
                  const meta = getWmoInfo(day.weatherCode, locale);
                  const DIcon = meta.Icon;
                  const title =
                    idx === 0
                      ? t('Hari Ini', 'Today')
                      : idx === 1
                        ? t('Besok', 'Tomorrow')
                        : t('Lusa', 'Day After');
                  return (
                    <div
                      key={day.dateIso}
                      className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <DIcon className={`w-4 h-4 shrink-0 ${meta.tone}`} />
                        <div className="min-w-0">
                          <p className="font-semibold text-white truncate">
                            {title} · {formatDayLabel(day.dateIso, locale)}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">{meta.label}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-bold text-slate-100">
                          {formatTemp(day.tempMinC)} / {formatTemp(day.tempMaxC)}
                        </p>
                        <p className="text-[10px] text-sky-300">
                          {day.rainChanceMaxPct !== null ? `${day.rainChanceMaxPct}%` : '—'}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-[#1E3A63] bg-[#081428] p-4 text-center text-xs text-slate-300">
          {t(
            'Data cuaca belum tersedia. Tekan Muat Ulang untuk mencoba kembali.',
            'Weather data is not available yet. Press Refresh to retry.'
          )}
        </div>
      )}
    </section>
  );
};
