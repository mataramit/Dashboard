import type { SignageEvent } from '../types';

const HHMM_REGEX = /^([01]\d|2[0-3]|24):([0-5]\d)$/;
const YMD_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export function normalizeSignageHHMM(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  const match = trimmed.match(HHMM_REGEX);
  if (!match) return '';
  if (match[1] === '24' && match[2] !== '00') return '';
  return trimmed;
}

export function normalizeSignageDate(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (YMD_REGEX.test(trimmed)) return trimmed;
  // Support legacy ISO timestamps safely by truncating to YYYY-MM-DD if valid
  if (trimmed.length >= 10 && YMD_REGEX.test(trimmed.slice(0, 10))) {
    return trimmed.slice(0, 10);
  }
  return '';
}

export function parseSignageHHMMToMinutes(hhmm: string): number {
  const normalized = normalizeSignageHHMM(hhmm);
  if (!normalized) return -1;
  const [hhStr, mmStr] = normalized.split(':');
  const hh = Number(hhStr);
  const mm = Number(mmStr);
  return hh * 60 + mm;
}

export function getWitaDateAndMinutes(nowMs = Date.now()): {
  dateWita: string;
  minutesWita: number;
  timeShortWita: string;
} {
  const wita = new Date(nowMs + 8 * 60 * 60 * 1000);
  const year = wita.getUTCFullYear();
  const month = String(wita.getUTCMonth() + 1).padStart(2, '0');
  const day = String(wita.getUTCDate()).padStart(2, '0');
  const hhNum = wita.getUTCHours();
  const mmNum = wita.getUTCMinutes();
  const hh = String(hhNum).padStart(2, '0');
  const mm = String(mmNum).padStart(2, '0');
  return {
    dateWita: `${year}-${month}-${day}`,
    minutesWita: hhNum * 60 + mmNum,
    timeShortWita: `${hh}:${mm}`,
  };
}

export function isMinutesInSignageWindow(
  currentMinutes: number,
  rawStartTime?: string,
  rawEndTime?: string
): boolean {
  const startNorm = normalizeSignageHHMM(rawStartTime);
  const endNorm = normalizeSignageHHMM(rawEndTime);
  if (!startNorm && !endNorm) return true;

  const startMin = startNorm ? parseSignageHHMMToMinutes(startNorm) : -1;
  let endMin = endNorm ? parseSignageHHMMToMinutes(endNorm) : -1;

  // Treat 23:59 as inclusive through end of day (1440), and 00:00 as 24:00 when paired with a start time
  if (endNorm === '23:59') {
    endMin = 1440;
  } else if (endNorm === '00:00' && startMin > 0) {
    endMin = 1440;
  }

  if (startMin >= 0 && endMin >= 0) {
    if (startMin === endMin) {
      return true;
    }
    if (startMin < endMin) {
      return currentMinutes >= startMin && currentMinutes < endMin;
    }
    // Cross-midnight schedule (e.g. 22:00 - 06:00)
    return currentMinutes >= startMin || currentMinutes < endMin;
  }

  if (startMin >= 0) {
    return currentMinutes >= startMin;
  }
  if (endMin >= 0) {
    return currentMinutes < endMin;
  }
  return true;
}

export type SignageEventScheduleStatus =
  | 'live'
  | 'outside-hours'
  | 'scheduled'
  | 'expired'
  | 'paused';

export function evaluateSignageEventSchedule(
  event: Pick<
    SignageEvent,
    'isActive' | 'mediaItems' | 'startDate' | 'endDate' | 'startTime' | 'endTime'
  >,
  nowMs = Date.now()
): SignageEventScheduleStatus {
  if (!event.isActive || !Array.isArray(event.mediaItems) || event.mediaItems.length === 0) {
    return 'paused';
  }

  const { dateWita, minutesWita } = getWitaDateAndMinutes(nowMs);
  const startDate = normalizeSignageDate(event.startDate);
  const endDate = normalizeSignageDate(event.endDate);

  if (startDate && dateWita < startDate) {
    return 'scheduled';
  }
  if (endDate && dateWita > endDate) {
    return 'expired';
  }

  if (!isMinutesInSignageWindow(minutesWita, event.startTime, event.endTime)) {
    return 'outside-hours';
  }

  return 'live';
}

export function isSignageEventCurrentlyActive(
  event: Pick<
    SignageEvent,
    'isActive' | 'mediaItems' | 'startDate' | 'endDate' | 'startTime' | 'endTime'
  >,
  nowMs = Date.now()
): boolean {
  return evaluateSignageEventSchedule(event, nowMs) === 'live';
}

export function formatSignageTimeRange(
  startTime?: string,
  endTime?: string
): string {
  const start = normalizeSignageHHMM(startTime);
  const end = normalizeSignageHHMM(endTime);
  if (start && end) return `${start}–${end} WITA`;
  if (start) return `≥ ${start} WITA`;
  if (end) return `≤ ${end} WITA`;
  return '24 Jam';
}
