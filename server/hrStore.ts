import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from './appsScriptSync.ts';

export const DEFAULT_HR_PERMIT_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1aRfEHSxqVNqEhIS_RJJJet-vK3fcyx1bx1xQIokmJL4/edit?usp=sharing';
export const DEFAULT_HR_PERMIT_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzfBy0UBwDJrn51obQdGIOrtuiPbb0JR5P1Wx3wEKX3KrvJGFTZLiNYmQ89LFQ-3dri/exec';

export type HrPermitStatus =
  | 'pending_dept'
  | 'pending_hr'
  | 'pending_security'
  | 'approved'
  | 'rejected';

export type HrPermitStage = 'dept' | 'hr' | 'security';
export type HrPermitStageDecision = 'pending' | 'approved' | 'rejected';

export interface HrPermitStageRecord {
  status: HrPermitStageDecision;
  decidedByName?: string;
  decidedByKey?: string;
  decidedAt?: string;
  decidedTimeWita?: string;
  note?: string;
}

export interface HrPermitRecord {
  id: string;
  permitNumber: string;
  date: string; // YYYY-MM-DD
  employeeName: string;
  position: string;
  department: string;
  timeOut: string; // HH:mm
  reason: string;
  durationAllowed: string;
  requesterWhatsapp: string;
  status: HrPermitStatus;
  deptApproval: HrPermitStageRecord;
  hrApproval: HrPermitStageRecord;
  securityApproval: HrPermitStageRecord;
  rejectedStage?: HrPermitStage;
  rejectedByName?: string;
  rejectedAt?: string;
  rejectNote?: string;
  createdByKey: string;
  createdByName: string;
  createdByDepartment: string;
  createdAt: string;
  updatedAt: string;
}

export interface HrPermitHistoryEntry {
  id: string;
  timestamp: string;
  action: 'created' | 'approved' | 'rejected' | 'deleted' | 'synced';
  summary: string;
  actorName: string;
  actorDepartment: string;
  relatedId?: string;
}

export interface HrDeptApproverRule {
  employeeDepartment: string;
  leaderDepartment: string;
}

export const DEFAULT_HR_DEPT_RULES: HrDeptApproverRule[] = [
  { employeeDepartment: 'IT', leaderDepartment: 'Accounting / Finance' },
  { employeeDepartment: 'Security', leaderDepartment: 'HRD' },
];

export interface HrPermitDatabaseState {
  permits: HrPermitRecord[];
  history: HrPermitHistoryEntry[];
  deptApproverRules?: HrDeptApproverRule[];
  sheetsSync: SheetsSyncStoredConfig;
}

export interface HrPermitActorInfo {
  userKey: string;
  displayName: string;
  department: string;
}

export interface HrPermitStats {
  totalPermits: number;
  pendingDeptCount: number;
  pendingHrCount: number;
  pendingSecurityCount: number;
  approvedCount: number;
  rejectedCount: number;
  totalHistory: number;
}

export interface HrPermitSnapshot {
  permits: HrPermitRecord[];
  history: HrPermitHistoryEntry[];
  deptApproverRules: HrDeptApproverRule[];
  stats: HrPermitStats;
  sheetsSync?: SheetsSyncPublicConfig;
}

export interface HrStoreOptions {
  skipDisk?: boolean;
  initialState?: unknown;
  onChange?: (state: HrPermitDatabaseState) => void;
}

const MAX_PERMITS = 2000;
const MAX_HISTORY = 1000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'hr-permits.json');

