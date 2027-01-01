import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { AuthUserSession } from '../../services/authClient';
import { StandardDateRangeBar } from '../common/StandardDateRangeBar';
import { useAppLocale } from '../../i18n/LocaleContext';
import { validateWitaDateRange } from '../../utils/witaDateRange';
import {
  downloadHrPermitExcel,
  downloadHrPermitPdf,
} from '../../utils/hrPermitExport';
import {
  createHrPermit,
  decideHrPermitStage,
  deleteHrPermit,
  fetchHrPermits,
  saveHrDeptApproverRules,
  type HrDeptApproverRule,
  type HrPermitRecord,
  type HrPermitStage,
  type HrPermitStatus,
} from '../../services/hrClient';

export type HrSubTab = 'permit' | 'report';

interface HrWorkspaceProps {
  user: AuthUserSession | null;
  requestedSubTab?: { tab: HrSubTab; nonce: number } | null;
}

const DEFAULT_DEPARTMENTS = [
  'Front Office',
  'Housekeeping',
  'F&B Service',
  'F&B Product / Kitchen',
  'Engineering',
  'Accounting / Finance',
  'HRD',
  'Sales & Marketing',
  'IT',
  'Security',
];

function getTodayWitaDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return `${map.year || '2026'}-${map.month || '01'}-${map.day || '01'}`;
}

function getCurrentWitaTime(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hh = map.hour === '24' ? '00' : map.hour || '09';
  return `${hh}:${map.minute || '00'}`;
}

