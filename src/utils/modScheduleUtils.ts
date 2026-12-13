export interface ModScheduleEntry {
  date: string; // YYYY-MM-DD
  assignedUserKey: string;
  assignedUserName: string;
  assignedDepartment: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ModActiveWindowEvaluation {
  hasWindow: boolean;
  allowed: boolean;
  status: 'always' | 'active' | 'before_start' | 'after_end' | 'future_date';
  label: string;
  reason: string;
}

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function normalizeModHHMM(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!HHMM_REGEX.test(trimmed)) return '';
  return trimmed;
}

export function parseModHHMMToMinutes(hhmm: string): number {
  const match = hhmm.match(HHMM_REGEX);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatModActiveHoursLabel(
  activeStartTime?: string,
  activeEndTime?: string
): string {
  const start = normalizeModHHMM(activeStartTime);
  const end = normalizeModHHMM(activeEndTime);
  if (start && end) return `${start} - ${end} WITA`;
  if (start) return `Mulai ${start} WITA`;
  if (end) return `Hingga ${end} WITA`;
  return 'Setiap Saat (24 Jam)';
}

export function getClientWitaDateAndTime(date: Date = new Date()): {
  modDate: string;
  modTimeShort: string;
} {
  const witaMs = date.getTime() + 8 * 60 * 60 * 1000;
  const wita = new Date(witaMs);
  const year = wita.getUTCFullYear();
  const month = String(wita.getUTCMonth() + 1).padStart(2, '0');
  const day = String(wita.getUTCDate()).padStart(2, '0');
  const hh = String(wita.getUTCHours()).padStart(2, '0');
  const mm = String(wita.getUTCMinutes()).padStart(2, '0');
  return {
    modDate: `${year}-${month}-${day}`,
    modTimeShort: `${hh}:${mm}`,
  };
}

export function evaluateModActiveWindow(params: {
  activeStartTime?: string;
  activeEndTime?: string;
  reportDate: string;
  todayWita: string;
  currentTimeShortWita: string;
}): ModActiveWindowEvaluation {
  const start = normalizeModHHMM(params.activeStartTime);
  const end = normalizeModHHMM(params.activeEndTime);
  const label = formatModActiveHoursLabel(start, end);

  if (!start && !end) {
    return {
      hasWindow: false,
      allowed: true,
      status: 'always',
      label,
      reason: 'Checklist aktif sepanjang waktu.',
    };
  }

  if (params.reportDate > params.todayWita) {
    return {
      hasWindow: true,
      allowed: false,
      status: 'future_date',
      label,
      reason: `Tanggal ${params.reportDate} belum masuk jadwal aktif (${label}).`,
    };
  }

  // Past report dates already passed their scheduled window; only enforce live clock on today's date
  if (params.reportDate < params.todayWita) {
    return {
      hasWindow: true,
      allowed: true,
      status: 'active',
      label,
      reason: `Jadwal aktif: ${label}.`,
    };
  }

  const nowMin = parseModHHMMToMinutes(normalizeModHHMM(params.currentTimeShortWita));
  const startMin = start ? parseModHHMMToMinutes(start) : -1;
  const endMin = end ? parseModHHMMToMinutes(end) : -1;

  if (nowMin < 0) {
    return {
      hasWindow: true,
      allowed: true,
      status: 'active',
      label,
      reason: `Jadwal aktif: ${label}.`,
    };
  }

  if (startMin >= 0 && endMin >= 0) {
    const isOvernight = startMin > endMin;
    const isActive = isOvernight
      ? nowMin >= startMin || nowMin <= endMin
      : nowMin >= startMin && nowMin <= endMin;

    if (isActive) {
      return {
        hasWindow: true,
        allowed: true,
        status: 'active',
        label,
        reason: `Sedang masuk jam aktif (${label}).`,
      };
    }

    const beforeStart = !isOvernight
      ? nowMin < startMin
      : nowMin > endMin && nowMin < startMin;

    return {
      hasWindow: true,
      allowed: false,
      status: beforeStart ? 'before_start' : 'after_end',
      label,
      reason: beforeStart
        ? `Belum masuk waktunya. Checklist ini hanya aktif pukul ${label} (sekarang ${params.currentTimeShortWita} WITA).`
        : `Sudah melewati jam aktif. Checklist ini hanya aktif pukul ${label} (sekarang ${params.currentTimeShortWita} WITA).`,
    };
  }

  if (startMin >= 0) {
    const isActive = nowMin >= startMin;
    return {
      hasWindow: true,
      allowed: isActive,
      status: isActive ? 'active' : 'before_start',
      label,
      reason: isActive
        ? `Sedang masuk jam aktif (${label}).`
        : `Belum masuk waktunya. Checklist ini baru aktif ${label} (sekarang ${params.currentTimeShortWita} WITA).`,
    };
  }

  const isActive = nowMin <= endMin;
  return {
    hasWindow: true,
    allowed: isActive,
    status: isActive ? 'active' : 'after_end',
    label,
    reason: isActive
      ? `Sedang masuk jam aktif (${label}).`
      : `Sudah melewati batas jam aktif (${label}, sekarang ${params.currentTimeShortWita} WITA).`,
  };
}
