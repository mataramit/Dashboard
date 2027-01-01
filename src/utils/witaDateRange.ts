import type { SupportedLocale } from '../types/fleet';

export const WITA_TIME_ZONE = 'Asia/Makassar';
export const MAX_REPORT_RANGE_DAYS = 366;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDateString(value: string | undefined | null): value is string {
  return typeof value === 'string' && ISO_DATE_RE.test(value.trim());
}

export function getWitaTodayIso(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: WITA_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    const wita = new Date(date.getTime() + 8 * 60 * 60 * 1000);
    return wita.toISOString().slice(0, 10);
  }
}

export function getWitaMonthStartIso(date: Date = new Date()): string {
  const today = getWitaTodayIso(date);
  return `${today.slice(0, 8)}01`;
}

export function getWitaDaysAgoIso(days: number, fromDate: Date = new Date()): string {
  const today = getWitaTodayIso(fromDate);
  const [y, m, d] = today.split('-').map(Number);
  const utc = Date.UTC(y, (m || 1) - 1, (d || 1) - Math.max(0, Math.floor(days)));
  return new Date(utc).toISOString().slice(0, 10);
}

export function diffIsoDaysInclusive(fromIso: string, toIso: string): number {
  if (!isIsoDateString(fromIso) || !isIsoDateString(toIso)) return 0;
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const startMs = Date.UTC(fy, (fm || 1) - 1, fd || 1);
  const endMs = Date.UTC(ty, (tm || 1) - 1, td || 1);
  if (endMs < startMs) return 0;
  return Math.round((endMs - startMs) / 86_400_000) + 1;
}

export interface ValidatedDateRange {
  from: string;
  to: string;
  days: number;
  valid: boolean;
  error?: string;
}

export function validateWitaDateRange(
  rawFrom: string,
  rawTo: string,
  locale: SupportedLocale = 'id',
  maxDays: number = MAX_REPORT_RANGE_DAYS
): ValidatedDateRange {
  const from = rawFrom.trim();
  const to = rawTo.trim();
  const isEn = locale === 'en';

  if (from && !isIsoDateString(from)) {
    return {
      from: '',
      to,
      days: 0,
      valid: false,
      error: isEn ? 'Start date format is invalid.' : 'Format tanggal awal tidak valid.',
    };
  }
  if (to && !isIsoDateString(to)) {
    return {
      from,
      to: '',
      days: 0,
      valid: false,
      error: isEn ? 'End date format is invalid.' : 'Format tanggal akhir tidak valid.',
    };
  }
  if (from && to && from > to) {
    return {
      from,
      to,
      days: 0,
      valid: false,
      error: isEn
        ? 'Start date must be on or before end date.'
        : 'Tanggal awal tidak boleh melebihi tanggal akhir.',
    };
  }
  if (from && to) {
    const days = diffIsoDaysInclusive(from, to);
    if (days > maxDays) {
      return {
        from,
        to,
        days,
        valid: false,
        error: isEn
          ? `Maximum report range is ${maxDays} days.`
          : `Rentang tanggal laporan maksimal ${maxDays} hari.`,
      };
    }
    return { from, to, days, valid: true };
  }
  return { from, to, days: 0, valid: true };
}

export function formatShortDateByLocale(
  iso: string | null | undefined,
  locale: SupportedLocale = 'id'
): string {
  if (!iso || !isIsoDateString(iso)) return iso || '-';
  const [y, m, d] = iso.split('-');
  return locale === 'en' ? `${y}-${m}-${d}` : `${d}/${m}/${y}`;
}

export function formatWitaDateTimeByLocale(
  input: string | Date | undefined,
  locale: SupportedLocale = 'id',
  withSeconds = false
): string {
  if (!input) return '-';
  try {
    const dt = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(dt.getTime())) return String(input);
    const intlLocale = locale === 'en' ? 'en-GB' : 'id-ID';
    const text = new Intl.DateTimeFormat(intlLocale, {
      timeZone: WITA_TIME_ZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      ...(withSeconds ? { second: '2-digit' } : {}),
      hour12: false,
    }).format(dt);
    return `${text} WITA`;
  } catch {
    return String(input);
  }
}

export function extractWitaIsoDate(timestampIso: string | undefined): string {
  if (!timestampIso) return '';
  if (isIsoDateString(timestampIso)) return timestampIso;
  const parsed = Date.parse(timestampIso);
  if (!Number.isFinite(parsed)) return '';
  return getWitaTodayIso(new Date(parsed));
}

export function isIsoDateInRange(
  targetIso: string | undefined,
  from: string,
  to: string
): boolean {
  if (!from && !to) return true;
  if (!targetIso) return false;
  const day = extractWitaIsoDate(targetIso);
  if (!day) return false;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function escapeCsvCellSafe(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function triggerCsvDownload(filename: string, headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): void {
  const lines = [
    headers.map(escapeCsvCellSafe).join(','),
    ...rows.map((r) => r.map(escapeCsvCellSafe).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}\r\n`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