function normalizeDeptKey(raw?: string): string {
  const clean = (raw || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return '';
  if (['fb', 'fnb', 'foodbeverage', 'kitchen', 'fnbservice', 'fbproduct'].includes(clean)) return 'fb';
  if (['fo', 'frontoffice', 'reception'].includes(clean)) return 'fo';
  if (['hk', 'housekeeping'].includes(clean)) return 'hk';
  if (['hr', 'hrd', 'humanresource', 'humanresources'].includes(clean)) return 'hr';
  if (['eng', 'engineering', 'maintenance'].includes(clean)) return 'eng';
  if (['acc', 'accounting', 'finance'].includes(clean)) return 'acc';
  if (['it', 'informationtechnology'].includes(clean)) return 'it';
  if (['sm', 'sales', 'salesmarketing', 'marketing'].includes(clean)) return 'sales';
  if (['sec', 'security'].includes(clean)) return 'sec';
  return clean;
}

const DEFAULT_DEPT_RULES: HrDeptApproverRule[] = [
  { employeeDepartment: 'IT', leaderDepartment: 'Accounting / Finance' },
  { employeeDepartment: 'Security', leaderDepartment: 'HRD' },
];

function deptMatches(
  userDept?: string,
  permitDept?: string,
  rules: HrDeptApproverRule[] = DEFAULT_DEPT_RULES
): boolean {
  const u = normalizeDeptKey(userDept);
  const p = normalizeDeptKey(permitDept);
  if (!u || !p) return false;
  if (u === p || u.includes(p) || p.includes(u)) return true;
  for (const rule of rules) {
    const rEmp = normalizeDeptKey(rule.employeeDepartment);
    const rLead = normalizeDeptKey(rule.leaderDepartment);
    if (!rEmp || !rLead) continue;
    const empMatches = p === rEmp || p.includes(rEmp) || rEmp.includes(p);
    const leadMatches = u === rLead || u.includes(rLead) || rLead.includes(u);
    if (empMatches && leadMatches) return true;
  }
  return false;
}

function statusBadge(status: HrPermitStatus): { label: string; className: string } {
  switch (status) {
    case 'pending_dept':
      return {
        label: 'Menunggu Dept Head',
        className: 'bg-amber-500/15 text-amber-200 border-amber-400/40',
      };
    case 'pending_hr':
      return {
        label: 'Menunggu HR',
        className: 'bg-sky-500/15 text-sky-200 border-sky-400/40',
      };
    case 'pending_security':
      return {
        label: 'Menunggu Security',
        className: 'bg-indigo-500/15 text-indigo-200 border-indigo-400/40',
      };
    case 'approved':
      return {
        label: 'Disetujui Lengkap',
        className: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40',
      };
    case 'rejected':
      return {
        label: 'Ditolak',
        className: 'bg-rose-500/15 text-rose-200 border-rose-400/40',
      };
  }
}

function activeStageOf(status: HrPermitStatus): HrPermitStage | null {
  if (status === 'pending_dept') return 'dept';
  if (status === 'pending_hr') return 'hr';
  if (status === 'pending_security') return 'security';
  return null;
}

function stageTitle(stage: HrPermitStage): string {
  if (stage === 'dept') return 'Department Head';
  if (stage === 'hr') return 'HR Department';
  return 'Security';
}

function formatReadableDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export const HrWorkspace: React.FC<HrWorkspaceProps> = ({
  user,
  requestedSubTab,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<HrSubTab>(
    requestedSubTab?.tab || 'permit'
  );
  const [permits, setPermits] = useState<HrPermitRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create form state matching photo fields
  const [date, setDate] = useState(getTodayWitaDate);
  const [employeeName, setEmployeeName] = useState(user?.name || '');
  const [position, setPosition] = useState('');
  const [department, setDepartment] = useState(user?.department || DEFAULT_DEPARTMENTS[0]);
  const [timeOut, setTimeOut] = useState(getCurrentWitaTime);
  const [reason, setReason] = useState('');
  const [durationAllowed, setDurationAllowed] = useState('');
  const [requesterWhatsapp, setRequesterWhatsapp] = useState(user?.whatsappNumber || '');
  const [submitting, setSubmitting] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(true);

  // In-app approval / reject / delete states
  const [busyPermitId, setBusyPermitId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Cross-department leader rules
  const [deptRules, setDeptRules] = useState<HrDeptApproverRule[]>(DEFAULT_DEPT_RULES);
  const [showDeptRules, setShowDeptRules] = useState(false);
  const [newEmpDept, setNewEmpDept] = useState('IT');
  const [newLeadDept, setNewLeadDept] = useState('Accounting / Finance');
  const [savingRules, setSavingRules] = useState(false);

  // Report & printable EOP state
  const [selectedPermitId, setSelectedPermitId] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterDept, setFilterDept] = useState<string>('all');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');

  useEffect(() => {
    if (requestedSubTab?.tab) {
      setActiveSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);

  useEffect(() => {
    if (user?.name && !employeeName) setEmployeeName(user.name);
    if (user?.department && !department) setDepartment(user.department);
    if (user?.whatsappNumber && !requesterWhatsapp) setRequesterWhatsapp(user.whatsappNumber);
  }, [user, employeeName, department, requesterWhatsapp]);

  const loadPermits = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const snap = await fetchHrPermits();
      setPermits(snap.permits || []);
      if (Array.isArray(snap.deptApproverRules)) {
        setDeptRules(snap.deptApproverRules);
      }
      setSelectedPermitId((prev) =>
        prev && snap.permits.some((p) => p.id === prev)
          ? prev
          : snap.permits[0]?.id || null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data Permit (EOP).');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadPermits(false);
  }, [loadPermits]);

  const userPerms = useMemo(() => new Set(user?.permissions || []), [user]);
  const actorKey = useMemo(
    () => (user?.username || user?.email || '').toLowerCase(),
    [user]
  );

  const canManageDeptRules = Boolean(
    user && (user.isOwner || userPerms.has('hr-approver') || userPerms.has('users'))
  );

  const canActOnStage = useCallback(
    (stage: HrPermitStage, permitDept: string): boolean => {
      if (!user) return false;
      if (user.isOwner) return true;
      if (stage === 'dept') {
        if (userPerms.has('hr-dept-head')) {
          return !user.department || deptMatches(user.department, permitDept, deptRules);
        }
        return Boolean(user.isDepartmentAdmin) && deptMatches(user.department, permitDept, deptRules);
      }
      if (stage === 'hr') return userPerms.has('hr-approver');
      return userPerms.has('hr-security');
    },
    [user, userPerms, deptRules]
  );

  const canDeletePermit = useCallback(
    (p: HrPermitRecord): boolean => {
      if (!user) return false;
      if (user.isOwner || userPerms.has('hr-approver')) return true;
      return p.createdByKey.toLowerCase() === actorKey && p.status === 'pending_dept';
    },
    [user, userPerms, actorKey]
  );

  const stats = useMemo(() => {
    let pendingDept = 0;
    let pendingHr = 0;
    let pendingSecurity = 0;
    let approved = 0;
    let rejected = 0;
    for (const p of permits) {
      if (p.status === 'pending_dept') pendingDept++;
      else if (p.status === 'pending_hr') pendingHr++;
      else if (p.status === 'pending_security') pendingSecurity++;
      else if (p.status === 'approved') approved++;
      else if (p.status === 'rejected') rejected++;
    }
    return {
      total: permits.length,
      pendingDept,
      pendingHr,
      pendingSecurity,
      approved,
      rejected,
    };
  }, [permits]);

  const departmentsAvailable = useMemo(() => {
    const set = new Set<string>(DEFAULT_DEPARTMENTS);
    if (user?.department) set.add(user.department);
    for (const p of permits) {
      if (p.department) set.add(p.department);
    }
    return Array.from(set);
  }, [permits, user?.department]);

  const { locale, t } = useAppLocale();
  const hrRangeCheck = useMemo(
    () => validateWitaDateRange(filterFrom, filterTo, locale),
    [filterFrom, filterTo, locale]
  );

  const filteredPermits = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return permits.filter((p) => {
      if (filterStatus !== 'all' && p.status !== filterStatus) return false;
      if (filterDept !== 'all' && p.department !== filterDept) return false;
      if (!hrRangeCheck.valid) return false;
      if (filterFrom && p.date < filterFrom) return false;
      if (filterTo && p.date > filterTo) return false;
      if (q) {
        const hay = `${p.permitNumber} ${p.employeeName} ${p.position} ${p.department} ${p.reason} ${p.durationAllowed}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [permits, filterQuery, filterStatus, filterDept, filterFrom, filterTo, hrRangeCheck.valid]);

  const selectedPermit = useMemo(
    () => permits.find((p) => p.id === selectedPermitId) || filteredPermits[0] || null,
    [permits, selectedPermitId, filteredPermits]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await createHrPermit({
        date,
        employeeName: employeeName.trim(),
        position: position.trim(),
        department: department.trim(),
        timeOut: timeOut.trim(),
        reason: reason.trim(),
        durationAllowed: durationAllowed.trim(),
        requesterWhatsapp: requesterWhatsapp.trim(),
      });
      setPermits(res.snapshot.permits);
      setSelectedPermitId(res.permit.id);
      setNotice(
        `Permit ${res.permit.permitNumber} berhasil diajukan. Permintaan approval tahap 1 (Department Head) otomatis dikirim via WhatsApp.`
      );
      setReason('');
      setDurationAllowed('');
      setTimeOut(getCurrentWitaTime());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengajukan Permit (EOP).');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecide = async (
    permit: HrPermitRecord,
    stage: HrPermitStage,
    decision: 'approve' | 'reject'
  ) => {
    setBusyPermitId(permit.id);
    setError(null);
    setNotice(null);
    try {
      const res = await decideHrPermitStage(permit.id, {
        stage,
        decision,
        note: decisionNote.trim() || undefined,
      });
      setPermits(res.snapshot.permits);
      setRejectingId(null);
      setDecisionNote('');
      if (decision === 'reject') {
        setNotice(
          `Permit ${permit.permitNumber} ditolak pada tahap ${stageTitle(stage)}. Pemberitahuan penolakan dikirim ke WhatsApp pemohon.`
        );
      } else if (res.nextStage) {
        setNotice(
          `Tahap ${stageTitle(stage)} disetujui. Permintaan approval otomatis diteruskan ke ${stageTitle(res.nextStage)} via WhatsApp.`
        );
      } else {
        setNotice(
          `Permit ${permit.permitNumber} disetujui lengkap! Konfirmasi persetujuan dikirim ke WhatsApp pemohon.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses keputusan.');
    } finally {
      setBusyPermitId(null);
    }
  };

  const handleDelete = async (permit: HrPermitRecord) => {
    setBusyPermitId(permit.id);
    setError(null);
    setNotice(null);
    try {
      const res = await deleteHrPermit(permit.id);
      setPermits(res.snapshot.permits);
      setConfirmDeleteId(null);
      if (selectedPermitId === permit.id) {
        setSelectedPermitId(res.snapshot.permits[0]?.id || null);
      }
      setNotice(`Permit ${permit.permitNumber} berhasil dihapus.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus Permit.');
    } finally {
      setBusyPermitId(null);
    }
  };

  const handleAddDeptRule = async () => {
    if (!newEmpDept || !newLeadDept || newEmpDept === newLeadDept) {
      setError('Pilih dua departemen yang berbeda untuk aturan lintas departemen.');
      return;
    }
    const nextRules = [
      ...deptRules.filter(
        (r) =>
          !(
            normalizeDeptKey(r.employeeDepartment) === normalizeDeptKey(newEmpDept) &&
            normalizeDeptKey(r.leaderDepartment) === normalizeDeptKey(newLeadDept)
          )
      ),
      { employeeDepartment: newEmpDept, leaderDepartment: newLeadDept },
    ];
    setSavingRules(true);
    setError(null);
    try {
      const res = await saveHrDeptApproverRules(nextRules);
      setDeptRules(res.deptApproverRules);
      setNotice(`Aturan lintas dept ditambahkan: ${newEmpDept} → ${newLeadDept}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan aturan lintas dept.');
    } finally {
      setSavingRules(false);
    }
  };

  const handleRemoveDeptRule = async (idx: number) => {
    const nextRules = deptRules.filter((_, i) => i !== idx);
    setSavingRules(true);
    setError(null);
    try {
      const res = await saveHrDeptApproverRules(nextRules);
      setDeptRules(res.deptApproverRules);
      setNotice('Aturan lintas departemen dihapus.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus aturan lintas dept.');
    } finally {
      setSavingRules(false);
    }
  };

  const openReportForPermit = (permitId: string) => {
    setSelectedPermitId(permitId);
    setActiveSubTab('report');
  };

  return (
    <div className="w-full max-w-full min-w-0 space-y-4 pb-8">
      {/* Header (hidden when printing EOP form) */}
      <div className="print:hidden rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5 text-[#E7C675]" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                HR · Employee Official Permit (EOP)
              </h1>
              <p className="text-xs text-slate-300">
                Pengajuan izin keluar jam kerja dengan approval WhatsApp berjenjang: Dept Head → HR → Security
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-1">
              <button
                type="button"
                onClick={() => setActiveSubTab('permit')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeSubTab === 'permit'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Permit
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('report')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeSubTab === 'report'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Laporan EOP
              </button>
            </div>

            <button
              type="button"
              onClick={() => void loadPermits(true)}
              disabled={refreshing}
              className="p-2 rounded-xl border border-[#1E3A63] bg-[#0B1B36] text-slate-200 hover:text-white hover:border-[#D4A853]/60 transition-colors disabled:opacity-50"
              title="Muat ulang data"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Summary counters */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2">
            <div className="text-[11px] text-slate-400">Total EOP</div>
            <div className="text-lg font-bold text-white tabular-nums">{stats.total}</div>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2">
            <div className="text-[11px] text-amber-200/80">1. Dept Head</div>
            <div className="text-lg font-bold text-amber-200 tabular-nums">{stats.pendingDept}</div>
          </div>
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 px-3 py-2">
            <div className="text-[11px] text-sky-200/80">2. HR Dept</div>
            <div className="text-lg font-bold text-sky-200 tabular-nums">{stats.pendingHr}</div>
          </div>
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 px-3 py-2">
            <div className="text-[11px] text-indigo-200/80">3. Security</div>
            <div className="text-lg font-bold text-indigo-200 tabular-nums">{stats.pendingSecurity}</div>
          </div>
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 col-span-2 sm:col-span-1">
            <div className="text-[11px] text-emerald-200/80">Disetujui / Ditolak</div>
            <div className="text-lg font-bold text-emerald-200 tabular-nums">
              {stats.approved}
              <span className="text-slate-500 mx-1 text-sm">/</span>
              <span className="text-rose-300">{stats.rejected}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Notices */}
      {error && (
        <div className="print:hidden rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="print:hidden rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
          <span>{notice}</span>
        </div>
      )}

      {/* ==================== PERMIT SUB-TAB ==================== */}
      {activeSubTab === 'permit' && (
        <div className="print:hidden space-y-4">
          {/* Create Form matching photo */}
          <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="w-full flex items-center justify-between px-4 sm:px-5 py-3.5 text-left hover:bg-[#132B52]/50 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <Plus className="w-4 h-4 text-[#E7C675]" />
                <span className="font-semibold text-sm text-white">
                  Ajukan Employee Official Permit (EOP) Baru
                </span>
              </div>
              <span className="text-xs text-slate-400">
                {showCreateForm ? 'Tutup Form' : 'Buka Form'}
              </span>
            </button>

            {showCreateForm && (
              <form
                onSubmit={(e) => void handleCreate(e)}
                className="border-t border-[#1E3A63] p-4 sm:p-5 space-y-4"
              >
                <div className="text-xs text-slate-300 bg-[#0B1B36] border border-[#1E3A63] rounded-xl px-3.5 py-2.5">
                  <span className="font-semibold text-[#E7C675]">To: Security Post</span> ·{' '}
                  <em>The employee mentioned below is authorized by the Management to go out the hotel during office hours.</em>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Date (Tanggal) *
                    </label>
                    <input
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-sm text-white focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Name (Nama Karyawan) *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Nama lengkap karyawan"
                      value={employeeName}
                      onChange={(e) => setEmployeeName(e.target.value)}
                      className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Position (Jabatan) *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: Technician / GSA / Cook"
                      value={position}
                      onChange={(e) => setPosition(e.target.value)}
                      className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Department *
                    </label>
                    <select
                      required
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-sm text-white focus:border-[#D4A853] focus:outline-none"
                    >
                      {departmentsAvailable.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Time Out (Jam Keluar WITA) *
                    </label>
                    <input
                      type="time"
                      required
                      value={timeOut}
                      onChange={(e) => setTimeOut(e.target.value)}
                      className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-sm text-white focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Duration Allowed (Durasi Izin) *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: 1 jam / 10:00 - 11:30"
                      value={durationAllowed}
                      onChange={(e) => setDurationAllowed(e.target.value)}
                      className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Reason (Alasan Keluar) *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: Ke bank / Belanja operasional / Keperluan pribadi mendesak"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      No. WhatsApp Pemohon *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="08xxxxxxxxxx (info hasil approval)"
                      value={requesterWhatsapp}
                      onChange={(e) => setRequesterWhatsapp(e.target.value)}
                      className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                  <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    Setelah submit, WA approval dikirim berjenjang: Dept Head → HR → Security → Konfirmasi ke Pemohon.
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] px-5 py-2.5 text-sm font-bold transition-colors disabled:opacity-60"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    Ajukan &amp; Kirim WA Approval
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Cross-Department Leader Rules (visible to Owner / HR Approver / Users admin) */}
          {canManageDeptRules && (
            <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDeptRules((v) => !v)}
                className="w-full flex items-center justify-between px-4 sm:px-5 py-3 text-left hover:bg-[#132B52]/50 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Settings className="w-4 h-4 text-[#E7C675]" />
                  <span className="text-xs sm:text-sm font-semibold text-white">
                    Aturan Leader Lintas Departemen ({deptRules.length})
                  </span>
                </div>
                <span className="text-xs text-slate-400">
                  {showDeptRules ? 'Tutup' : 'Atur'}
                </span>
              </button>

              {showDeptRules && (
                <div className="border-t border-[#1E3A63] p-4 space-y-3">
                  <p className="text-xs text-slate-300">
                    Departemen karyawan pada Form EOP tetap sesuai aslinya (mis. <strong>IT</strong>, <strong>Security</strong>), namun approval tahap 1 otomatis dikirim ke leader departemen induk yang dipetakan di bawah ini.
                  </p>

                  <div className="space-y-2">
                    {deptRules.map((rule, idx) => (
                      <div
                        key={`${rule.employeeDepartment}-${rule.leaderDepartment}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-slate-200">
                          <span className="font-semibold text-white">{rule.employeeDepartment}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#E7C675]" />
                          <span className="text-[#E7C675] font-semibold">
                            Leader {rule.leaderDepartment}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={savingRules}
                          onClick={() => void handleRemoveDeptRule(idx)}
                          className="p-1 text-slate-400 hover:text-rose-300 disabled:opacity-50"
                          title="Hapus aturan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    {deptRules.length === 0 && (
                      <div className="text-xs text-slate-400">
                        Belum ada aturan lintas departemen.
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <select
                      value={newEmpDept}
                      onChange={(e) => setNewEmpDept(e.target.value)}
                      className="flex-1 rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                    >
                      {departmentsAvailable.map((d) => (
                        <option key={`emp-${d}`} value={d}>
                          Dept Karyawan: {d}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newLeadDept}
                      onChange={(e) => setNewLeadDept(e.target.value)}
                      className="flex-1 rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                    >
                      {departmentsAvailable.map((d) => (
                        <option key={`lead-${d}`} value={d}>
                          Leader Approver: {d}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={savingRules}
                      onClick={() => void handleAddDeptRule()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] px-4 py-2 text-xs font-bold disabled:opacity-50 shrink-0"
                    >
                      {savingRules ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      Tambah
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Filter bar */}
          <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-3.5 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari nomor EOP, nama, jabatan, atau alasan..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-[#D4A853] focus:outline-none"
              />
            </div>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-xs text-white focus:border-[#D4A853] focus:outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="pending_dept">Menunggu Dept Head</option>
              <option value="pending_hr">Menunggu HR</option>
              <option value="pending_security">Menunggu Security</option>
              <option value="approved">Disetujui Lengkap</option>
              <option value="rejected">Ditolak</option>
            </select>
            <select
              value={filterDept}
              onChange={(e) => setFilterDept(e.target.value)}
              className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 text-xs text-white focus:border-[#D4A853] focus:outline-none"
            >
              <option value="all">Semua Departemen</option>
              {departmentsAvailable.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Permit List */}
          {loading ? (
            <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-10 text-center text-slate-300 text-sm flex flex-col items-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#E7C675]" />
              Memuat data HR Permit (EOP)...
            </div>
          ) : filteredPermits.length === 0 ? (
            <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-10 text-center text-slate-400 text-sm">
              Belum ada data Employee Official Permit (EOP) yang sesuai filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPermits.map((p) => {
                const badge = statusBadge(p.status);
                const activeStage = activeStageOf(p.status);
                const canApproveNow = activeStage ? canActOnStage(activeStage, p.department) : false;
                const isBusy = busyPermitId === p.id;
                const stages: Array<{
                  key: HrPermitStage;
                  label: string;
                  record: HrPermitRecord['deptApproval'];
                }> = [
                  { key: 'dept', label: '1. Dept Head', record: p.deptApproval },
                  { key: 'hr', label: '2. HR Dept', record: p.hrApproval },
                  { key: 'security', label: '3. Security', record: p.securityApproval },
                ];

                return (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono font-bold text-[#E7C675]">
                            {p.permitNumber}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-[11px] text-slate-400">{p.date}</span>
                        </div>
                        <h3 className="text-base font-bold text-white mt-1">
                          {p.employeeName}{' '}
                          <span className="text-xs font-normal text-slate-300">
                            · {p.position} / {p.department}
                          </span>
                        </h3>
                        <p className="text-xs text-slate-300 mt-1">
                          <span className="text-slate-400">Alasan:</span> {p.reason}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 mt-1.5">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-[#E7C675]" />
                            Time Out: <strong className="text-slate-200">{p.timeOut} WITA</strong>
                          </span>
                          <span>
                            Durasi: <strong className="text-slate-200">{p.durationAllowed}</strong>
                          </span>
                          {p.requesterWhatsapp && (
                            <span className="inline-flex items-center gap-1">
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                              WA: <strong className="text-slate-200">{p.requesterWhatsapp}</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openReportForPermit(p.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E3A63] bg-[#0B1B36] hover:border-[#D4A853]/60 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white transition-colors"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#E7C675]" />
                          Form EOP
                        </button>
                        {canDeletePermit(p) && (
                          confirmDeleteId === p.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDelete(p)}
                                className="rounded-lg bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1.5 text-xs font-bold disabled:opacity-50"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-[#1E3A63] px-2 py-1.5 text-xs text-slate-300"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="p-1.5 rounded-xl border border-[#1E3A63] bg-[#0B1B36] text-slate-400 hover:text-rose-300 hover:border-rose-500/40 transition-colors"
                              title="Hapus Permit"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* 3-Stage Sequential Approval Bar */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                      {stages.map((st) => {
                        const isApproved = st.record.status === 'approved';
                        const isRejected = st.record.status === 'rejected';
                        const isCurrent = activeStage === st.key;
                        const boxStyle = isApproved
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : isRejected
                            ? 'border-rose-500/40 bg-rose-500/10'
                            : isCurrent
                              ? 'border-[#D4A853]/50 bg-[#D4A853]/10'
                              : 'border-[#1E3A63] bg-[#0B1B36]';
                        return (
                          <div key={st.key} className={`rounded-xl border px-3 py-2 ${boxStyle}`}>
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold text-slate-200">{st.label}</span>
                              {isApproved ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              ) : isRejected ? (
                                <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                              ) : isCurrent ? (
                                <Clock className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-slate-300 mt-0.5 truncate">
                              {isApproved
                                ? st.record.decidedByName || 'Disetujui'
                                : isRejected
                                  ? st.record.decidedByName || 'Ditolak'
                                  : isCurrent
                                    ? 'Menunggu approval'
                                    : 'Menunggu tahap sebelumnya'}
                            </div>
                            {st.record.decidedTimeWita && (
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {st.record.decidedTimeWita}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {p.status === 'rejected' && p.rejectNote && (
                      <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                        Catatan penolakan: {p.rejectNote}
                      </div>
                    )}

                    {/* In-App Stage Approval Actions */}
                    {activeStage && canApproveNow && (
                      <div className="border-t border-[#1E3A63] pt-3 flex flex-col sm:flex-row sm:items-center gap-2">
                        {rejectingId === p.id ? (
                          <>
                            <input
                              type="text"
                              placeholder="Alasan penolakan (opsional, dikirim ke WA pemohon)"
                              value={decisionNote}
                              onChange={(e) => setDecisionNote(e.target.value)}
                              className="flex-1 rounded-xl border border-rose-500/40 bg-[#0B1B36] px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                            />
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDecide(p, activeStage, 'reject')}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white px-3.5 py-2 text-xs font-bold disabled:opacity-50"
                              >
                                {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                Konfirmasi Tolak
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingId(null);
                                  setDecisionNote('');
                                }}
                                className="rounded-xl border border-[#1E3A63] px-3 py-2 text-xs text-slate-300"
                              >
                                Batal
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="flex-1 text-xs text-slate-300">
                              Giliran Anda: <strong className="text-[#E7C675]">{stageTitle(activeStage)}</strong>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDecide(p, activeStage, 'approve')}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 text-xs font-bold disabled:opacity-50"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <FileCheck2 className="w-3.5 h-3.5" />
                                )}
                                Approve ({stageTitle(activeStage)})
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setRejectingId(p.id);
                                  setDecisionNote('');
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 px-3.5 py-2 text-xs font-bold disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Tolak
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== LAPORAN / PRINTABLE EOP SUB-TAB ==================== */}
      {activeSubTab === 'report' && (
        <div className="space-y-4">
          {/* Filters & Print button (hidden on print) */}
          <div className="print:hidden rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
            <div className="space-y-3 flex-1">
              <StandardDateRangeBar
                from={filterFrom}
                to={filterTo}
                onChangeFrom={setFilterFrom}
                onChangeTo={setFilterTo}
                dataDates={permits.map((p) => p.date)}
                compact
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  {t('Departemen', 'Department')}
                </label>
                <select
                  value={filterDept}
                  onChange={(e) => setFilterDept(e.target.value)}
                  className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-1.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                >
                  <option value="all">Semua Departemen</option>
                  {departmentsAvailable.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  Status
                </label>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-1.5 text-xs text-white focus:border-[#D4A853] focus:outline-none"
                >
                  <option value="all">Semua Status</option>
                  <option value="pending_dept">Menunggu Dept Head</option>
                  <option value="pending_hr">Menunggu HR</option>
                  <option value="pending_security">Menunggu Security</option>
                  <option value="approved">Disetujui Lengkap</option>
                  <option value="rejected">Ditolak</option>
                </select>
              </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!selectedPermit}
                onClick={() => {
                  const root = document.documentElement;
                  root.classList.add('printing-hr-eop-a5');
                  const styleId = 'hr-eop-a5-page-override';
                  document.getElementById(styleId)?.remove();
                  const styleEl = document.createElement('style');
                  styleEl.id = styleId;
                  styleEl.textContent =
                    '@media print { @page { size: A5 landscape; margin: 6mm; } }';
                  document.head.appendChild(styleEl);
                  const cleanup = () => {
                    root.classList.remove('printing-hr-eop-a5');
                    document.getElementById(styleId)?.remove();
                    window.removeEventListener('afterprint', cleanup);
                  };
                  window.addEventListener('afterprint', cleanup);
                  window.print();
                  window.setTimeout(cleanup, 1500);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {t('Cetak (A5)', 'Print (A5)')}
              </button>
              <button
                type="button"
                disabled={!selectedPermit}
                onClick={() => {
                  if (selectedPermit) void downloadHrPermitPdf(selectedPermit);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-500/15 hover:bg-rose-500/25 text-rose-100 px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                PDF
              </button>
              <button
                type="button"
                disabled={!selectedPermit && filteredPermits.length === 0}
                onClick={() => {
                  void downloadHrPermitExcel(
                    selectedPermit,
                    filteredPermits,
                    selectedPermit?.permitNumber || filterFrom
                  );
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Excel
              </button>
            </div>
          </div>

          {/* Printable EOP Form styled for A5 Landscape (210mm x 148mm) */}
          {selectedPermit ? (
            <div className="hr-eop-print-wrapper">
              <div className="hr-eop-print-sheet mx-auto w-full max-w-[210mm] bg-white text-slate-900 rounded-2xl border border-slate-300 shadow-lg p-5 sm:p-7 print:shadow-none">
                {/* Top Header */}
                <div className="flex items-center justify-between gap-3 border-b-2 border-[#2C4A8A] pb-2.5">
                  <div className="text-left shrink-0">
                    <div className="text-xl sm:text-2xl font-semibold tracking-wider text-[#2C4A8A] leading-none">
                      ASTON
                      <span className="text-xs sm:text-sm font-normal tracking-widest align-baseline ml-0.5">
                        INN
                      </span>
                    </div>
                    <div className="text-[9px] tracking-[0.28em] text-[#2C4A8A] font-medium mt-0.5">
                      MATARAM
                    </div>
                  </div>
                  <div className="text-right">
                    <h2 className="text-sm sm:text-base font-bold tracking-wide text-slate-900 leading-tight">
                      EMPLOYEE OFFICIAL PERMIT (EOP) FORM
                    </h2>
                    <div className="text-[10px] sm:text-[11px] text-slate-600 font-mono mt-0.5">
                      No: <span className="font-semibold text-slate-900">{selectedPermit.permitNumber}</span>
                    </div>
                  </div>
                </div>

                {/* Meta row */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-900">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-semibold text-slate-600">To:</span>
                    <span className="font-bold text-slate-900">Security Post</span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-semibold text-slate-600">Date:</span>
                    <span className="font-medium text-slate-900">
                      {formatReadableDate(selectedPermit.date)}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] sm:text-xs text-slate-700 mt-2 mb-2 leading-snug">
                  The employee mentioned below is authorized by the Management to go out the hotel during office hours.
                </p>

                {/* 5-row bordered table proportioned for A5 landscape */}
                <table className="w-full border-collapse border border-slate-700 text-[11px] sm:text-xs">
                  <tbody>
                    <tr>
                      <td className="border border-slate-700 px-2.5 py-1.5 w-[32%] font-medium bg-slate-50 text-slate-700">
                        Name
                      </td>
                      <td className="border border-slate-700 px-2.5 py-1.5 font-semibold text-slate-900">
                        {selectedPermit.employeeName}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-700 px-2.5 py-1.5 font-medium bg-slate-50 text-slate-700">
                        Position / Department
                      </td>
                      <td className="border border-slate-700 px-2.5 py-1.5 text-slate-900">
                        {selectedPermit.position} / {selectedPermit.department}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-700 px-2.5 py-1.5 font-medium bg-slate-50 text-slate-700">
                        Time Out
                      </td>
                      <td className="border border-slate-700 px-2.5 py-1.5 text-slate-900 tabular-nums">
                        {selectedPermit.timeOut} WITA
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-700 px-2.5 py-1.5 font-medium bg-slate-50 text-slate-700">
                        Reason
                      </td>
                      <td className="border border-slate-700 px-2.5 py-1.5 text-slate-900">
                        {selectedPermit.reason}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-700 px-2.5 py-1.5 font-medium bg-slate-50 text-slate-700">
                        Duration Allowed
                      </td>
                      <td className="border border-slate-700 px-2.5 py-1.5 font-medium text-slate-900">
                        {selectedPermit.durationAllowed}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* 4-column signature strip (always 4 columns in print) */}
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 border border-slate-700 divide-y sm:divide-y-0 sm:divide-x print:divide-y-0 print:divide-x divide-slate-700">
                  {/* Requested by -> Employee */}
                  <div className="p-2.5 flex flex-col justify-between min-h-[96px] print:min-h-[25mm]">
                    <div className="text-[11px] font-semibold text-slate-900">Requested by</div>
                    <div className="my-2 text-center">
                      <div className="text-[10px] font-semibold text-slate-800 break-words leading-tight">
                        {selectedPermit.employeeName}
                      </div>
                      <div className="text-[9px] text-slate-500 mt-0.5 tabular-nums">
                        {selectedPermit.date}
                      </div>
                    </div>
                    <div className="border-t border-slate-600 pt-1 text-[10px] font-semibold text-slate-900 text-center">
                      Employee
                    </div>
                  </div>

                  {/* Approved by -> Department Head */}
                  <div className="p-2.5 flex flex-col justify-between min-h-[96px] print:min-h-[25mm]">
                    <div className="text-[11px] font-semibold text-slate-900">Approved by</div>
                    <div className="my-2 text-center">
                      {selectedPermit.deptApproval.status === 'approved' ? (
                        <>
                          <div className="text-[9px] font-bold uppercase text-emerald-700">
                            ✓ APPROVED
                          </div>
                          <div className="text-[10px] font-semibold text-slate-800 break-words leading-tight">
                            {selectedPermit.deptApproval.decidedByName || '-'}
                          </div>
                          <div className="text-[8px] text-slate-500 tabular-nums">
                            {selectedPermit.deptApproval.decidedTimeWita || ''}
                          </div>
                        </>
                      ) : selectedPermit.deptApproval.status === 'rejected' ? (
                        <>
                          <div className="text-[9px] font-bold uppercase text-rose-700">
                            ✕ REJECTED
                          </div>
                          <div className="text-[10px] font-semibold text-slate-800 break-words leading-tight">
                            {selectedPermit.deptApproval.decidedByName || '-'}
                          </div>
                        </>
                      ) : (
                        <div className="text-[9px] text-slate-400 italic">
                          Menunggu approval
                        </div>
                      )}
                    </div>
                    <div className="border-t border-slate-600 pt-1 text-[10px] font-semibold text-slate-900 text-center">
                      Department Head
                    </div>
                  </div>

                  {/* Acknowledge 1 -> HR Department */}
                  <div className="p-2.5 flex flex-col justify-between min-h-[96px] print:min-h-[25mm]">
                    <div className="text-[11px] font-semibold text-slate-900">Acknowledge 1</div>
                    <div className="my-2 text-center">
                      {selectedPermit.hrApproval.status === 'approved' ? (
                        <>
                          <div className="text-[9px] font-bold uppercase text-emerald-700">
                            ✓ APPROVED
                          </div>
                          <div className="text-[10px] font-semibold text-slate-800 break-words leading-tight">
                            {selectedPermit.hrApproval.decidedByName || '-'}
                          </div>
                          <div className="text-[8px] text-slate-500 tabular-nums">
                            {selectedPermit.hrApproval.decidedTimeWita || ''}
                          </div>
                        </>
                      ) : selectedPermit.hrApproval.status === 'rejected' ? (
                        <>
                          <div className="text-[9px] font-bold uppercase text-rose-700">
                            ✕ REJECTED
                          </div>
                          <div className="text-[10px] font-semibold text-slate-800 break-words leading-tight">
                            {selectedPermit.hrApproval.decidedByName || '-'}
                          </div>
                        </>
                      ) : (
                        <div className="text-[9px] text-slate-400 italic">
                          Menunggu approval
                        </div>
                      )}
                    </div>
                    <div className="border-t border-slate-600 pt-1 text-[10px] font-semibold text-slate-900 text-center">
                      HR Department
                    </div>
                  </div>

                  {/* Acknowledge 2 -> Security */}
                  <div className="p-2.5 flex flex-col justify-between min-h-[96px] print:min-h-[25mm]">
                    <div className="text-[11px] font-semibold text-slate-900">Acknowledge 2</div>
                    <div className="my-2 text-center">
                      {selectedPermit.securityApproval.status === 'approved' ? (
                        <>
                          <div className="text-[9px] font-bold uppercase text-emerald-700">
                            ✓ APPROVED
                          </div>
                          <div className="text-[10px] font-semibold text-slate-800 break-words leading-tight">
                            {selectedPermit.securityApproval.decidedByName || '-'}
                          </div>
                          <div className="text-[8px] text-slate-500 tabular-nums">
                            {selectedPermit.securityApproval.decidedTimeWita || ''}
                          </div>
                        </>
                      ) : selectedPermit.securityApproval.status === 'rejected' ? (
                        <>
                          <div className="text-[9px] font-bold uppercase text-rose-700">
                            ✕ REJECTED
                          </div>
                          <div className="text-[10px] font-semibold text-slate-800 break-words leading-tight">
                            {selectedPermit.securityApproval.decidedByName || '-'}
                          </div>
                        </>
                      ) : (
                        <div className="text-[9px] text-slate-400 italic">
                          Menunggu approval
                        </div>
                      )}
                    </div>
                    <div className="border-t border-slate-600 pt-1 text-[10px] font-semibold text-slate-900 text-center">
                      Security
                    </div>
                  </div>
                </div>

                {selectedPermit.status === 'rejected' && selectedPermit.rejectNote && (
                  <div className="mt-2.5 border border-rose-400 bg-rose-50 px-2.5 py-1.5 text-[10px] text-rose-800">
                    <strong>Catatan Penolakan:</strong> {selectedPermit.rejectNote}
                  </div>
                )}

                <div className="mt-2.5 flex items-center justify-between text-[9px] text-slate-400 border-t border-slate-200 pt-1.5">
                  <span>Aston Inn Mataram · Human Resources Department</span>
                  <span>Format Cetak: A5 Landscape (210 × 148 mm)</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="print:hidden rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-10 text-center text-slate-400 text-sm">
              Belum ada data Permit (EOP) untuk ditampilkan sebagai laporan.
            </div>
          )}

          {/* Rekap Tabel EOP (hidden when printing single form) */}
          <div className="print:hidden rounded-2xl border border-[#1E3A63] bg-[#0E2242] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E3A63] flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#E7C675]" />
              <h3 className="text-sm font-bold text-white">
                Rekap Data Permit ({filteredPermits.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B1B36] text-slate-300 border-b border-[#1E3A63]">
                  <tr>
                    <th className="px-3 py-2.5">No. EOP</th>
                    <th className="px-3 py-2.5">Tanggal</th>
                    <th className="px-3 py-2.5">Name</th>
                    <th className="px-3 py-2.5">Position / Dept</th>
                    <th className="px-3 py-2.5">Time Out</th>
                    <th className="px-3 py-2.5">Duration</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Pilih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E3A63]">
                  {filteredPermits.map((p) => {
                    const badge = statusBadge(p.status);
                    const isSelected = selectedPermit?.id === p.id;
                    return (
                      <tr
                        key={p.id}
                        className={`hover:bg-[#132B52]/50 ${isSelected ? 'bg-[#D4A853]/10' : ''}`}
                      >
                        <td className="px-3 py-2 font-mono text-[#E7C675] whitespace-nowrap">
                          {p.permitNumber}
                        </td>
                        <td className="px-3 py-2 text-slate-300 whitespace-nowrap">{p.date}</td>
                        <td className="px-3 py-2 text-white font-semibold">{p.employeeName}</td>
                        <td className="px-3 py-2 text-slate-300">
                          {p.position} / {p.department}
                        </td>
                        <td className="px-3 py-2 text-slate-200 whitespace-nowrap">{p.timeOut}</td>
                        <td className="px-3 py-2 text-slate-200">{p.durationAllowed}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedPermitId(p.id)}
                            className="rounded-lg border border-[#1E3A63] hover:border-[#D4A853]/60 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-white"
                          >
                            {isSelected ? 'Aktif' : 'Lihat Form'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredPermits.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-3 py-6 text-center text-slate-400">
                        Tidak ada data sesuai filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
