import { authFetch } from './authClient';
import type { SheetsSyncConfig } from './foClient';

export const DEFAULT_HR_PERMIT_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1aRfEHSxqVNqEhIS_RJJJet-vK3fcyx1bx1xQIokmJL4/edit?usp=sharing';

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
  date: string;
  employeeName: string;
  position: string;
  department: string;
  timeOut: string;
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

export interface HrPermitStats {
  totalPermits: number;
  pendingDeptCount: number;
  pendingHrCount: number;
  pendingSecurityCount: number;
  approvedCount: number;
  rejectedCount: number;
  totalHistory: number;
}

export interface HrDeptApproverRule {
  employeeDepartment: string;
  leaderDepartment: string;
}

export interface HrPermitSnapshot {
  ok?: boolean;
  permits: HrPermitRecord[];
  history: HrPermitHistoryEntry[];
  deptApproverRules?: HrDeptApproverRule[];
  stats: HrPermitStats;
  sheetsSync?: SheetsSyncConfig;
}

async function parseJsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || fallback);
  }
  return data;
}

export async function fetchHrPermits(): Promise<HrPermitSnapshot> {
  const res = await authFetch('/api/hr/permits');
  return parseJsonOrThrow<HrPermitSnapshot>(res, 'Gagal memuat data HR Permit (EOP).');
}

export async function createHrPermit(payload: {
  date: string;
  employeeName: string;
  position: string;
  department: string;
  timeOut: string;
  reason: string;
  durationAllowed: string;
  requesterWhatsapp: string;
}): Promise<{ ok: boolean; permit: HrPermitRecord; snapshot: HrPermitSnapshot }> {
  const res = await authFetch('/api/hr/permits', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal mengajukan Permit (EOP).');
}

export async function decideHrPermitStage(
  id: string,
  payload: { stage: HrPermitStage; decision: 'approve' | 'reject'; note?: string }
): Promise<{
  ok: boolean;
  permit: HrPermitRecord;
  nextStage: HrPermitStage | null;
  finalOutcome: 'approved' | 'rejected' | null;
  snapshot: HrPermitSnapshot;
}> {
  const res = await authFetch(`/api/hr/permits/${encodeURIComponent(id)}/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal memproses keputusan approval Permit.');
}

export async function deleteHrPermit(
  id: string
): Promise<{ ok: boolean; deletedId: string; snapshot: HrPermitSnapshot }> {
  const res = await authFetch(`/api/hr/permits/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return parseJsonOrThrow(res, 'Gagal menghapus Permit (EOP).');
}

export async function saveHrPermitSheetsConfig(payload: {
  enabled?: boolean;
  scriptUrl?: string;
  scriptSecret?: string;
  clearSecret?: boolean;
}): Promise<{ ok: boolean; sheetsSync: SheetsSyncConfig }> {
  const res = await authFetch('/api/hr/permits/sheets/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal menyimpan konfigurasi Spreadsheet HR Permit.');
}

export async function testHrPermitSheetsConnection(): Promise<{
  ok: boolean;
  spreadsheetName?: string;
  error?: string;
}> {
  const res = await authFetch('/api/hr/permits/sheets/test', { method: 'POST' });
  return parseJsonOrThrow(res, 'Gagal menguji koneksi Spreadsheet HR Permit.');
}

export async function syncHrPermitSheetsNow(): Promise<{
  ok: boolean;
  spreadsheetName?: string;
  syncedCounts?: Record<string, number>;
  sheetsSync?: SheetsSyncConfig;
  error?: string;
}> {
  const res = await authFetch('/api/hr/permits/sheets/sync', { method: 'POST' });
  return parseJsonOrThrow(res, 'Gagal sinkronisasi data HR Permit ke Spreadsheet.');
}

export async function saveHrDeptApproverRules(
  rules: HrDeptApproverRule[]
): Promise<{ ok: boolean; deptApproverRules: HrDeptApproverRule[] }> {
  const res = await authFetch('/api/hr/permits/dept-rules', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules }),
  });
  return parseJsonOrThrow(res, 'Gagal menyimpan aturan leader lintas departemen.');
}

export async function pullHrPermitFromSheets(): Promise<{
  ok: boolean;
  importedPermits: number;
  importedHistory: number;
  state: HrPermitSnapshot;
  error?: string;
}> {
  const res = await authFetch('/api/hr/permits/sheets/pull', { method: 'POST' });
  return parseJsonOrThrow(res, 'Gagal menarik data HR Permit dari Spreadsheet.');
}
