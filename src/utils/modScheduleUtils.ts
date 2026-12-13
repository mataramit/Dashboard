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
  dayOffset: 0 | 1;
  targetExecutionDate: string;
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

export function normalizeModDayOffset(raw: unknown): 0 | 1 {
  if (raw === 1 || raw === '1' || raw === true || raw === 'h+1' || raw === 'H+1' || raw === 'next_day') {
    return 1;
  }
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? 1 : 0;
}

export function addDaysToYmd(yyyyMmDd: string, offsetDays: number): string {
  const m = yyyyMmDd.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m || !offsetDays) return yyyyMmDd;
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Math.trunc(offsetDays));
  const d = new Date(utc);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${day}`;
}

export function parseModHHMMToMinutes(hhmm: string): number {
  const match = hhmm.match(HHMM_REGEX);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatModActiveHoursLabel(
  activeStartTime?: string,
  activeEndTime?: string,
  activeDayOffset?: unknown
): string {
  const start = normalizeModHHMM(activeStartTime);
  const end = normalizeModHHMM(activeEndTime);
  const dayOffset = normalizeModDayOffset(activeDayOffset);
  const prefix = dayOffset === 1 ? 'H+1 · ' : '';

  if (start && end) return `${prefix}${start} - ${end} WITA`;
  if (start) return `${prefix}Mulai ${start} WITA`;
  if (end) return `${prefix}Hingga ${end} WITA`;
  return dayOffset === 1 ? 'H+1 (Hari Berikutnya · 24 Jam)' : 'Setiap Saat (24 Jam)';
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
  activeDayOffset?: unknown;
  reportDate: string;
  todayWita: string;
  currentTimeShortWita: string;
}): ModActiveWindowEvaluation {
  const start = normalizeModHHMM(params.activeStartTime);
  const end = normalizeModHHMM(params.activeEndTime);
  const dayOffset = normalizeModDayOffset(params.activeDayOffset);
  const targetExecutionDate =
    dayOffset > 0 ? addDaysToYmd(params.reportDate, dayOffset) : params.reportDate;
  const label = formatModActiveHoursLabel(start, end, dayOffset);
  const hasTimeBounds = Boolean(start || end);
  const hasWindow = hasTimeBounds || dayOffset > 0;

  if (!hasWindow) {
    return {
      hasWindow: false,
      allowed: true,
      dayOffset: 0,
      targetExecutionDate,
      status: 'always',
      label,
      reason: 'Checklist aktif sepanjang waktu.',
    };
  }

  if (targetExecutionDate > params.todayWita) {
    return {
      hasWindow: true,
      allowed: false,
      dayOffset,
      targetExecutionDate,
      status: 'future_date',
      label,
      reason:
        dayOffset === 1
          ? `Checklist ini dijadwalkan untuk H+1 / hari berikutnya (${targetExecutionDate}${hasTimeBounds ? ` pukul ${label.replace(/^H\+1 · /, '')}` : ''}) setelah closing hari ${params.reportDate} selesai.`
          : `Tanggal ${targetExecutionDate} belum masuk jadwal aktif (${label}).`,
    };
  }

  // Past target execution dates already passed their scheduled window; allow completion of backlog reports
  if (targetExecutionDate < params.todayWita) {
    return {
      hasWindow: true,
      allowed: true,
      dayOffset,
      targetExecutionDate,
      status: 'active',
      label,
      reason:
        dayOffset === 1
          ? `Jadwal H+1 (${targetExecutionDate}, ${label}).`
          : `Jadwal aktif: ${label}.`,
    };
  }

  // targetExecutionDate === params.todayWita
  if (!hasTimeBounds) {
    return {
      hasWindow: true,
      allowed: true,
      dayOffset,
      targetExecutionDate,
      status: 'active',
      label,
      reason:
        dayOffset === 1
          ? `Sudah masuk hari H+1 (${targetExecutionDate}) untuk laporan tanggal ${params.reportDate}.`
          : 'Checklist aktif sepanjang waktu.',
    };
  }

  const nowMin = parseModHHMMToMinutes(normalizeModHHMM(params.currentTimeShortWita));
  const startMin = start ? parseModHHMMToMinutes(start) : -1;
  const endMin = end ? parseModHHMMToMinutes(end) : -1;

  if (nowMin < 0) {
    return {
      hasWindow: true,
      allowed: true,
      dayOffset,
      targetExecutionDate,
      status: 'active',
      label,
      reason: `Jadwal aktif: ${label}.`,
    };
  }

  const dateCtx =
    dayOffset === 1
      ? `H+1 (${targetExecutionDate}) `
      : '';

  if (startMin >= 0 && endMin >= 0) {
    const isOvernight = startMin > endMin;
    const isActive = isOvernight
      ? nowMin >= startMin || nowMin <= endMin
      : nowMin >= startMin && nowMin <= endMin;

    if (isActive) {
      return {
        hasWindow: true,
        allowed: true,
        dayOffset,
        targetExecutionDate,
        status: 'active',
        label,
        reason: `Sedang masuk jadwal aktif ${dateCtx}(${label}).`,
      };
    }

    const beforeStart = !isOvernight
      ? nowMin < startMin
      : nowMin > endMin && nowMin < startMin;

    return {
      hasWindow: true,
      allowed: false,
      dayOffset,
      targetExecutionDate,
      status: beforeStart ? 'before_start' : 'after_end',
      label,
      reason: beforeStart
        ? `Belum masuk waktunya. Checklist ini aktif ${dateCtx}pukul ${start} - ${end} WITA (sekarang ${params.currentTimeShortWita} WITA).`
        : `Sudah melewati jam aktif. Checklist ini hanya aktif ${dateCtx}pukul ${start} - ${end} WITA (sekarang ${params.currentTimeShortWita} WITA).`,
    };
  }

  if (startMin >= 0) {
    const isActive = nowMin >= startMin;
    return {
      hasWindow: true,
      allowed: isActive,
      dayOffset,
      targetExecutionDate,
      status: isActive ? 'active' : 'before_start',
      label,
      reason: isActive
        ? `Sedang masuk jadwal aktif ${dateCtx}(${label}).`
        : `Belum masuk waktunya. Checklist ini baru aktif ${dateCtx}mulai ${start} WITA (sekarang ${params.currentTimeShortWita} WITA).`,
    };
  }

  const isActive = nowMin <= endMin;
  return {
    hasWindow: true,
    allowed: isActive,
    dayOffset,
    targetExecutionDate,
    status: isActive ? 'active' : 'after_end',
    label,
    reason: isActive
      ? `Sedang masuk jadwal aktif ${dateCtx}(${label}).`
      : `Sudah melewati batas jam aktif ${dateCtx}(${label}, sekarang ${params.currentTimeShortWita} WITA).`,
  };
}