const IS_CLOUDFLARE_RUNTIME =
  typeof (globalThis as Record<string, unknown>).WebSocketPair !== 'undefined' ||
  (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers');

export function getHrWitaParts(dateInput: Date = new Date()): {
  date: string;
  time: string;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(dateInput);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hh = map.hour === '24' ? '00' : map.hour || '00';
  return {
    date: `${map.year || '2026'}-${map.month || '01'}-${map.day || '01'}`,
    time: `${hh}:${map.minute || '00'}`,
  };
}

export function hrStageLabel(stage: HrPermitStage): string {
  if (stage === 'dept') return 'Department Head';
  if (stage === 'hr') return 'HR Department';
  return 'Security';
}

export function hrStatusLabel(status: HrPermitStatus): string {
  switch (status) {
    case 'pending_dept':
      return 'Menunggu Dept Head';
    case 'pending_hr':
      return 'Menunggu HR';
    case 'pending_security':
      return 'Menunggu Security';
    case 'approved':
      return 'Disetujui Lengkap';
    case 'rejected':
      return 'Ditolak';
  }
}

export function buildPermitCaptureBlock(permit: HrPermitRecord): string {
  const stepMark = (s: HrPermitStageDecision) =>
    s === 'approved' ? '✅' : s === 'rejected' ? '❌' : '⏳';
  return [
    '──── RINGKASAN EOP FORM ────',
    `No. Permit : ${permit.permitNumber}`,
    `Tanggal    : ${permit.date}`,
    `Nama       : ${permit.employeeName}`,
    `Posisi/Dept: ${permit.position} / ${permit.department}`,
    `Time Out   : ${permit.timeOut} WITA`,
    `Durasi     : ${permit.durationAllowed}`,
    `Alasan     : ${permit.reason}`,
    `WA Pemohon : ${permit.requesterWhatsapp || '-'}`,
    '',
    'Status Approval Berjenjang:',
    `1. Dept Head : ${stepMark(permit.deptApproval.status)} ${permit.deptApproval.decidedByName || (permit.deptApproval.status === 'pending' ? 'Menunggu' : '-')}`,
    `2. HR Dept   : ${stepMark(permit.hrApproval.status)} ${permit.hrApproval.decidedByName || (permit.hrApproval.status === 'pending' ? 'Menunggu' : '-')}`,
    `3. Security  : ${stepMark(permit.securityApproval.status)} ${permit.securityApproval.decidedByName || (permit.securityApproval.status === 'pending' ? 'Menunggu' : '-')}`,
    '──────────────────────────',
  ].join('\n');
}

export function normalizeHrDeptKey(raw?: string): string {
  const clean = (raw || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return '';
  if (['fb', 'fnb', 'foodbeverage', 'kitchen', 'fnbservice', 'fbproduct'].includes(clean)) return 'fb';
  if (['fo', 'frontoffice', 'reception'].includes(clean)) return 'fo';
  if (['hk', 'housekeeping'].includes(clean)) return 'hk';
  if (['hr', 'hrd', 'humanresource', 'humanresources'].includes(clean)) return 'hr';
  if (['eng', 'engineering', 'maintenance'].includes(clean)) return 'eng';
  if (['acc', 'accounting', 'finance', 'accountingfinance'].includes(clean)) return 'acc';
  if (['it', 'informationtechnology'].includes(clean)) return 'it';
  if (['sm', 'sales', 'salesmarketing', 'marketing'].includes(clean)) return 'sales';
  if (['sec', 'security'].includes(clean)) return 'sec';
  return clean;
}

export function hrLeaderDeptMatches(
  leaderDept: string | undefined,
  employeeDept: string | undefined,
  rules: HrDeptApproverRule[] = DEFAULT_HR_DEPT_RULES
): boolean {
  const lKey = normalizeHrDeptKey(leaderDept);
  const eKey = normalizeHrDeptKey(employeeDept);
  if (!lKey || !eKey) return false;
  if (lKey === eKey || lKey.includes(eKey) || eKey.includes(lKey)) return true;
  for (const rule of rules) {
    const rEmp = normalizeHrDeptKey(rule.employeeDepartment);
    const rLead = normalizeHrDeptKey(rule.leaderDepartment);
    if (!rEmp || !rLead) continue;
    const empMatches = eKey === rEmp || eKey.includes(rEmp) || rEmp.includes(eKey);
    const leadMatches = lKey === rLead || lKey.includes(rLead) || rLead.includes(lKey);
    if (empMatches && leadMatches) return true;
  }
  return false;
}

function normalizeDeptRules(raw: unknown): HrDeptApproverRule[] {
  if (!Array.isArray(raw)) return DEFAULT_HR_DEPT_RULES.map((r) => ({ ...r }));
  const out: HrDeptApproverRule[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const employeeDepartment = sanitizeText(obj.employeeDepartment, 80);
    const leaderDepartment = sanitizeText(obj.leaderDepartment, 80);
    if (!employeeDepartment || !leaderDepartment) continue;
    const sig = `${normalizeHrDeptKey(employeeDepartment)}->${normalizeHrDeptKey(leaderDepartment)}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ employeeDepartment, leaderDepartment });
  }
  return out;
}

function makeEmptyState(): HrPermitDatabaseState {
  return {
    permits: [],
    history: [],
    deptApproverRules: DEFAULT_HR_DEPT_RULES.map((r) => ({ ...r })),
    sheetsSync: {
      enabled: true,
      scriptUrl: DEFAULT_HR_PERMIT_SCRIPT_URL,
      scriptSecret: '',
    },
  };
}

function sanitizePhone(raw: unknown): string {
  const digits = String(raw ?? '').replace(/[^\d+]/g, '').trim();
  return digits.slice(0, 24);
}

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/\r/g, '')
    .trim()
    .slice(0, maxLen);
}

function normalizeStageRecord(raw: unknown): HrPermitStageRecord {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const status: HrPermitStageDecision =
    obj.status === 'approved' || obj.status === 'rejected' ? obj.status : 'pending';
  return {
    status,
    ...(typeof obj.decidedByName === 'string' && obj.decidedByName.trim()
      ? { decidedByName: obj.decidedByName.trim().slice(0, 120) }
      : {}),
    ...(typeof obj.decidedByKey === 'string' && obj.decidedByKey.trim()
      ? { decidedByKey: obj.decidedByKey.trim().slice(0, 160) }
      : {}),
    ...(typeof obj.decidedAt === 'string' && obj.decidedAt.trim()
      ? { decidedAt: obj.decidedAt.trim().slice(0, 40) }
      : {}),
    ...(typeof obj.decidedTimeWita === 'string' && obj.decidedTimeWita.trim()
      ? { decidedTimeWita: obj.decidedTimeWita.trim().slice(0, 20) }
      : {}),
    ...(typeof obj.note === 'string' && obj.note.trim()
      ? { note: obj.note.trim().slice(0, 300) }
      : {}),
  };
}

function normalizePermit(raw: unknown): HrPermitRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = sanitizeText(o.id, 100);
  const employeeName = sanitizeText(o.employeeName, 140);
  if (!id || !employeeName) return null;
  const deptApproval = normalizeStageRecord(o.deptApproval);
  const hrApproval = normalizeStageRecord(o.hrApproval);
  const securityApproval = normalizeStageRecord(o.securityApproval);
  const rawStatus = o.status;
  const validStatuses: HrPermitStatus[] = [
    'pending_dept',
    'pending_hr',
    'pending_security',
    'approved',
    'rejected',
  ];
  const status: HrPermitStatus = validStatuses.includes(rawStatus as HrPermitStatus)
    ? (rawStatus as HrPermitStatus)
    : deptApproval.status === 'rejected' ||
        hrApproval.status === 'rejected' ||
        securityApproval.status === 'rejected'
      ? 'rejected'
      : securityApproval.status === 'approved'
        ? 'approved'
        : hrApproval.status === 'approved'
          ? 'pending_security'
          : deptApproval.status === 'approved'
            ? 'pending_hr'
            : 'pending_dept';
  const rejectedStage: HrPermitStage | undefined =
    o.rejectedStage === 'dept' ||
    o.rejectedStage === 'hr' ||
    o.rejectedStage === 'security'
      ? o.rejectedStage
      : undefined;
  return {
    id,
    permitNumber: sanitizeText(o.permitNumber, 40) || `EOP-${id.slice(0, 6).toUpperCase()}`,
    date: sanitizeText(o.date, 20) || getHrWitaParts().date,
    employeeName,
    position: sanitizeText(o.position, 120) || '-',
    department: sanitizeText(o.department, 120) || '-',
    timeOut: sanitizeText(o.timeOut, 20) || '-',
    reason: sanitizeText(o.reason, 500) || '-',
    durationAllowed: sanitizeText(o.durationAllowed, 120) || '-',
    requesterWhatsapp: sanitizePhone(o.requesterWhatsapp),
    status,
    deptApproval,
    hrApproval,
    securityApproval,
    ...(rejectedStage ? { rejectedStage } : {}),
    ...(typeof o.rejectedByName === 'string' && o.rejectedByName.trim()
      ? { rejectedByName: o.rejectedByName.trim().slice(0, 120) }
      : {}),
    ...(typeof o.rejectedAt === 'string' && o.rejectedAt.trim()
      ? { rejectedAt: o.rejectedAt.trim().slice(0, 40) }
      : {}),
    ...(typeof o.rejectNote === 'string' && o.rejectNote.trim()
      ? { rejectNote: o.rejectNote.trim().slice(0, 300) }
      : {}),
    createdByKey: sanitizeText(o.createdByKey, 160) || 'staff',
    createdByName: sanitizeText(o.createdByName, 140) || employeeName,
    createdByDepartment: sanitizeText(o.createdByDepartment, 120) || '-',
    createdAt: sanitizeText(o.createdAt, 40) || new Date().toISOString(),
    updatedAt: sanitizeText(o.updatedAt, 40) || new Date().toISOString(),
  };
}

function normalizeHistory(raw: unknown): HrPermitHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = sanitizeText(o.id, 100);
  const summary = sanitizeText(o.summary, 400);
  if (!id || !summary) return null;
  const validActions = ['created', 'approved', 'rejected', 'deleted', 'synced'] as const;
  const action = validActions.includes(o.action as (typeof validActions)[number])
    ? (o.action as HrPermitHistoryEntry['action'])
    : 'created';
  return {
    id,
    timestamp: sanitizeText(o.timestamp, 40) || new Date().toISOString(),
    action,
    summary,
    actorName: sanitizeText(o.actorName, 140) || '-',
    actorDepartment: sanitizeText(o.actorDepartment, 120) || '-',
    ...(typeof o.relatedId === 'string' && o.relatedId.trim()
      ? { relatedId: o.relatedId.trim().slice(0, 100) }
      : {}),
  };
}

function normalizeState(raw: unknown): HrPermitDatabaseState {
  if (!raw || typeof raw !== 'object') return makeEmptyState();
  const obj = raw as Record<string, unknown>;
  const permits = Array.isArray(obj.permits)
    ? obj.permits
        .map(normalizePermit)
        .filter((x): x is HrPermitRecord => x !== null)
        .slice(0, MAX_PERMITS)
    : [];
  const history = Array.isArray(obj.history)
    ? obj.history
        .map(normalizeHistory)
        .filter((x): x is HrPermitHistoryEntry => x !== null)
        .slice(0, MAX_HISTORY)
    : [];
  const sanitizedSync = sanitizeStoredSheetsSync(
    obj.sheetsSync as Partial<SheetsSyncStoredConfig> | undefined
  );
  const sheetsSync: SheetsSyncStoredConfig = sanitizedSync.scriptUrl
    ? sanitizedSync
    : {
        ...sanitizedSync,
        enabled:
          (obj.sheetsSync as Partial<SheetsSyncStoredConfig> | undefined)?.enabled !== undefined
            ? Boolean((obj.sheetsSync as Partial<SheetsSyncStoredConfig>).enabled)
            : true,
        scriptUrl: DEFAULT_HR_PERMIT_SCRIPT_URL,
      };
  return {
    permits,
    history,
    deptApproverRules:
      obj.deptApproverRules !== undefined
        ? normalizeDeptRules(obj.deptApproverRules)
        : DEFAULT_HR_DEPT_RULES.map((r) => ({ ...r })),
    sheetsSync,
  };
}

export class HrStore {
  private state: HrPermitDatabaseState;
  private skipDisk: boolean;
  private onChange?: (state: HrPermitDatabaseState) => void;
  private syncInFlight = false;

  constructor(options: HrStoreOptions = {}) {
    this.skipDisk = Boolean(options.skipDisk) || IS_CLOUDFLARE_RUNTIME;
    this.onChange = options.onChange;
    if (options.initialState !== undefined) {
      this.state = normalizeState(options.initialState);
    } else if (!this.skipDisk) {
      this.state = this.loadFromDisk();
    } else {
      this.state = makeEmptyState();
    }
  }

  private loadFromDisk(): HrPermitDatabaseState {
    try {
      if (!fs.existsSync(DATA_FILE)) return makeEmptyState();
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      return normalizeState(JSON.parse(raw));
    } catch {
      return makeEmptyState();
    }
  }

  private persist(): void {
    if (this.onChange) {
      this.onChange(this.state);
    }
    if (this.skipDisk) return;
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, DATA_FILE);
    } catch (err) {
      console.error('[HrStore] Gagal menyimpan data HR Permit:', err);
    }
  }

  private addHistory(
    action: HrPermitHistoryEntry['action'],
    summary: string,
    actor: HrPermitActorInfo,
    relatedId?: string
  ): void {
    this.state.history.unshift({
      id: `hrh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: new Date().toISOString(),
      action,
      summary: summary.slice(0, 400),
      actorName: actor.displayName.slice(0, 140),
      actorDepartment: actor.department.slice(0, 120),
      ...(relatedId ? { relatedId } : {}),
    });
    if (this.state.history.length > MAX_HISTORY) {
      this.state.history.length = MAX_HISTORY;
    }
  }

  private computeStats(): HrPermitStats {
    let pendingDeptCount = 0;
    let pendingHrCount = 0;
    let pendingSecurityCount = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    for (const p of this.state.permits) {
      if (p.status === 'pending_dept') pendingDeptCount++;
      else if (p.status === 'pending_hr') pendingHrCount++;
      else if (p.status === 'pending_security') pendingSecurityCount++;
      else if (p.status === 'approved') approvedCount++;
      else if (p.status === 'rejected') rejectedCount++;
    }
    return {
      totalPermits: this.state.permits.length,
      pendingDeptCount,
      pendingHrCount,
      pendingSecurityCount,
      approvedCount,
      rejectedCount,
      totalHistory: this.state.history.length,
    };
  }

  private generatePermitNumber(dateStr: string): string {
    const compact = dateStr.replace(/-/g, '').slice(0, 8) || getHrWitaParts().date.replace(/-/g, '');
    const prefix = `EOP-${compact}-`;
    let maxSeq = 0;
    for (const p of this.state.permits) {
      if (p.permitNumber.startsWith(prefix)) {
        const n = Number(p.permitNumber.slice(prefix.length));
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  }

  getRawState(): HrPermitDatabaseState {
    return this.state;
  }

  getDeptApproverRules(): HrDeptApproverRule[] {
    return Array.isArray(this.state.deptApproverRules)
      ? this.state.deptApproverRules.map((r) => ({ ...r }))
      : DEFAULT_HR_DEPT_RULES.map((r) => ({ ...r }));
  }

  updateDeptApproverRules(
    rules: HrDeptApproverRule[],
    actor: HrPermitActorInfo
  ): HrDeptApproverRule[] {
    const clean = normalizeDeptRules(rules).slice(0, 50);
    this.state.deptApproverRules = clean;
    this.addHistory(
      'synced',
      `Memperbarui aturan leader lintas departemen (${clean.length} aturan)`,
      actor
    );
    this.persist();
    return clean;
  }

  leaderDeptMatches(leaderDept: string | undefined, employeeDept: string | undefined): boolean {
    return hrLeaderDeptMatches(leaderDept, employeeDept, this.getDeptApproverRules());
  }

  getSnapshot(includeSheetsConfig = false): HrPermitSnapshot {
    const sorted = [...this.state.permits].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    return {
      permits: sorted,
      history: [...this.state.history].slice(0, 200),
      deptApproverRules: this.getDeptApproverRules(),
      stats: this.computeStats(),
      ...(includeSheetsConfig ? { sheetsSync: toPublicSheetsSync(this.state.sheetsSync) } : {}),
    };
  }

  getPermitById(id: string): HrPermitRecord | undefined {
    return this.state.permits.find((p) => p.id === id);
  }

  createPermit(
    input: {
      date?: string;
      employeeName: string;
      position: string;
      department: string;
      timeOut: string;
      reason: string;
      durationAllowed: string;
      requesterWhatsapp?: string;
    },
    actor: HrPermitActorInfo
  ): HrPermitRecord {
    const wita = getHrWitaParts();
    const employeeName = sanitizeText(input.employeeName, 140);
    const position = sanitizeText(input.position, 120);
    const department = sanitizeText(input.department, 120);
    const timeOut = sanitizeText(input.timeOut, 20);
    const reason = sanitizeText(input.reason, 500);
    const durationAllowed = sanitizeText(input.durationAllowed, 120);
    const requesterWhatsapp = sanitizePhone(input.requesterWhatsapp);
    const rawDate = sanitizeText(input.date, 20);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : wita.date;

    if (!employeeName) throw new Error('Nama karyawan (Name) wajib diisi.');
    if (!position) throw new Error('Jabatan (Position) wajib diisi.');
    if (!department) throw new Error('Departemen (Department) wajib diisi.');
    if (!timeOut) throw new Error('Jam keluar (Time Out) wajib diisi.');
    if (!reason) throw new Error('Alasan izin (Reason) wajib diisi.');
    if (!durationAllowed) throw new Error('Durasi izin (Duration Allowed) wajib diisi.');

    const now = new Date().toISOString();
    const record: HrPermitRecord = {
      id: `eop_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      permitNumber: this.generatePermitNumber(date),
      date,
      employeeName,
      position,
      department,
      timeOut,
      reason,
      durationAllowed,
      requesterWhatsapp,
      status: 'pending_dept',
      deptApproval: { status: 'pending' },
      hrApproval: { status: 'pending' },
      securityApproval: { status: 'pending' },
      createdByKey: actor.userKey,
      createdByName: actor.displayName,
      createdByDepartment: actor.department,
      createdAt: now,
      updatedAt: now,
    };

    this.state.permits.unshift(record);
    if (this.state.permits.length > MAX_PERMITS) {
      this.state.permits.length = MAX_PERMITS;
    }
    this.addHistory(
      'created',
      `Mengajukan EOP ${record.permitNumber} untuk ${record.employeeName} (${record.department}) — ${record.durationAllowed}`,
      actor,
      record.id
    );
    this.persist();
    return record;
  }

  /**
   * Strict sequential stage decision:
   * - dept     requires status === 'pending_dept'
   * - hr       requires status === 'pending_hr'
   * - security requires status === 'pending_security'
   */
  decideStage(
    permitId: string,
    stage: HrPermitStage,
    decision: 'approve' | 'reject',
    actor: HrPermitActorInfo,
    note?: string
  ): {
    permit: HrPermitRecord;
    nextStage: HrPermitStage | null;
    finalOutcome: 'approved' | 'rejected' | null;
  } {
    const permit = this.state.permits.find((p) => p.id === permitId);
    if (!permit) {
      throw new Error('Data Permit (EOP) tidak ditemukan.');
    }
    if (permit.status === 'approved') {
      throw new Error(`Permit ${permit.permitNumber} sudah disetujui lengkap sebelumnya.`);
    }
    if (permit.status === 'rejected') {
      throw new Error(
        `Permit ${permit.permitNumber} sudah ditolak sebelumnya pada tahap ${permit.rejectedStage ? hrStageLabel(permit.rejectedStage) : '-'}.`
      );
    }

    const expectedStatus: HrPermitStatus =
      stage === 'dept'
        ? 'pending_dept'
        : stage === 'hr'
          ? 'pending_hr'
          : 'pending_security';

    if (permit.status !== expectedStatus) {
      throw new Error(
        `Urutan approval tidak sesuai. Status saat ini: ${hrStatusLabel(permit.status)}.`
      );
    }

    const now = new Date().toISOString();
    const wita = getHrWitaParts();
    const cleanNote = sanitizeText(note, 300);
    const stageEntry: HrPermitStageRecord = {
      status: decision === 'approve' ? 'approved' : 'rejected',
      decidedByName: actor.displayName.slice(0, 120),
      decidedByKey: actor.userKey.slice(0, 160),
      decidedAt: now,
      decidedTimeWita: `${wita.date} ${wita.time} WITA`,
      ...(cleanNote ? { note: cleanNote } : {}),
    };

    if (stage === 'dept') permit.deptApproval = stageEntry;
    else if (stage === 'hr') permit.hrApproval = stageEntry;
    else permit.securityApproval = stageEntry;

    let nextStage: HrPermitStage | null = null;
    let finalOutcome: 'approved' | 'rejected' | null = null;

    if (decision === 'reject') {
      permit.status = 'rejected';
      permit.rejectedStage = stage;
      permit.rejectedByName = actor.displayName.slice(0, 120);
      permit.rejectedAt = now;
      if (cleanNote) permit.rejectNote = cleanNote;
      finalOutcome = 'rejected';
      this.addHistory(
        'rejected',
        `${hrStageLabel(stage)} menolak ${permit.permitNumber} (${permit.employeeName})${cleanNote ? `: ${cleanNote}` : ''}`,
        actor,
        permit.id
      );
    } else if (stage === 'dept') {
      permit.status = 'pending_hr';
      nextStage = 'hr';
      this.addHistory(
        'approved',
        `${hrStageLabel('dept')} menyetujui ${permit.permitNumber} (${permit.employeeName}) — lanjut ke HR`,
        actor,
        permit.id
      );
    } else if (stage === 'hr') {
      permit.status = 'pending_security';
      nextStage = 'security';
      this.addHistory(
        'approved',
        `${hrStageLabel('hr')} menyetujui ${permit.permitNumber} (${permit.employeeName}) — lanjut ke Security`,
        actor,
        permit.id
      );
    } else {
      permit.status = 'approved';
      finalOutcome = 'approved';
      this.addHistory(
        'approved',
        `${hrStageLabel('security')} mengonfirmasi ${permit.permitNumber} (${permit.employeeName}) — disetujui lengkap`,
        actor,
        permit.id
      );
    }

    permit.updatedAt = now;
    this.persist();
    return { permit, nextStage, finalOutcome };
  }

  deletePermit(permitId: string, actor: HrPermitActorInfo): HrPermitRecord {
    const idx = this.state.permits.findIndex((p) => p.id === permitId);
    if (idx < 0) throw new Error('Data Permit (EOP) tidak ditemukan.');
    const [removed] = this.state.permits.splice(idx, 1);
    this.addHistory(
      'deleted',
      `Menghapus permit ${removed.permitNumber} (${removed.employeeName})`,
      actor,
      removed.id
    );
    this.persist();
    return removed;
  }

  getSheetsSyncConfig(): SheetsSyncStoredConfig {
    return this.state.sheetsSync;
  }

  getPublicSheetsSyncConfig(): SheetsSyncPublicConfig {
    return toPublicSheetsSync(this.state.sheetsSync);
  }

  updateSheetsSyncConfig(input: {
    enabled?: boolean;
    scriptUrl?: string;
    webAppUrl?: string;
    scriptSecret?: string;
    secretKey?: string;
    clearSecret?: boolean;
  }): SheetsSyncPublicConfig {
    const current = this.state.sheetsSync;
    const rawUrl =
      typeof input.scriptUrl === 'string'
        ? input.scriptUrl
        : typeof input.webAppUrl === 'string'
          ? input.webAppUrl
          : current.scriptUrl;
    const nextUrl = rawUrl.trim();
    if (nextUrl) {
      validateGoogleAppsScriptUrl(nextUrl);
    }
    const rawSecret =
      typeof input.scriptSecret === 'string'
        ? input.scriptSecret
        : typeof input.secretKey === 'string'
          ? input.secretKey
          : undefined;
    const nextSecret = input.clearSecret
      ? ''
      : rawSecret !== undefined && rawSecret.trim()
        ? rawSecret.trim()
        : current.scriptSecret;

    this.state.sheetsSync = sanitizeStoredSheetsSync({
      ...current,
      enabled: typeof input.enabled === 'boolean' ? input.enabled : current.enabled,
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    });
    this.persist();
    return toPublicSheetsSync(this.state.sheetsSync);
  }

  async testGoogleSheetsConnection(): Promise<{
    ok: boolean;
    spreadsheetName?: string;
    error?: string;
  }> {
    const cfg = this.state.sheetsSync;
    if (!cfg.scriptUrl) {
      return { ok: false, error: 'URL Web App Google Apps Script HR Permit belum diisi.' };
    }
    try {
      validateGoogleAppsScriptUrl(cfg.scriptUrl);
      const res = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'ping',
        payload: {},
      });
      if (!res.ok) return { ok: false, error: res.error || 'Ping gagal.' };
      return {
        ok: true,
        spreadsheetName:
          typeof res.spreadsheetName === 'string' ? res.spreadsheetName : 'HR Permit Sheet',
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi Google Sheets HR Permit.',
      };
    }
  }

  async syncToGoogleSheetsNow(): Promise<{
    ok: boolean;
    spreadsheetName?: string;
    syncedCounts?: Record<string, number>;
    error?: string;
  }> {
    const cfg = this.state.sheetsSync;
    if (!cfg.scriptUrl) {
      return { ok: false, error: 'URL Web App Google Apps Script HR Permit belum diisi.' };
    }
    if (this.syncInFlight) {
      return { ok: false, error: 'Sinkronisasi HR Permit sedang berlangsung.' };
    }
    this.syncInFlight = true;
    try {
      const stats = this.computeStats();
      const res = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: {
          permits: this.state.permits,
          history: this.state.history,
          meta: {
            id: 'hr-permit-meta',
            updatedAt: new Date().toISOString(),
            ...stats,
          },
        },
      });
      if (!res.ok) {
        this.state.sheetsSync.lastSyncStatus = 'error';
        this.state.sheetsSync.lastSyncMessage = (res.error || 'Sinkronisasi gagal.').slice(0, 300);
        this.persist();
        return { ok: false, error: this.state.sheetsSync.lastSyncMessage };
      }
      this.state.sheetsSync.lastSyncAt = new Date().toISOString();
      this.state.sheetsSync.lastSyncStatus = 'ok';
      this.state.sheetsSync.lastSyncMessage = `Tersinkron ${this.state.permits.length} permit`;
      if (typeof res.spreadsheetName === 'string' && res.spreadsheetName.trim()) {
        this.state.sheetsSync.lastSyncedSpreadsheetName = res.spreadsheetName.trim().slice(0, 160);
      }
      this.persist();
      return {
        ok: true,
        spreadsheetName:
          typeof res.spreadsheetName === 'string' ? res.spreadsheetName : undefined,
        syncedCounts: (res.syncedCounts as Record<string, number> | undefined) || undefined,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi ke Google Sheets.';
      this.state.sheetsSync.lastSyncStatus = 'error';
      this.state.sheetsSync.lastSyncMessage = msg.slice(0, 300);
      this.persist();
      return { ok: false, error: msg };
    } finally {
      this.syncInFlight = false;
    }
  }

  async autoSyncToGoogleSheetsIfEnabled(): Promise<void> {
    if (!this.state.sheetsSync.enabled || !this.state.sheetsSync.scriptUrl) return;
    await this.syncToGoogleSheetsNow().catch(() => {});
  }

  async pullFromGoogleSheets(): Promise<{
    ok: boolean;
    importedPermits: number;
    importedHistory: number;
    error?: string;
  }> {
    const cfg = this.state.sheetsSync;
    if (!cfg.scriptUrl) {
      return {
        ok: false,
        importedPermits: 0,
        importedHistory: 0,
        error: 'URL Web App Google Apps Script HR Permit belum diisi.',
      };
    }
    try {
      const res = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'fetch_all',
        payload: {},
      });
      if (!res.ok) {
        return {
          ok: false,
          importedPermits: 0,
          importedHistory: 0,
          error: res.error || 'Gagal menarik data dari Google Sheets HR Permit.',
        };
      }
      const payload = (res.payload || {}) as Record<string, unknown>;
      const permits = Array.isArray(payload.permits)
        ? payload.permits
            .map(normalizePermit)
            .filter((x): x is HrPermitRecord => x !== null)
            .slice(0, MAX_PERMITS)
        : [];
      const history = Array.isArray(payload.history)
        ? payload.history
            .map(normalizeHistory)
            .filter((x): x is HrPermitHistoryEntry => x !== null)
            .slice(0, MAX_HISTORY)
        : [];
      this.state.permits = permits;
      this.state.history = history;
      this.state.sheetsSync.lastSyncAt = new Date().toISOString();
      this.state.sheetsSync.lastSyncStatus = 'ok';
      this.state.sheetsSync.lastSyncMessage = `Ditarik ${permits.length} permit dari Spreadsheet`;
      if (typeof res.spreadsheetName === 'string' && res.spreadsheetName.trim()) {
        this.state.sheetsSync.lastSyncedSpreadsheetName = res.spreadsheetName.trim().slice(0, 160);
      }
      this.persist();
      return {
        ok: true,
        importedPermits: permits.length,
        importedHistory: history.length,
      };
    } catch (err) {
      return {
        ok: false,
        importedPermits: 0,
        importedHistory: 0,
        error: err instanceof Error ? err.message : 'Gagal menarik data dari Google Sheets HR Permit.',
      };
    }
  }
}

export const hrStore = new HrStore();
