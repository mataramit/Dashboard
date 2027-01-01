import React, { useCallback, useMemo, useState } from 'react';
import type { RowInput } from 'jspdf-autotable';
import {
  Calendar,
  CalendarRange,
  CheckCircle2,
  Clock,
  Filter,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {
  getHkAreasForShift,
  getHkQuestionsForShift,
  getHkShiftMeta,
  HK_SHIFTS,
  normalizeHkPaQuestionType,
  type HkPaAreaTemplate,
  type HkPaQuestionType,
  type HkShiftKey,
} from '../../data/hkPaTemplate';
import {
  fetchHkPhotoDataUrl,
  type HkPaAreaSubmission,
  type HkPaShiftApproval,
  type HkShiftContributorSummary,
  type HkShiftSummary,
} from '../../services/hkClient';
import {
  sanitizePdfText,
  type ReportExportPayload,
} from '../../utils/reportExporter';
import { ReportExportActions } from '../reports/ReportExportActions';
import { ReportDatePicker } from '../common/ReportDatePicker';
import { HkPhotoThumb } from './HkPhotoThumb';
import { validateWitaDateRange } from '../../utils/witaDateRange';
import { useAppLocale } from '../../i18n/LocaleContext';

interface AppliedHkReportFilter {
  mode: 'single' | 'range';
  singleDate: string;
  startDate: string;
  endDate: string;
  shiftFilter: 'all' | HkShiftKey;
}

interface HkReportPrintViewProps {
  todayDate: string;
  reportDate: string;
  areas: HkPaAreaTemplate[];
  submissions: HkPaAreaSubmission[];
  approvals: HkPaShiftApproval[];
  paDatesWithData?: Record<string, number>;
  onApplyFilter?: (params: {
    mode: 'single' | 'range';
    startDate: string;
    endDate: string;
  }) => Promise<void>;
  initialShiftFilter?: 'all' | HkShiftKey;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SHIFT_ORDER: Record<HkShiftKey, number> = {
  pagi: 0,
  sore: 1,
  malam: 2,
};

function shiftIsoDate(yyyyMmDd: string, deltaDays: number): string {
  const m = yyyyMmDd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return yyyyMmDd;
  const d = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays)
  );
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

function enumerateIsoDates(startDate: string, endDate: string): string[] {
  if (!ISO_DATE_RE.test(startDate) || !ISO_DATE_RE.test(endDate)) {
    return [];
  }
  const [sYear, sMonth, sDay] = startDate.split('-').map(Number);
  const [eYear, eMonth, eDay] = endDate.split('-').map(Number);
  let cursor = Date.UTC(sYear, sMonth - 1, sDay);
  const endMs = Date.UTC(eYear, eMonth - 1, eDay);
  if (cursor > endMs) return [];

  const result: string[] = [];
  const maxDays = 366;
  while (cursor <= endMs && result.length < maxDays) {
    const d = new Date(cursor);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const da = String(d.getUTCDate()).padStart(2, '0');
    result.push(`${y}-${m}-${da}`);
    cursor += 86_400_000;
  }
  return result;
}

function normalizeDateRange(
  start: string,
  end: string
): { start: string; end: string } {
  if (!start || !end) return { start: start || end, end: end || start };
  return start <= end ? { start, end } : { start: end, end: start };
}

export function getHkStatusMeta(status: HkShiftSummary['status']): {
  label: string;
  pdfLabel: string;
  badgeClass: string;
  printBadgeClass: string;
} {
  switch (status) {
    case 'approved':
      return {
        label: 'Done / Approved',
        pdfLabel: 'DONE / APPROVED',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        printBadgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      };
    case 'pending_approval':
      return {
        label: 'Pending Approval',
        pdfLabel: 'PENDING APPROVAL',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
        printBadgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
      };
    case 'in_progress':
      return {
        label: 'Progress',
        pdfLabel: 'PROGRESS',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
        printBadgeClass: 'bg-sky-50 text-sky-800 border-sky-300',
      };
    default:
      return {
        label: 'Belum Mulai',
        pdfLabel: 'BELUM MULAI',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        printBadgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
      };
  }
}

function formatDateLongId(yyyyMmDd: string): string {
  const m = yyyyMmDd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return yyyyMmDd;
  const dateObj = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  );
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'UTC',
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(dateObj);
  } catch {
    return yyyyMmDd;
  }
}

function formatDateShortId(yyyyMmDd: string): string {
  const m = yyyyMmDd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return yyyyMmDd;
  const dateObj = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  );
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'UTC',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(dateObj);
  } catch {
    return yyyyMmDd;
  }
}

function computeClientShiftSummary(
  dateStr: string,
  shiftKey: HkShiftKey,
  areas: HkPaAreaTemplate[],
  subsForDateShift: HkPaAreaSubmission[],
  approval: HkPaShiftApproval | null
): HkShiftSummary {
  const shiftMeta = getHkShiftMeta(shiftKey);
  const shiftAreas = getHkAreasForShift(areas, shiftKey);
  const totalAreas = shiftAreas.length;
  const activeAreaIds = new Set(shiftAreas.map((a) => a.id));

  let submittedCount = 0;
  let yesCount = 0;
  let noCount = 0;

  const contribMap = new Map<string, HkShiftContributorSummary>();
  let latestSubmission: HkPaAreaSubmission | null = null;

  for (const sub of subsForDateShift) {
    if (activeAreaIds.has(sub.areaId)) {
      submittedCount += 1;
    }
    for (const ans of Object.values(sub.answers || {})) {
      if (ans.yesNo === 'yes') yesCount += 1;
      else if (ans.yesNo === 'no') noCount += 1;
    }
    if (
      !latestSubmission ||
      sub.submittedAt > latestSubmission.submittedAt
    ) {
      latestSubmission = sub;
    }

    const existingContrib = contribMap.get(sub.staffKey);
    if (!existingContrib) {
      contribMap.set(sub.staffKey, {
        staffKey: sub.staffKey,
        staffName: sub.staffName,
        staffDepartment: sub.staffDepartment,
        areaCount: 1,
        firstSubmittedTimeWita: sub.submittedTimeWita,
        lastSubmittedTimeWita: sub.submittedTimeWita,
        lastSubmittedAt: sub.submittedAt,
      });
    } else {
      existingContrib.areaCount += 1;
      if (sub.submittedTimeWita < existingContrib.firstSubmittedTimeWita) {
        existingContrib.firstSubmittedTimeWita = sub.submittedTimeWita;
      }
      if (sub.submittedAt >= existingContrib.lastSubmittedAt) {
        existingContrib.lastSubmittedAt = sub.submittedAt;
        existingContrib.lastSubmittedTimeWita = sub.submittedTimeWita;
      }
    }
  }

  let status: HkShiftSummary['status'] = 'not_started';
  if (approval) {
    status = 'approved';
  } else if (totalAreas > 0 && submittedCount >= totalAreas) {
    status = 'pending_approval';
  } else if (submittedCount > 0) {
    status = 'in_progress';
  }

  const contributors = Array.from(contribMap.values()).sort((a, b) =>
    a.staffName.localeCompare(b.staffName)
  );

  return {
    reportDate: dateStr,
    shift: shiftKey,
    shiftLabel: shiftMeta.label,
    shiftShortLabel: shiftMeta.shortLabel,
    status,
    submittedCount,
    totalAreas,
    yesCount,
    noCount,
    approval,
    contributors,
    lastSubmittedAt: latestSubmission?.submittedAt,
    lastSubmittedTimeWita: latestSubmission?.submittedTimeWita,
    lastSubmittedBy: latestSubmission?.staffName,
  };
}

function isTextAnswer(
  qType: HkPaQuestionType | undefined,
  ans: HkPaAreaSubmission['answers'][string] | undefined
): boolean {
  if (qType === 'text') return true;
  if (ans?.questionTypeSnapshot === 'text') return true;
  return Boolean(ans?.textValue) && !ans?.yesNo;
}

function formatHkAnswerForExport(
  qType: HkPaQuestionType | undefined,
  ans: HkPaAreaSubmission['answers'][string] | undefined
): { yesCol: string; noCol: string; remarkCol: string } {
  if (isTextAnswer(qType, ans)) {
    const answerText = (ans?.textValue || '').trim();
    const remarkText = (ans?.remark || '').trim();
    const combined =
      answerText && remarkText
        ? `${answerText} (${remarkText})`
        : answerText || remarkText || '-';
    return { yesCol: '', noCol: '', remarkCol: combined };
  }
  return {
    yesCol: ans?.yesNo === 'yes' ? 'YES' : '',
    noCol: ans?.yesNo === 'no' ? 'NO' : '',
    remarkCol: ans?.remark || '-',
  };
}

function getOrderedQuestionsForSubmission(
  area: HkPaAreaTemplate | undefined,
  sub: HkPaAreaSubmission
): Array<{ id: string; label: string; type?: HkPaQuestionType }> {
  const result: Array<{ id: string; label: string; type?: HkPaQuestionType }> =
    [];
  const seen = new Set<string>();
  if (area) {
    for (const q of getHkQuestionsForShift(area, sub.shift)) {
      result.push({
        id: q.id,
        label: q.label,
        type: normalizeHkPaQuestionType(q.type),
      });
      seen.add(q.id);
    }
  }
  for (const [qId, ans] of Object.entries(sub.answers || {})) {
    if (seen.has(qId)) continue;
    seen.add(qId);
    result.push({
      id: qId,
      label: ans.questionLabelSnapshot || qId,
      type: ans.questionTypeSnapshot,
    });
  }
  return result;
}

export const HkReportPrintView: React.FC<HkReportPrintViewProps> = ({
  todayDate,
  reportDate,
  areas,
  submissions,
  approvals,
  paDatesWithData,
  onApplyFilter,
  initialShiftFilter = 'all',
}) => {
  const { locale, t } = useAppLocale();
  const markedPaDates = useMemo(() => {
    if (paDatesWithData && Object.keys(paDatesWithData).length > 0) {
      return paDatesWithData;
    }
    const map: Record<string, number> = {};
    for (const s of submissions) {
      if (s.reportDate) map[s.reportDate] = (map[s.reportDate] ?? 0) + 1;
    }
    return map;
  }, [paDatesWithData, submissions]);
  const fallbackDate = reportDate || todayDate;
  const [draftMode, setDraftMode] = useState<'single' | 'range'>('single');
  const [draftSingleDate, setDraftSingleDate] = useState<string>(fallbackDate);
  const [draftStartDate, setDraftStartDate] = useState<string>(() =>
    shiftIsoDate(fallbackDate, -6)
  );
  const [draftEndDate, setDraftEndDate] = useState<string>(fallbackDate);
  const [draftShiftFilter, setDraftShiftFilter] = useState<'all' | HkShiftKey>(
    initialShiftFilter
  );
  const [sortBy, setSortBy] = useState<
    'date_asc' | 'date_desc' | 'area_asc' | 'staff_asc' | 'issues_desc'
  >('date_asc');
  const [keywordFilter, setKeywordFilter] = useState<string>('');

  // Starts null so user MUST apply filter before Download or Print is enabled
  const [appliedFilter, setAppliedFilter] =
    useState<AppliedHkReportFilter | null>(null);
  const [applyingFilter, setApplyingFilter] = useState<boolean>(false);
  const [filterError, setFilterError] = useState<string | null>(null);

  const [previewPhoto, setPreviewPhoto] = useState<{
    src: string;
    caption: string;
  } | null>(null);

  const normalizedDraftRange = useMemo(
    () => normalizeDateRange(draftStartDate, draftEndDate),
    [draftEndDate, draftStartDate]
  );

  const isDirty = useMemo(() => {
    if (!appliedFilter) return true;
    if (draftMode !== appliedFilter.mode) return true;
    if (draftShiftFilter !== appliedFilter.shiftFilter) return true;
    if (draftMode === 'single') {
      return draftSingleDate !== appliedFilter.singleDate;
    }
    return (
      normalizedDraftRange.start !== appliedFilter.startDate ||
      normalizedDraftRange.end !== appliedFilter.endDate
    );
  }, [
    appliedFilter,
    draftMode,
    draftShiftFilter,
    draftSingleDate,
    normalizedDraftRange.end,
    normalizedDraftRange.start,
  ]);

  const isFilterReady = Boolean(appliedFilter) && !isDirty && !applyingFilter;

  const handleApplyFilter = useCallback(async () => {
    setFilterError(null);
    if (draftMode === 'single') {
      if (!ISO_DATE_RE.test(draftSingleDate)) {
        setFilterError(
          t(
            'Pilih tanggal laporan yang valid terlebih dahulu.',
            'Please select a valid report date first.'
          )
        );
        return;
      }
    } else {
      if (
        !ISO_DATE_RE.test(draftStartDate) ||
        !ISO_DATE_RE.test(draftEndDate)
      ) {
        setFilterError(
          t(
            'Pilih tanggal mulai dan tanggal akhir rentang laporan yang valid.',
            'Please select valid start and end dates for the report range.'
          )
        );
        return;
      }
      if (draftStartDate > draftEndDate) {
        setFilterError(
          t(
            'Tanggal awal tidak boleh melebihi tanggal akhir (WITA).',
            'Start date cannot be later than end date (WITA).'
          )
        );
        return;
      }
      const rangeCheck = validateWitaDateRange(draftStartDate, draftEndDate, locale);
      if (!rangeCheck.valid) {
        setFilterError(
          rangeCheck.error ||
            t('Rentang tanggal tidak valid.', 'Invalid date range.')
        );
        return;
      }
    }

    const { start, end } =
      draftMode === 'single'
        ? { start: draftSingleDate, end: draftSingleDate }
        : normalizeDateRange(draftStartDate, draftEndDate);

    if (draftMode === 'range' && (start !== draftStartDate || end !== draftEndDate)) {
      setDraftStartDate(start);
      setDraftEndDate(end);
    }

    setApplyingFilter(true);
    try {
      if (onApplyFilter) {
        await onApplyFilter({
          mode: draftMode,
          startDate: start,
          endDate: end,
        });
      }
      setAppliedFilter({
        mode: draftMode,
        singleDate: start,
        startDate: start,
        endDate: end,
        shiftFilter: draftShiftFilter,
      });
    } catch (err) {
      setFilterError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat data laporan sesuai filter.'
      );
    } finally {
      setApplyingFilter(false);
    }
  }, [
    draftEndDate,
    draftMode,
    draftShiftFilter,
    draftSingleDate,
    draftStartDate,
    onApplyFilter,
  ]);

  const applyPreset = (
    preset: 'today' | 'yesterday' | 'last7' | 'thisMonth'
  ) => {
    const base = todayDate || fallbackDate;
    setFilterError(null);
    if (preset === 'today') {
      setDraftMode('single');
      setDraftSingleDate(base);
    } else if (preset === 'yesterday') {
      setDraftMode('single');
      setDraftSingleDate(shiftIsoDate(base, -1));
    } else if (preset === 'last7') {
      setDraftMode('range');
      setDraftStartDate(shiftIsoDate(base, -6));
      setDraftEndDate(base);
    } else {
      setDraftMode('range');
      setDraftStartDate(`${base.slice(0, 7)}-01`);
      setDraftEndDate(base);
    }
  };

  const activeShiftFilter: 'all' | HkShiftKey =
    appliedFilter?.shiftFilter ?? draftShiftFilter;

  const visibleShifts: HkShiftKey[] = useMemo(() => {
    if (activeShiftFilter === 'all') return ['pagi', 'sore', 'malam'];
    return [activeShiftFilter];
  }, [activeShiftFilter]);

  const areaById = useMemo(() => {
    const map = new Map<string, HkPaAreaTemplate>();
    for (const area of areas) {
      map.set(area.id, area);
    }
    return map;
  }, [areas]);

  const activeDates: string[] = useMemo(() => {
    if (!appliedFilter) return [];
    if (appliedFilter.mode === 'single') {
      return [appliedFilter.singleDate];
    }
    const enumerated = enumerateIsoDates(
      appliedFilter.startDate,
      appliedFilter.endDate
    );
    if (enumerated.length > 0) return enumerated;
    // Fallback if > 366 days: collect distinct submission/approval dates in range
    const set = new Set<string>();
    for (const s of submissions) {
      if (
        s.reportDate >= appliedFilter.startDate &&
        s.reportDate <= appliedFilter.endDate
      ) {
        set.add(s.reportDate);
      }
    }
    for (const a of approvals) {
      if (
        a.reportDate >= appliedFilter.startDate &&
        a.reportDate <= appliedFilter.endDate
      ) {
        set.add(a.reportDate);
      }
    }
    const arr = Array.from(set).sort();
    return sortBy === 'date_desc' ? arr.reverse() : arr;
  }, [appliedFilter, approvals, sortBy, submissions]);

  const filteredSubmissions = useMemo(() => {
    if (!appliedFilter) return [];
    const shiftSet = new Set<HkShiftKey>(visibleShifts);
    const q = keywordFilter.trim().toLowerCase();
    return submissions
      .filter((sub) => {
        if (
          sub.reportDate < appliedFilter.startDate ||
          sub.reportDate > appliedFilter.endDate ||
          !shiftSet.has(sub.shift)
        ) {
          return false;
        }
        if (!q) return true;
        const areaTitle = (areaById.get(sub.areaId)?.title || sub.areaTitleSnapshot || '').toLowerCase();
        return (
          areaTitle.includes(q) ||
          (sub.staffName || '').toLowerCase().includes(q) ||
          (sub.shift || '').toLowerCase().includes(q)
        );
      })
      .slice()
      .sort((a, b) => {
        if (sortBy === 'area_asc') {
          const tA = areaById.get(a.areaId)?.title || a.areaTitleSnapshot || '';
          const tB = areaById.get(b.areaId)?.title || b.areaTitleSnapshot || '';
          return tA.localeCompare(tB, 'id');
        }
        if (sortBy === 'staff_asc') {
          return (a.staffName || '').localeCompare(b.staffName || '', 'id');
        }
        if (sortBy === 'issues_desc') {
          const noA = Object.values(a.answers || {}).filter((x) => x.yesNo === 'no').length;
          const noB = Object.values(b.answers || {}).filter((x) => x.yesNo === 'no').length;
          return noB - noA;
        }
        if (a.reportDate !== b.reportDate) {
          return sortBy === 'date_desc'
            ? b.reportDate.localeCompare(a.reportDate)
            : a.reportDate.localeCompare(b.reportDate);
        }
        const sa = SHIFT_ORDER[a.shift] ?? 9;
        const sb = SHIFT_ORDER[b.shift] ?? 9;
        if (sa !== sb) return sa - sb;
        const noA = areaById.get(a.areaId)?.no ?? a.areaNoSnapshot;
        const noB = areaById.get(b.areaId)?.no ?? b.areaNoSnapshot;
        return noA - noB;
      });
  }, [appliedFilter, areaById, keywordFilter, sortBy, submissions, visibleShifts]);

  const approvalLookup = useMemo(() => {
    const map = new Map<string, HkPaShiftApproval>();
    if (!appliedFilter) return map;
    for (const app of approvals) {
      if (
        app.reportDate >= appliedFilter.startDate &&
        app.reportDate <= appliedFilter.endDate
      ) {
        map.set(`${app.reportDate}__${app.shift}`, app);
      }
    }
    return map;
  }, [appliedFilter, approvals]);

  const singleDateSubmissionLookup = useMemo(() => {
    const map = new Map<string, HkPaAreaSubmission>();
    if (!appliedFilter || appliedFilter.mode !== 'single') return map;
    for (const sub of filteredSubmissions) {
      if (sub.reportDate === appliedFilter.singleDate) {
        map.set(`${sub.shift}__${sub.areaId}`, sub);
      }
    }
    return map;
  }, [appliedFilter, filteredSubmissions]);

  const shiftSummariesByDateShift = useMemo(() => {
    const map = new Map<string, HkShiftSummary>();
    if (!appliedFilter) return map;
    const groupedSubs = new Map<string, HkPaAreaSubmission[]>();
    for (const sub of filteredSubmissions) {
      const key = `${sub.reportDate}__${sub.shift}`;
      const list = groupedSubs.get(key);
      if (list) list.push(sub);
      else groupedSubs.set(key, [sub]);
    }
    for (const dateStr of activeDates) {
      for (const sKey of visibleShifts) {
        const key = `${dateStr}__${sKey}`;
        const subsForSlot = groupedSubs.get(key) ?? [];
        const approval = approvalLookup.get(key) ?? null;
        map.set(
          key,
          computeClientShiftSummary(dateStr, sKey, areas, subsForSlot, approval)
        );
      }
    }
    return map;
  }, [
    activeDates,
    appliedFilter,
    approvalLookup,
    areas,
    filteredSubmissions,
    visibleShifts,
  ]);

  const orderedShiftSummaryEntries = useMemo(() => {
    const list: HkShiftSummary[] = [];
    for (const dateStr of activeDates) {
      for (const sKey of visibleShifts) {
        const sum = shiftSummariesByDateShift.get(`${dateStr}__${sKey}`);
        if (sum) list.push(sum);
      }
    }
    return list;
  }, [activeDates, shiftSummariesByDateShift, visibleShifts]);

  const singleDateShiftSummaries = useMemo(() => {
    const targetDate = appliedFilter?.singleDate || fallbackDate;
    const empty = (sKey: HkShiftKey) =>
      computeClientShiftSummary(targetDate, sKey, areas, [], null);
    return {
      pagi:
        shiftSummariesByDateShift.get(`${targetDate}__pagi`) ?? empty('pagi'),
      sore:
        shiftSummariesByDateShift.get(`${targetDate}__sore`) ?? empty('sore'),
      malam:
        shiftSummariesByDateShift.get(`${targetDate}__malam`) ?? empty('malam'),
    };
  }, [appliedFilter?.singleDate, areas, fallbackDate, shiftSummariesByDateShift]);

  const totalsAcrossVisible = useMemo(() => {
    let totalTargetAreas = 0;
    let totalSubmittedAreas = 0;
    let totalYes = 0;
    let totalNo = 0;
    let approvedShifts = 0;
    for (const sum of orderedShiftSummaryEntries) {
      totalTargetAreas += sum.totalAreas;
      totalSubmittedAreas += sum.submittedCount;
      totalYes += sum.yesCount;
      totalNo += sum.noCount;
      if (sum.status === 'approved') approvedShifts += 1;
    }
    const completionPct =
      totalTargetAreas > 0
        ? Math.min(
            100,
            Math.round((totalSubmittedAreas / totalTargetAreas) * 100)
          )
        : 0;
    return {
      totalTargetAreas,
      totalSubmittedAreas,
      totalYes,
      totalNo,
      approvedShifts,
      shiftCount: orderedShiftSummaryEntries.length,
      dayCount: activeDates.length,
      completionPct,
    };
  }, [activeDates.length, orderedShiftSummaryEntries]);

  const rangeDateLabel = useMemo(() => {
    if (!appliedFilter) return '';
    if (appliedFilter.mode === 'single') {
      return formatDateLongId(appliedFilter.singleDate);
    }
    return `${formatDateShortId(appliedFilter.startDate)} s/d ${formatDateShortId(
      appliedFilter.endDate
    )} (${activeDates.length} hari)`;
  }, [activeDates.length, appliedFilter]);

  const groupedRangeSubmissions = useMemo(() => {
    if (!appliedFilter || appliedFilter.mode !== 'range') return [];
    const groups: Array<{
      key: string;
      reportDate: string;
      shift: HkShiftKey;
      summary: HkShiftSummary;
      items: HkPaAreaSubmission[];
    }> = [];
    const map = new Map<string, (typeof groups)[number]>();

    for (const sub of filteredSubmissions) {
      const key = `${sub.reportDate}__${sub.shift}`;
      let group = map.get(key);
      if (!group) {
        const sum =
          shiftSummariesByDateShift.get(key) ??
          computeClientShiftSummary(
            sub.reportDate,
            sub.shift,
            areas,
            [sub],
            approvalLookup.get(key) ?? null
          );
        group = {
          key,
          reportDate: sub.reportDate,
          shift: sub.shift,
          summary: sum,
          items: [],
        };
        map.set(key, group);
        groups.push(group);
      }
      group.items.push(sub);
    }
    return groups;
  }, [
    appliedFilter,
    approvalLookup,
    areas,
    filteredSubmissions,
    shiftSummariesByDateShift,
  ]);

  const rangeSignatures = useMemo(() => {
    const staffMap = new Map<
      string,
      { staffName: string; count: number; lastTime: string }
    >();
    const leaderMap = new Map<
      string,
      { leaderName: string; shiftCount: number }
    >();

    for (const sub of filteredSubmissions) {
      const prev = staffMap.get(sub.staffKey);
      if (!prev) {
        staffMap.set(sub.staffKey, {
          staffName: sub.staffName,
          count: 1,
          lastTime: `${formatDateShortId(sub.reportDate)} ${sub.submittedTimeWita}`,
        });
      } else {
        prev.count += 1;
        prev.lastTime = `${formatDateShortId(sub.reportDate)} ${sub.submittedTimeWita}`;
      }
    }
    for (const sum of orderedShiftSummaryEntries) {
      if (!sum.approval) continue;
      const prev = leaderMap.get(sum.approval.approvedByKey);
      if (!prev) {
        leaderMap.set(sum.approval.approvedByKey, {
          leaderName: sum.approval.approvedByName,
          shiftCount: 1,
        });
      } else {
        prev.shiftCount += 1;
      }
    }
    return {
      staff: Array.from(staffMap.values()),
      leaders: Array.from(leaderMap.values()),
    };
  }, [filteredSubmissions, orderedShiftSummaryEntries]);

  const buildExportPayload = useCallback((): ReportExportPayload => {
    const active = appliedFilter ?? {
      mode: 'single' as const,
      singleDate: fallbackDate,
      startDate: fallbackDate,
      endDate: fallbackDate,
      shiftFilter: 'all' as const,
    };

    const shiftScopeLabel =
      active.shiftFilter === 'all'
        ? 'Semua Shift (Pagi, Sore, Malam)'
        : getHkShiftMeta(active.shiftFilter).label;

    const periodSubtitle =
      active.mode === 'single'
        ? formatDateLongId(active.singleDate)
        : `${formatDateShortId(active.startDate)} s/d ${formatDateShortId(
            active.endDate
          )} (${activeDates.length} hari)`;

    const fileBaseName =
      active.mode === 'single'
        ? `HK_PA_Report_${active.singleDate}_${active.shiftFilter}`
        : `HK_PA_Report_${active.startDate}_sd_${active.endDate}_${active.shiftFilter}`;

    const summaryRows: (string | number)[][] = orderedShiftSummaryEntries.map(
      (sum) => {
        const statusMeta = getHkStatusMeta(sum.status);
        const contributorsText =
          sum.contributors.length > 0
            ? sum.contributors
                .map(
                  (c) =>
                    `${c.staffName} (${c.areaCount} area · ${c.lastSubmittedTimeWita})`
                )
                .join('; ')
            : '-';
        return [
          sum.reportDate,
          sum.shiftLabel,
          `${sum.submittedCount}/${sum.totalAreas}`,
          sum.yesCount,
          sum.noCount,
          statusMeta.label,
          contributorsText,
          sum.approval
            ? `${sum.approval.approvedByName} (${sum.approval.approvedTimeWita})`
            : '-',
          sum.approval?.leaderNote || '-',
        ];
      }
    );

    const detailRows: (string | number)[][] = [];
    if (active.mode === 'single') {
      for (const sKey of visibleShifts) {
        const sum = singleDateShiftSummaries[sKey];
        const shiftStatus = getHkStatusMeta(sum.status).label;
        for (const area of areas) {
          const sub = singleDateSubmissionLookup.get(`${sKey}__${area.id}`);
          const qList = getHkQuestionsForShift(area, sKey);
          if (qList.length === 0 && !sub) continue;
          for (const q of qList) {
            const ans = sub?.answers?.[q.id];
            const formatted = formatHkAnswerForExport(q.type, ans);
            detailRows.push([
              active.singleDate,
              sum.shiftShortLabel,
              area.no,
              area.title,
              q.label,
              formatted.yesCol,
              formatted.noCol,
              formatted.remarkCol,
              sub ? sub.staffName : '-',
              sub ? sub.submittedTimeWita : '-',
              sub ? (sum.approval ? 'Approved (Done)' : 'Disubmit') : 'Belum',
              shiftStatus,
              ans?.photoId ? `Foto Tersimpan (${ans.photoId})` : '-',
            ]);
          }
        }
      }
    } else {
      for (const group of groupedRangeSubmissions) {
        const shiftStatus = getHkStatusMeta(group.summary.status).label;
        for (const sub of group.items) {
          const area = areaById.get(sub.areaId);
          const areaNo = area?.no ?? sub.areaNoSnapshot;
          const areaTitle = area?.title ?? sub.areaTitleSnapshot;
          const qList = getOrderedQuestionsForSubmission(area, sub);
          for (const q of qList) {
            const ans = sub.answers?.[q.id];
            const formatted = formatHkAnswerForExport(q.type, ans);
            detailRows.push([
              sub.reportDate,
              group.summary.shiftShortLabel,
              areaNo,
              areaTitle,
              q.label,
              formatted.yesCol,
              formatted.noCol,
              formatted.remarkCol,
              sub.staffName,
              sub.submittedTimeWita,
              group.summary.approval ? 'Approved (Done)' : 'Disubmit',
              shiftStatus,
              ans?.photoId ? `Foto Tersimpan (${ans.photoId})` : '-',
            ]);
          }
        }
      }
    }

    return {
      title: `HK PUBLIC AREA REPORT - ASTON INN MATARAM`,
      subtitle: `${periodSubtitle} · ${shiftScopeLabel}`,
      fileBaseName,
      metaLines: [
        active.mode === 'single'
          ? `Tanggal Laporan: ${periodSubtitle} (${active.singleDate})`
          : `Rentang Tanggal: ${active.startDate} s/d ${active.endDate} (${activeDates.length} hari)`,
        `Cakupan Section: ${shiftScopeLabel}`,
        `Total Area Disubmit: ${totalsAcrossVisible.totalSubmittedAreas}/${totalsAcrossVisible.totalTargetAreas} (${totalsAcrossVisible.completionPct}%)`,
        `Shift Approved: ${totalsAcrossVisible.approvedShifts}/${totalsAcrossVisible.shiftCount}`,
      ],
      summaryMetrics: [
        {
          label: 'Area Selesai',
          value: `${totalsAcrossVisible.totalSubmittedAreas}/${totalsAcrossVisible.totalTargetAreas} (${totalsAcrossVisible.completionPct}%)`,
        },
        { label: 'Checklist Yes', value: String(totalsAcrossVisible.totalYes) },
        { label: 'Temuan No', value: String(totalsAcrossVisible.totalNo) },
        {
          label: 'Shift Approved',
          value: `${totalsAcrossVisible.approvedShifts}/${totalsAcrossVisible.shiftCount}`,
        },
      ],
      sheets: [
        {
          name: 'Detail Checklist PA',
          columns: [
            'Tanggal',
            'Shift',
            'No Area',
            'Nama Area',
            'Pertanyaan / Item Kerja',
            'Yes',
            'No',
            'Catatan / Temuan',
            'Nama Pembuat (Staf)',
            'Jam Submit Kerja',
            'Status Area',
            'Status Shift',
            'Bukti Foto',
          ],
          rows: detailRows,
        },
        {
          name: 'Ringkasan Tanggal & Shift',
          columns: [
            'Tanggal',
            'Section Shift',
            'Area Disubmit',
            'Yes',
            'No',
            'Status Laporan',
            'Petugas & Jam Kerja',
            'Approved By (HK Leader)',
            'Catatan Leader',
          ],
          rows: summaryRows,
        },
      ],
      pdfOrientation: 'landscape',
      buildCustomPdf: async (doc, autoTable) => {
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const marginX = 11;
        const usableW = pageW - marginX * 2;

        // Preload unique photo data URLs for visible rows
        const photoIds = new Set<string>();
        if (active.mode === 'single') {
          for (const sKey of visibleShifts) {
            for (const area of areas) {
              const sub = singleDateSubmissionLookup.get(`${sKey}__${area.id}`);
              if (!sub) continue;
              for (const q of getHkQuestionsForShift(area, sKey)) {
                const pid = sub.answers?.[q.id]?.photoId;
                if (pid) photoIds.add(pid);
              }
            }
          }
        } else {
          for (const sub of filteredSubmissions) {
            for (const ans of Object.values(sub.answers || {})) {
              if (ans.photoId) photoIds.add(ans.photoId);
            }
          }
        }

        const photoDataMap = new Map<string, string>();
        await Promise.all(
          Array.from(photoIds).map(async (pid) => {
            try {
              const dataUrl = await Promise.race([
                fetchHkPhotoDataUrl(pid),
                new Promise<string>((_, reject) =>
                  window.setTimeout(() => reject(new Error('timeout')), 6000)
                ),
              ]);
              if (dataUrl) photoDataMap.set(pid, dataUrl);
            } catch {
              // Ignore failed or slow image fetch during export
            }
          })
        );

        // Header banner
        doc.setFillColor(11, 27, 54);
        doc.rect(0, 0, pageW, 25, 'F');
        doc.setDrawColor(212, 168, 83);
        doc.setLineWidth(0.8);
        doc.line(0, 25, pageW, 25);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(231, 198, 117);
        doc.text('ASTON INN MATARAM · HOUSEKEEPING DEPARTMENT', marginX, 8);

        doc.setFontSize(14);
        doc.setTextColor(255, 255, 255);
        doc.text(
          'PUBLIC AREA (PA) CLEANING & INSPECTION REPORT',
          marginX,
          15.5
        );

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(215, 224, 238);
        doc.text(
          sanitizePdfText(`${periodSubtitle} · ${shiftScopeLabel}`),
          marginX,
          21
        );

        // Summary KPI boxes
        let cursorY = 30;
        const cardGap = 3.5;
        const cardW = (usableW - cardGap * 3) / 4;
        const kpiCards = [
          {
            label: 'Total Area Disubmit',
            value: `${totalsAcrossVisible.totalSubmittedAreas} / ${totalsAcrossVisible.totalTargetAreas} (${totalsAcrossVisible.completionPct}%)`,
          },
          {
            label: 'Checklist Yes',
            value: `${totalsAcrossVisible.totalYes} Item`,
          },
          {
            label: 'Temuan (No)',
            value: `${totalsAcrossVisible.totalNo} Item`,
          },
          {
            label: 'Shift Approved Leader',
            value: `${totalsAcrossVisible.approvedShifts} / ${totalsAcrossVisible.shiftCount} Shift`,
          },
        ];
        kpiCards.forEach((c, idx) => {
          const cx = marginX + idx * (cardW + cardGap);
          doc.setFillColor(248, 250, 252);
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.25);
          doc.roundedRect(cx, cursorY, cardW, 13.5, 1.5, 1.5, 'FD');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(100, 116, 139);
          doc.text(sanitizePdfText(c.label), cx + 3, cursorY + 4.8);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10);
          doc.setTextColor(15, 23, 42);
          doc.text(sanitizePdfText(c.value), cx + 3, cursorY + 10.6);
        });
        cursorY += 18;

        // Overview table (single day per-shift OR range per-date+shift)
        autoTable(doc, {
          startY: cursorY,
          margin: { left: marginX, right: marginX, bottom: 14 },
          head: [
            [
              ...(active.mode === 'range' ? ['Tanggal'] : []),
              'Section Shift',
              'Progress Area',
              'Yes / No',
              'Status Laporan',
              'Petugas Pelaksana & Jam Submit',
              'Approval HK Leader',
            ],
          ],
          body: orderedShiftSummaryEntries.map((sum) => {
            const contrib =
              sum.contributors.length > 0
                ? sum.contributors
                    .map(
                      (c) =>
                        `${c.staffName} (${c.areaCount} area, ${c.lastSubmittedTimeWita})`
                    )
                    .join(' | ')
                : 'Belum ada submit';
            const leaderText = sum.approval
              ? `Approved by ${sum.approval.approvedByName} (${sum.approval.approvedTimeWita})${
                  sum.approval.submittedAreaCount < sum.approval.totalAreaCount
                    ? `\n${sum.approval.totalAreaCount - sum.approval.submittedAreaCount} area Pending / Tidak Tuntas`
                    : ''
                }${
                  sum.approval.leaderNote
                    ? `\nCatatan: ${sum.approval.leaderNote}`
                    : ''
                }`
              : sum.status === 'pending_approval' ||
                  sum.status === 'in_progress'
                ? 'Menunggu Approval Leader'
                : '-';
            return [
              ...(active.mode === 'range'
                ? [sanitizePdfText(formatDateShortId(sum.reportDate))]
                : []),
              sanitizePdfText(sum.shiftLabel),
              `${sum.submittedCount} / ${sum.totalAreas}`,
              `${sum.yesCount} Yes / ${sum.noCount} No`,
              getHkStatusMeta(sum.status).pdfLabel,
              sanitizePdfText(contrib),
              sanitizePdfText(leaderText),
            ];
          }),
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 7.8,
            cellPadding: 2.2,
            textColor: [15, 23, 42],
            lineColor: [203, 213, 225],
            lineWidth: 0.2,
          },
          headStyles: {
            fillColor: [14, 34, 66],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
          },
        });

        const drawChecklistTable = (
          startYPos: number,
          bodyRows: RowInput[],
          rowPhotoIdByRowIndex: Map<number, string>
        ) => {
          autoTable(doc, {
            startY: startYPos,
            margin: { left: marginX, right: marginX, bottom: 14 },
            head: [
              [
                'No',
                'Area PA',
                'Item Checklist',
                'Yes',
                'No',
                'Catatan',
                'Petugas & Jam',
                'Foto Bukti',
              ],
            ],
            body: bodyRows,
            theme: 'grid',
            styles: {
              font: 'helvetica',
              fontSize: 7.5,
              cellPadding: 1.8,
              minCellHeight: 14,
              valign: 'middle',
              textColor: [15, 23, 42],
              lineColor: [203, 213, 225],
              lineWidth: 0.2,
              overflow: 'linebreak',
            },
            headStyles: {
              fillColor: [14, 34, 66],
              textColor: [255, 255, 255],
              fontStyle: 'bold',
              minCellHeight: 7,
            },
            columnStyles: {
              0: { cellWidth: 9, halign: 'center' },
              1: { cellWidth: 42, fontStyle: 'bold' },
              2: { cellWidth: 62 },
              3: { cellWidth: 11, halign: 'center', fontStyle: 'bold' },
              4: { cellWidth: 11, halign: 'center', fontStyle: 'bold' },
              5: { cellWidth: 48 },
              6: { cellWidth: 38 },
              7: { cellWidth: 26, halign: 'center' },
            },
            alternateRowStyles: {
              fillColor: [248, 250, 252],
            },
            didParseCell: (data) => {
              if (data.section === 'body') {
                if (data.column.index === 3 && data.cell.raw === 'YES') {
                  data.cell.styles.textColor = [5, 122, 85];
                }
                if (data.column.index === 4 && data.cell.raw === 'NO') {
                  data.cell.styles.textColor = [185, 28, 28];
                }
              }
            },
            didDrawCell: (data) => {
              if (data.section !== 'body' || data.column.index !== 7) return;
              const pid = rowPhotoIdByRowIndex.get(data.row.index);
              if (!pid) return;
              const dataUrl = photoDataMap.get(pid);
              if (!dataUrl) return;
              try {
                const pad = 1.2;
                const maxW = Math.max(8, data.cell.width - pad * 2);
                const maxH = Math.max(8, data.cell.height - pad * 2);
                const size = Math.min(maxW, maxH);
                const x = data.cell.x + (data.cell.width - size) / 2;
                const y = data.cell.y + (data.cell.height - size) / 2;
                const imgFormat = dataUrl.startsWith('data:image/png')
                  ? 'PNG'
                  : dataUrl.startsWith('data:image/webp')
                    ? 'WEBP'
                    : 'JPEG';
                doc.addImage(dataUrl, imgFormat, x, y, size, size);
              } catch {
                // Ignore unsupported image format in jsPDF
              }
            },
          });
        };

        if (active.mode === 'single') {
          for (let sIdx = 0; sIdx < visibleShifts.length; sIdx += 1) {
            const sKey = visibleShifts[sIdx];
            const sum = singleDateShiftSummaries[sKey];
            const lastY =
              (doc as unknown as { lastAutoTable?: { finalY?: number } })
                .lastAutoTable?.finalY ?? cursorY;
            let nextStartY = lastY + 8;
            if (nextStartY > pageH - 42) {
              doc.addPage();
              nextStartY = 16;
            }

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10.5);
            doc.setTextColor(11, 27, 54);
            doc.text(
              sanitizePdfText(
                `${sum.shiftLabel} · Status: ${getHkStatusMeta(sum.status).label} (${sum.submittedCount}/${sum.totalAreas} Area)`
              ),
              marginX,
              nextStartY
            );
            nextStartY += 2.5;

            const rowPhotoIdByRowIndex = new Map<number, string>();
            const bodyRows: RowInput[] = [];

            for (const area of areas) {
              const sub = singleDateSubmissionLookup.get(`${sKey}__${area.id}`);
              const qList = getHkQuestionsForShift(area, sKey);
              if (qList.length === 0 && !sub) continue;
              for (const q of qList) {
                const ans = sub?.answers?.[q.id];
                const formatted = formatHkAnswerForExport(q.type, ans);
                const rowIndex = bodyRows.length;
                if (ans?.photoId && photoDataMap.has(ans.photoId)) {
                  rowPhotoIdByRowIndex.set(rowIndex, ans.photoId);
                }
                bodyRows.push([
                  String(area.no),
                  sanitizePdfText(area.title),
                  sanitizePdfText(q.label),
                  formatted.yesCol,
                  formatted.noCol,
                  sanitizePdfText(formatted.remarkCol),
                  sub
                    ? sanitizePdfText(
                        `${sub.staffName}\n${sub.submittedTimeWita}`
                      )
                    : 'Belum',
                  ans?.photoId
                    ? photoDataMap.has(ans.photoId)
                      ? ''
                      : 'Tersimpan'
                    : '-',
                ]);
              }
            }

            drawChecklistTable(nextStartY, bodyRows, rowPhotoIdByRowIndex);
          }
        } else if (groupedRangeSubmissions.length === 0) {
          const lastY =
            (doc as unknown as { lastAutoTable?: { finalY?: number } })
              .lastAutoTable?.finalY ?? cursorY;
          let nextStartY = lastY + 10;
          if (nextStartY > pageH - 25) {
            doc.addPage();
            nextStartY = 18;
          }
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(9.5);
          doc.setTextColor(100, 116, 139);
          doc.text(
            sanitizePdfText(
              'Belum ada submission checklist area pada rentang tanggal yang dipilih.'
            ),
            marginX,
            nextStartY
          );
        } else {
          for (const group of groupedRangeSubmissions) {
            const lastY =
              (doc as unknown as { lastAutoTable?: { finalY?: number } })
                .lastAutoTable?.finalY ?? cursorY;
            let nextStartY = lastY + 8;
            if (nextStartY > pageH - 42) {
              doc.addPage();
              nextStartY = 16;
            }

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10.5);
            doc.setTextColor(11, 27, 54);
            doc.text(
              sanitizePdfText(
                `${formatDateLongId(group.reportDate)} · ${group.summary.shiftLabel} · ${getHkStatusMeta(group.summary.status).label} (${group.summary.submittedCount}/${group.summary.totalAreas} Area)`
              ),
              marginX,
              nextStartY
            );
            nextStartY += 2.5;

            const rowPhotoIdByRowIndex = new Map<number, string>();
            const bodyRows: RowInput[] = [];

            for (const sub of group.items) {
              const area = areaById.get(sub.areaId);
              const areaNo = area?.no ?? sub.areaNoSnapshot;
              const areaTitle = area?.title ?? sub.areaTitleSnapshot;
              const qList = getOrderedQuestionsForSubmission(area, sub);
              for (const q of qList) {
                const ans = sub.answers?.[q.id];
                const formatted = formatHkAnswerForExport(q.type, ans);
                const rowIndex = bodyRows.length;
                if (ans?.photoId && photoDataMap.has(ans.photoId)) {
                  rowPhotoIdByRowIndex.set(rowIndex, ans.photoId);
                }
                bodyRows.push([
                  String(areaNo),
                  sanitizePdfText(areaTitle),
                  sanitizePdfText(q.label),
                  formatted.yesCol,
                  formatted.noCol,
                  sanitizePdfText(formatted.remarkCol),
                  sanitizePdfText(`${sub.staffName}\n${sub.submittedTimeWita}`),
                  ans?.photoId
                    ? photoDataMap.has(ans.photoId)
                      ? ''
                      : 'Tersimpan'
                    : '-',
                ]);
              }
            }

            drawChecklistTable(nextStartY, bodyRows, rowPhotoIdByRowIndex);
          }
        }

        const totalPages = doc.getNumberOfPages();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        for (let p = 1; p <= totalPages; p += 1) {
          doc.setPage(p);
          doc.text(
            `Aston Inn Mataram · HK Public Area Report · Halaman ${p} dari ${totalPages}`,
            pageW - marginX,
            pageH - 5.5,
            { align: 'right' }
          );
        }
      },
    };
  }, [
    activeDates.length,
    appliedFilter,
    areaById,
    areas,
    fallbackDate,
    filteredSubmissions,
    groupedRangeSubmissions,
    orderedShiftSummaryEntries,
    singleDateShiftSummaries,
    singleDateSubmissionLookup,
    totalsAcrossVisible,
    visibleShifts,
  ]);

  const exportLockReason = !appliedFilter
    ? 'Pilih tanggal atau rentang tanggal lalu klik "Terapkan Filter" terlebih dahulu sebelum Download atau Print.'
    : isDirty
      ? 'Pengaturan filter berubah. Klik "Terapkan Filter" terlebih dahulu untuk memperbarui laporan sebelum Download atau Print.'
      : applyingFilter
        ? 'Sedang memuat data laporan...'
        : undefined;

  return (
    <div className="space-y-4">
      {/* Control Toolbar (Hidden on Print) */}
      <div className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D4A853] shrink-0" />
              <span>Laporan Resmi HK · Public Area (PA)</span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Pilih tanggal tertentu atau rentang tanggal, lalu klik{' '}
              <span className="font-semibold text-[#E7C675]">
                Terapkan Filter
              </span>{' '}
              untuk menampilkan pratinjau laporan serta mengaktifkan Download
              PDF, Excel, Google Sheet, dan Print.
            </p>
          </div>

          {/* Mode Toggle: Per Tanggal vs Rentang Tanggal */}
          <div
            role="group"
            aria-label="Mode filter tanggal laporan HK"
            className="inline-flex rounded-xl bg-[#0B1B36] border border-[#254578] p-1 gap-1 shrink-0"
          >
            <button
              type="button"
              onClick={() => {
                setDraftMode('single');
                setFilterError(null);
              }}
              className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                draftMode === 'single'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'text-slate-300 hover:text-white hover:bg-[#132B52]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Per Tanggal</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftMode('range');
                setFilterError(null);
              }}
              className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                draftMode === 'range'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'text-slate-300 hover:text-white hover:bg-[#132B52]'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5" />
              <span>Rentang Tanggal</span>
            </button>
          </div>
        </div>

        {/* Date Picker Inputs + Quick Presets + Apply Button */}
        <div className="rounded-xl bg-[#0B1B36] border border-[#1E3A63] p-3.5 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            {draftMode === 'single' ? (
              <div className="flex flex-col gap-1 text-xs text-slate-300 min-w-[200px]">
                <span className="font-semibold text-slate-200">
                  Pilih Tanggal Laporan
                </span>
                <ReportDatePicker
                  ariaLabel="Pilih Tanggal Laporan PA"
                  value={draftSingleDate}
                  dataDates={markedPaDates}
                  compact
                  onChange={(next) => {
                    setDraftSingleDate(next);
                    setFilterError(null);
                  }}
                  className="w-full"
                />
              </div>
            ) : (
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1 text-xs text-slate-300 min-w-[170px]">
                  <span className="font-semibold text-slate-200">
                    Dari Tanggal
                  </span>
                  <ReportDatePicker
                    ariaLabel="Dari Tanggal Laporan PA"
                    value={draftStartDate}
                    dataDates={markedPaDates}
                    compact
                    onChange={(next) => {
                      setDraftStartDate(next);
                      setFilterError(null);
                    }}
                    className="w-full"
                  />
                </div>
                <span className="pb-2 text-xs font-semibold text-slate-400">
                  s/d
                </span>
                <div className="flex flex-col gap-1 text-xs text-slate-300 min-w-[170px]">
                  <span className="font-semibold text-slate-200">
                    Sampai Tanggal
                  </span>
                  <ReportDatePicker
                    ariaLabel="Sampai Tanggal Laporan PA"
                    value={draftEndDate}
                    dataDates={markedPaDates}
                    compact
                    onChange={(next) => {
                      setDraftEndDate(next);
                      setFilterError(null);
                    }}
                    className="w-full"
                  />
                </div>
              </div>
            )}

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-400 mr-1">
                Preset Cepat:
              </span>
              <button
                type="button"
                onClick={() => applyPreset('today')}
                className="min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#132B52] text-slate-200 hover:bg-[#193768] border border-[#254578] cursor-pointer transition-colors"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => applyPreset('yesterday')}
                className="min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#132B52] text-slate-200 hover:bg-[#193768] border border-[#254578] cursor-pointer transition-colors"
              >
                Kemarin
              </button>
              <button
                type="button"
                onClick={() => applyPreset('last7')}
                className="min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#132B52] text-slate-200 hover:bg-[#193768] border border-[#254578] cursor-pointer transition-colors"
              >
                7 Hari Terakhir
              </button>
              <button
                type="button"
                onClick={() => applyPreset('thisMonth')}
                className="min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#132B52] text-slate-200 hover:bg-[#193768] border border-[#254578] cursor-pointer transition-colors"
              >
                Bulan Ini
              </button>
            </div>
          </div>

          {/* Shift Filter + Apply Filter CTA */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[#1E3A63]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-400 mr-1">
                Section Shift:
              </span>
              <button
                type="button"
                onClick={() => setDraftShiftFilter('all')}
                className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  draftShiftFilter === 'all'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'bg-[#132B52] text-slate-200 hover:bg-[#193768] border border-[#254578]'
                }`}
              >
                Semua Shift
              </button>
              {HK_SHIFTS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setDraftShiftFilter(s.key)}
                  className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    draftShiftFilter === s.key
                      ? 'bg-[#D4A853] text-[#081428]'
                      : 'bg-[#132B52] text-slate-200 hover:bg-[#193768] border border-[#254578]'
                  }`}
                >
                  {s.shortLabel}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleApplyFilter()}
              disabled={applyingFilter}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer shadow-sm disabled:opacity-60"
            >
              {applyingFilter ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Filter className="w-4 h-4" />
              )}
              <span>
                {applyingFilter
                  ? 'Memuat Laporan...'
                  : 'Terapkan Filter Laporan'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-[#1E3A63]">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Filter Area / Nama Petugas
              </label>
              <input
                type="search"
                value={keywordFilter}
                onChange={(e) => setKeywordFilter(e.target.value)}
                placeholder="Cari area (mis. Lobby) atau nama staf..."
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Urutkan (Sort By)
              </label>
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as
                      | 'date_asc'
                      | 'date_desc'
                      | 'area_asc'
                      | 'staff_asc'
                      | 'issues_desc'
                  )
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
              >
                <option value="date_asc">Tanggal Terlama → Terbaru</option>
                <option value="date_desc">Tanggal Terbaru → Terlama</option>
                <option value="area_asc">Nama Area (A–Z)</option>
                <option value="staff_asc">Nama Petugas (A–Z)</option>
                <option value="issues_desc">Temuan No Terbanyak</option>
              </select>
            </div>
          </div>

          {filterError && (
            <div className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {filterError}
            </div>
          )}
        </div>

        {/* Export Actions Bar (Locked until filter applied) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1E3A63]">
          <div className="text-xs">
            {isFilterReady && appliedFilter ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Filter aktif:{' '}
                  {appliedFilter.mode === 'single'
                    ? formatDateLongId(appliedFilter.singleDate)
                    : `${formatDateShortId(appliedFilter.startDate)} – ${formatDateShortId(appliedFilter.endDate)} (${activeDates.length} hari)`}{' '}
                  ·{' '}
                  {appliedFilter.shiftFilter === 'all'
                    ? 'Semua Shift'
                    : getHkShiftMeta(appliedFilter.shiftFilter).shortLabel}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  {!appliedFilter
                    ? 'Download & Print terkunci sebelum filter diterapkan.'
                    : 'Filter berubah — klik "Terapkan Filter Laporan" untuk mengaktifkan kembali.'}
                </span>
              </span>
            )}
          </div>

          <ReportExportActions
            buildExportPayload={buildExportPayload}
            disabled={!isFilterReady}
            disabledReason={exportLockReason}
            printLabel="Print Laporan"
            printJobTitle={`Laporan HK PA - ${appliedFilter ? (appliedFilter.mode === 'single' ? appliedFilter.singleDate : `${appliedFilter.startDate}_sd_${appliedFilter.endDate}`) : fallbackDate}`}
          />
        </div>
      </div>

      {/* Prompt Card when filter has not been applied yet */}
      {!appliedFilter ? (
        <div className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-8 sm:p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#132B52] border border-[#254578] flex items-center justify-center mx-auto">
            <CalendarRange className="w-6 h-6 text-[#E7C675]" />
          </div>
          <div className="max-w-lg mx-auto space-y-1.5">
            <h3 className="text-base font-bold text-white">
              Pilih Tanggal atau Rentang Tanggal Terlebih Dahulu
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Tentukan mode <strong className="text-white">Per Tanggal</strong>{' '}
              atau <strong className="text-white">Rentang Tanggal</strong> pada
              panel filter di atas, pilih shift yang diinginkan, lalu klik{' '}
              <strong className="text-[#E7C675]">Terapkan Filter Laporan</strong>{' '}
              untuk menampilkan laporan serta membuka tombol{' '}
              <strong className="text-white">
                Download PDF, Excel, Google Sheet, dan Print
              </strong>
              .
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => void handleApplyFilter()}
              disabled={applyingFilter}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {applyingFilter ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Filter className="w-4 h-4" />
              )}
              <span>Terapkan Filter Sekarang</span>
            </button>
          </div>
        </div>
      ) : (
        /* Crisp Executive Paper Report (Screen + @media print) */
        <div
          className={`bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-xl overflow-hidden print:shadow-none print:rounded-none print:border-0 transition-opacity ${
            isDirty ? 'opacity-80' : 'opacity-100'
          }`}
        >
          {isDirty && (
            <div className="print:hidden bg-amber-50 border-b border-amber-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
              <span className="font-medium">
                Pratinjau di bawah masih menampilkan filter sebelumnya. Klik{' '}
                <strong>Terapkan Filter Laporan</strong> untuk memperbarui data
                dan membuka Download / Print.
              </span>
              <button
                type="button"
                onClick={() => void handleApplyFilter()}
                disabled={applyingFilter}
                className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
              >
                Terapkan Filter
              </button>
            </div>
          )}

          {/* Letterhead Band */}
          <div className="bg-[#0B1B36] text-white px-5 py-4 sm:px-7 sm:py-5 border-b-4 border-[#D4A853] flex flex-wrap items-center justify-between gap-4 print:bg-[#0B1B36]">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-24 sm:w-28 h-10 rounded-lg bg-white overflow-hidden flex items-center justify-center shrink-0 border border-white/20">
                <img
                  src="/assets/aistudio/images_fb1ab1e8.jpeg"
                  alt="Aston Inn Mataram"
                  className="w-full h-full object-cover scale-[1.15]"
                />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-[0.18em] text-[#E7C675] uppercase">
                  Housekeeping Department · Aston Inn Mataram
                </p>
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                  {appliedFilter.mode === 'single'
                    ? 'Public Area (PA) Daily Inspection Report'
                    : 'Public Area (PA) Period Inspection Report'}
                </h1>
              </div>
            </div>

            <div className="text-left sm:text-right text-xs space-y-0.5 tabular-nums">
              <p className="font-semibold text-white">{rangeDateLabel}</p>
              <p className="text-slate-300">
                {appliedFilter.shiftFilter === 'all'
                  ? 'Rekap Section Pagi, Sore & Malam'
                  : getHkShiftMeta(appliedFilter.shiftFilter).windowLabel}
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-6">
            {/* Top KPI Overview Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Area Disubmit
                </p>
                <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                  {totalsAcrossVisible.totalSubmittedAreas}
                  <span className="text-sm font-medium text-slate-500">
                    {' '}
                    / {totalsAcrossVisible.totalTargetAreas}
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  Kelengkapan {totalsAcrossVisible.completionPct}%
                  {appliedFilter.mode === 'range'
                    ? ` · ${totalsAcrossVisible.dayCount} hari`
                    : ''}
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                <p className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wide">
                  Hasil Sesuai (Yes)
                </p>
                <p className="mt-1 text-xl font-bold text-emerald-800 tabular-nums">
                  {totalsAcrossVisible.totalYes}
                  <span className="text-sm font-medium text-emerald-600">
                    {' '}
                    item
                  </span>
                </p>
                <p className="text-[11px] text-emerald-700/80 mt-0.5">
                  Bersih & memenuhi standar
                </p>
              </div>

              <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5">
                <p className="text-[11px] font-semibold text-rose-700 uppercase tracking-wide">
                  Temuan / Perlu Tindak (No)
                </p>
                <p className="mt-1 text-xl font-bold text-rose-800 tabular-nums">
                  {totalsAcrossVisible.totalNo}
                  <span className="text-sm font-medium text-rose-600">
                    {' '}
                    item
                  </span>
                </p>
                <p className="text-[11px] text-rose-700/80 mt-0.5">
                  Lihat kolom catatan di tabel
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Approval HK Leader
                </p>
                <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                  {totalsAcrossVisible.approvedShifts}
                  <span className="text-sm font-medium text-slate-500">
                    {' '}
                    / {totalsAcrossVisible.shiftCount} Shift
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Status Done setelah di-Approve
                </p>
              </div>
            </div>

            {appliedFilter.mode === 'single' ? (
              <>
                {/* Single-Date Per-Shift Detailed Dossier (All Areas) */}
                {visibleShifts.map((sKey) => {
                  const sum = singleDateShiftSummaries[sKey];
                  const statusMeta = getHkStatusMeta(sum.status);
                  const pct =
                    sum.totalAreas > 0
                      ? Math.min(
                          100,
                          Math.round((sum.submittedCount / sum.totalAreas) * 100)
                        )
                      : 0;

                  return (
                    <section
                      key={sKey}
                      className="rounded-2xl border border-slate-200 overflow-hidden break-inside-avoid-page"
                    >
                      {/* Shift Header Banner */}
                      <div className="bg-slate-50 px-4 py-3.5 sm:px-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <h2 className="text-base font-bold text-slate-900">
                              {sum.shiftLabel}
                            </h2>
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}
                            >
                              {sum.status === 'approved' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Clock className="w-3.5 h-3.5" />
                              )}
                              <span>{statusMeta.label}</span>
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 tabular-nums">
                            {sum.submittedCount}/{sum.totalAreas} area disubmit (
                            {pct}%) ·{' '}
                            <span className="text-emerald-700 font-semibold">
                              {sum.yesCount} Yes
                            </span>{' '}
                            ·{' '}
                            <span className="text-rose-700 font-semibold">
                              {sum.noCount} No
                            </span>
                          </p>
                        </div>

                        {/* Leader Approval Stamp */}
                        <div className="text-left sm:text-right text-xs">
                          {sum.approval ? (
                            <div className="inline-flex flex-col sm:items-end gap-0.5 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800">
                                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                                <span>
                                  Approved by {sum.approval.approvedByName}
                                </span>
                              </span>
                              <span className="text-[11px] text-emerald-700 tabular-nums">
                                {sum.approval.approvedAtLabelWita}
                              </span>
                              {sum.approval.submittedAreaCount <
                                sum.approval.totalAreaCount && (
                                <span className="text-[11px] text-amber-800 font-semibold tabular-nums">
                                  {sum.approval.totalAreaCount -
                                    sum.approval.submittedAreaCount}{' '}
                                  area Pending / Tidak Tuntas
                                </span>
                              )}
                              {sum.approval.leaderNote && (
                                <span className="text-[11px] text-emerald-900 italic">
                                  &ldquo;{sum.approval.leaderNote}&rdquo;
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-slate-600">
                              <Clock className="w-3.5 h-3.5" />
                              <span>
                                {sum.status === 'pending_approval'
                                  ? 'Menunggu Approval HK Leader'
                                  : sum.submittedCount > 0
                                    ? `Menunggu Approval (${Math.max(0, sum.totalAreas - sum.submittedCount)} Pending / Tidak Tuntas)`
                                    : 'Belum dikerjakan (Pending / Tidak Tuntas)'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Staff Contributors Strip */}
                      <div className="px-4 py-2.5 sm:px-5 bg-white border-b border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                        <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                          <span>Pembuat Laporan & Jam Kerja:</span>
                        </span>
                        {sum.contributors.length > 0 ? (
                          sum.contributors.map((c) => (
                            <span
                              key={c.staffKey}
                              className="inline-flex items-center gap-1.5 text-slate-800 tabular-nums"
                            >
                              <strong className="font-semibold">
                                {c.staffName}
                              </strong>
                              <span className="text-slate-400">·</span>
                              <span>{c.areaCount} area</span>
                              <span className="text-slate-400">·</span>
                              <span className="font-mono text-[11px] text-slate-600">
                                {c.firstSubmittedTimeWita ===
                                c.lastSubmittedTimeWita
                                  ? c.lastSubmittedTimeWita
                                  : `${c.firstSubmittedTimeWita} – ${c.lastSubmittedTimeWita}`}
                              </span>
                            </span>
                          ))
                        ) : (
                          <span className="text-slate-400 italic">
                            Belum ada petugas yang melakukan submit pada shift
                            ini.
                          </span>
                        )}
                      </div>

                      {/* Detailed Area & Question Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-[#0E2242] text-white">
                              <th className="py-2.5 px-3 font-semibold w-10 text-center">
                                No
                              </th>
                              <th className="py-2.5 px-3 font-semibold min-w-[150px]">
                                Area Public
                              </th>
                              <th className="py-2.5 px-3 font-semibold min-w-[200px]">
                                Pertanyaan / Item Kerja
                              </th>
                              <th className="py-2.5 px-3 font-semibold w-20 text-center">
                                Hasil
                              </th>
                              <th className="py-2.5 px-3 font-semibold min-w-[140px]">
                                Catatan
                              </th>
                              <th className="py-2.5 px-3 font-semibold min-w-[140px]">
                                Petugas & Jam Kerja
                              </th>
                              <th className="py-2.5 px-3 font-semibold w-20 text-center">
                                Foto Bukti
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {areas.map((area) => {
                              const sub = singleDateSubmissionLookup.get(
                                `${sKey}__${area.id}`
                              );
                              const qList = getHkQuestionsForShift(area, sKey);
                              if (qList.length === 0 && !sub) return null;
                              return qList.map((q, qIdx) => {
                                const ans = sub?.answers?.[q.id];
                                return (
                                  <tr
                                    key={`${sKey}-${area.id}-${q.id}`}
                                    className={
                                      ans?.yesNo === 'no'
                                        ? 'bg-rose-50/40'
                                        : sub
                                          ? 'bg-white'
                                          : 'bg-slate-50/60'
                                    }
                                  >
                                    {qIdx === 0 && (
                                      <td
                                        rowSpan={qList.length}
                                        className="py-2.5 px-3 text-center font-bold text-slate-700 align-top border-r border-slate-100 tabular-nums"
                                      >
                                        {area.no}
                                      </td>
                                    )}
                                    {qIdx === 0 && (
                                      <td
                                        rowSpan={qList.length}
                                        className="py-2.5 px-3 font-bold text-slate-900 align-top border-r border-slate-100"
                                      >
                                        <div>{area.title}</div>
                                        <div className="mt-1">
                                          {sub ? (
                                            sum.approval ? (
                                              <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                                Approved
                                              </span>
                                            ) : (
                                              <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">
                                                Disubmit
                                              </span>
                                            )
                                          ) : (
                                            <span className="inline-block text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">
                                              Pending
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                    )}
                                    <td className="py-2.5 px-3 text-slate-800 font-medium align-top">
                                      {q.label}
                                    </td>
                                    <td className="py-2.5 px-3 text-center align-top">
                                      {isTextAnswer(q.type, ans) ? (
                                        <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 font-bold text-[10px]">
                                          ISIAN
                                        </span>
                                      ) : ans?.yesNo === 'yes' ? (
                                        <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                                          YES
                                        </span>
                                      ) : ans?.yesNo === 'no' ? (
                                        <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-bold text-[11px]">
                                          NO
                                        </span>
                                      ) : (
                                        <span className="text-slate-400">
                                          -
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-700 align-top">
                                      {isTextAnswer(q.type, ans) ? (
                                        <div className="space-y-0.5">
                                          <p className="font-medium text-slate-900 whitespace-pre-wrap break-words">
                                            {ans?.textValue || '-'}
                                          </p>
                                          {ans?.remark && (
                                            <p className="text-[11px] text-slate-500">
                                              Catatan: {ans.remark}
                                            </p>
                                          )}
                                        </div>
                                      ) : (
                                        ans?.remark || '-'
                                      )}
                                    </td>
                                    {qIdx === 0 && (
                                      <td
                                        rowSpan={qList.length}
                                        className="py-2.5 px-3 text-slate-700 align-top border-l border-slate-100"
                                      >
                                        {sub ? (
                                          <div className="space-y-0.5">
                                            <p className="font-semibold text-slate-900">
                                              {sub.staffName}
                                            </p>
                                            <p className="text-[11px] text-slate-500">
                                              {sub.staffDepartment}
                                            </p>
                                            <p className="text-[11px] font-mono text-slate-600 tabular-nums">
                                              {sub.submittedTimeWita}
                                            </p>
                                          </div>
                                        ) : (
                                          <span className="text-slate-400 italic">
                                            Belum disubmit
                                          </span>
                                        )}
                                      </td>
                                    )}
                                    <td className="py-2 px-3 text-center align-middle">
                                      <HkPhotoThumb
                                        photoId={ans?.photoId}
                                        driveFileId={ans?.driveFileId}
                                        driveUrl={ans?.driveUrl}
                                        alt={`${area.title} - ${q.label}`}
                                        className="w-14 h-14 rounded-lg object-cover border border-slate-200 mx-auto"
                                        onPreview={(src, caption) =>
                                          setPreviewPhoto({ src, caption })
                                        }
                                      />
                                    </td>
                                  </tr>
                                );
                              });
                            })}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  );
                })}

                {/* Official Signature Footer Block (Single Date) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 text-xs">
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <p className="font-bold text-slate-700 uppercase tracking-wide text-[11px]">
                      Disubmit Oleh (Public Area Attendant / Team HK)
                    </p>
                    {visibleShifts.map((sKey) => {
                      const sum = singleDateShiftSummaries[sKey];
                      return (
                        <p key={sKey} className="text-slate-700">
                          <span className="font-semibold">
                            {sum.shiftShortLabel}:
                          </span>{' '}
                          {sum.contributors.length > 0
                            ? sum.contributors
                                .map(
                                  (c) =>
                                    `${c.staffName} (${c.lastSubmittedTimeWita})`
                                )
                                .join(', ')
                            : '-'}
                        </p>
                      );
                    })}
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <p className="font-bold text-slate-700 uppercase tracking-wide text-[11px]">
                      Disetujui Oleh (Housekeeping Leader Approver)
                    </p>
                    {visibleShifts.map((sKey) => {
                      const sum = singleDateShiftSummaries[sKey];
                      return (
                        <p key={sKey} className="text-slate-700">
                          <span className="font-semibold">
                            {sum.shiftShortLabel}:
                          </span>{' '}
                          {sum.approval ? (
                            <span className="text-emerald-800 font-semibold">
                              Approved oleh {sum.approval.approvedByName} (
                              {sum.approval.approvedTimeWita})
                              {sum.approval.submittedAreaCount <
                              sum.approval.totalAreaCount
                                ? ` · ${sum.approval.totalAreaCount - sum.approval.submittedAreaCount} Pending`
                                : ''}
                            </span>
                          ) : (
                            <span className="text-slate-500">
                              {sum.status === 'pending_approval'
                                ? 'Pending Approval Leader'
                                : sum.submittedCount > 0
                                  ? `Menunggu Approval (${Math.max(0, sum.totalAreas - sum.submittedCount)} Pending / Tidak Tuntas)`
                                  : 'Pending / Tidak Tuntas'}
                            </span>
                          )}
                        </p>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              /* Date Range View: Rekapitulasi Harian Table + Submitted Checklists Grouped by Tanggal & Shift */
              <>
                <section className="rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="bg-slate-50 px-4 py-3 sm:px-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">
                      Rekapitulasi Harian per Tanggal & Section Shift
                    </h2>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {orderedShiftSummaryEntries.length} baris rekap
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#0E2242] text-white">
                          <th className="py-2.5 px-3 font-semibold min-w-[125px]">
                            Tanggal
                          </th>
                          <th className="py-2.5 px-3 font-semibold min-w-[140px]">
                            Section Shift
                          </th>
                          <th className="py-2.5 px-3 font-semibold w-28 text-center">
                            Area Disubmit
                          </th>
                          <th className="py-2.5 px-3 font-semibold w-16 text-center">
                            Yes
                          </th>
                          <th className="py-2.5 px-3 font-semibold w-16 text-center">
                            No
                          </th>
                          <th className="py-2.5 px-3 font-semibold min-w-[130px]">
                            Status
                          </th>
                          <th className="py-2.5 px-3 font-semibold min-w-[180px]">
                            Petugas Pelaksana
                          </th>
                          <th className="py-2.5 px-3 font-semibold min-w-[180px]">
                            Approval HK Leader
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {orderedShiftSummaryEntries.map((sum) => {
                          const statusMeta = getHkStatusMeta(sum.status);
                          return (
                            <tr
                              key={`${sum.reportDate}__${sum.shift}`}
                              className={
                                sum.submittedCount > 0
                                  ? 'bg-white'
                                  : 'bg-slate-50/70'
                              }
                            >
                              <td className="py-2.5 px-3 font-semibold text-slate-900 tabular-nums">
                                {formatDateShortId(sum.reportDate)}
                              </td>
                              <td className="py-2.5 px-3 text-slate-800 font-medium">
                                {sum.shiftLabel}
                              </td>
                              <td className="py-2.5 px-3 text-center tabular-nums font-semibold text-slate-800">
                                {sum.submittedCount}/{sum.totalAreas}
                              </td>
                              <td className="py-2.5 px-3 text-center tabular-nums font-bold text-emerald-700">
                                {sum.yesCount}
                              </td>
                              <td className="py-2.5 px-3 text-center tabular-nums font-bold text-rose-700">
                                {sum.noCount}
                              </td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}
                                >
                                  {statusMeta.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-slate-700">
                                {sum.contributors.length > 0 ? (
                                  sum.contributors
                                    .map(
                                      (c) =>
                                        `${c.staffName} (${c.areaCount} area)`
                                    )
                                    .join(', ')
                                ) : (
                                  <span className="text-slate-400 italic">
                                    -
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-700">
                                {sum.approval ? (
                                  <span className="text-emerald-800 font-semibold">
                                    {sum.approval.approvedByName} (
                                    {sum.approval.approvedTimeWita})
                                  </span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Detailed Submitted Checklists Within Range */}
                {groupedRangeSubmissions.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-1.5">
                    <p className="text-sm font-bold text-slate-700">
                      Belum Ada Checklist PA yang Disubmit pada Rentang Tanggal
                      Ini
                    </p>
                    <p className="text-xs text-slate-500">
                      Rentang {formatDateShortId(appliedFilter.startDate)} s/d{' '}
                      {formatDateShortId(appliedFilter.endDate)} belum memiliki
                      area yang disubmit pada shift terpilih.
                    </p>
                  </div>
                ) : (
                  groupedRangeSubmissions.map((group) => {
                    const statusMeta = getHkStatusMeta(group.summary.status);
                    return (
                      <section
                        key={group.key}
                        className="rounded-2xl border border-slate-200 overflow-hidden break-inside-avoid-page"
                      >
                        <div className="bg-slate-50 px-4 py-3.5 sm:px-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <h2 className="text-base font-bold text-slate-900">
                                {formatDateLongId(group.reportDate)} ·{' '}
                                {group.summary.shiftLabel}
                              </h2>
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}
                              >
                                {group.summary.status === 'approved' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5" />
                                )}
                                <span>{statusMeta.label}</span>
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 tabular-nums">
                              {group.summary.submittedCount}/
                              {group.summary.totalAreas} area disubmit ·{' '}
                              <span className="text-emerald-700 font-semibold">
                                {group.summary.yesCount} Yes
                              </span>{' '}
                              ·{' '}
                              <span className="text-rose-700 font-semibold">
                                {group.summary.noCount} No
                              </span>
                            </p>
                          </div>

                          <div className="text-left sm:text-right text-xs">
                            {group.summary.approval ? (
                              <div className="inline-flex flex-col sm:items-end gap-0.5 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800">
                                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                                  <span>
                                    Approved by{' '}
                                    {group.summary.approval.approvedByName}
                                  </span>
                                </span>
                                <span className="text-[11px] text-emerald-700 tabular-nums">
                                  {group.summary.approval.approvedAtLabelWita}
                                </span>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-xl px-3 py-1.5 text-slate-600">
                                <Clock className="w-3.5 h-3.5" />
                                <span>
                                  {group.summary.status === 'pending_approval'
                                    ? 'Menunggu Approval HK Leader'
                                    : group.summary.submittedCount > 0
                                      ? `Menunggu Approval (${Math.max(0, group.summary.totalAreas - group.summary.submittedCount)} Pending)`
                                      : 'Pending / Tidak Tuntas'}
                                </span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-[#0E2242] text-white">
                                <th className="py-2.5 px-3 font-semibold w-10 text-center">
                                  No
                                </th>
                                <th className="py-2.5 px-3 font-semibold min-w-[150px]">
                                  Area Public
                                </th>
                                <th className="py-2.5 px-3 font-semibold min-w-[200px]">
                                  Pertanyaan / Item Kerja
                                </th>
                                <th className="py-2.5 px-3 font-semibold w-20 text-center">
                                  Hasil
                                </th>
                                <th className="py-2.5 px-3 font-semibold min-w-[140px]">
                                  Catatan
                                </th>
                                <th className="py-2.5 px-3 font-semibold min-w-[140px]">
                                  Petugas & Jam Kerja
                                </th>
                                <th className="py-2.5 px-3 font-semibold w-20 text-center">
                                  Foto Bukti
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {group.items.map((sub) => {
                                const area = areaById.get(sub.areaId);
                                const areaNo = area?.no ?? sub.areaNoSnapshot;
                                const areaTitle =
                                  area?.title ?? sub.areaTitleSnapshot;
                                const qList = getOrderedQuestionsForSubmission(
                                  area,
                                  sub
                                );
                                return qList.map((q, qIdx) => {
                                  const ans = sub.answers?.[q.id];
                                  return (
                                    <tr
                                      key={`${sub.id}-${q.id}`}
                                      className={
                                        ans?.yesNo === 'no'
                                          ? 'bg-rose-50/40'
                                          : 'bg-white'
                                      }
                                    >
                                      {qIdx === 0 && (
                                        <td
                                          rowSpan={qList.length}
                                          className="py-2.5 px-3 text-center font-bold text-slate-700 align-top border-r border-slate-100 tabular-nums"
                                        >
                                          {areaNo}
                                        </td>
                                      )}
                                      {qIdx === 0 && (
                                        <td
                                          rowSpan={qList.length}
                                          className="py-2.5 px-3 font-bold text-slate-900 align-top border-r border-slate-100"
                                        >
                                          <div>{areaTitle}</div>
                                          <div className="mt-1">
                                            {group.summary.approval ? (
                                              <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                                Approved
                                              </span>
                                            ) : (
                                              <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">
                                                Disubmit
                                              </span>
                                            )}
                                          </div>
                                        </td>
                                      )}
                                      <td className="py-2.5 px-3 text-slate-800 font-medium align-top">
                                        {q.label}
                                      </td>
                                      <td className="py-2.5 px-3 text-center align-top">
                                        {isTextAnswer(q.type, ans) ? (
                                          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 font-bold text-[10px]">
                                            ISIAN
                                          </span>
                                        ) : ans?.yesNo === 'yes' ? (
                                          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                                            YES
                                          </span>
                                        ) : ans?.yesNo === 'no' ? (
                                          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-bold text-[11px]">
                                            NO
                                          </span>
                                        ) : (
                                          <span className="text-slate-400">
                                            -
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 text-slate-700 align-top">
                                        {isTextAnswer(q.type, ans) ? (
                                          <div className="space-y-0.5">
                                            <p className="font-medium text-slate-900 whitespace-pre-wrap break-words">
                                              {ans?.textValue || '-'}
                                            </p>
                                            {ans?.remark && (
                                              <p className="text-[11px] text-slate-500">
                                                Catatan: {ans.remark}
                                              </p>
                                            )}
                                          </div>
                                        ) : (
                                          ans?.remark || '-'
                                        )}
                                      </td>
                                      {qIdx === 0 && (
                                        <td
                                          rowSpan={qList.length}
                                          className="py-2.5 px-3 text-slate-700 align-top border-l border-slate-100"
                                        >
                                          <div className="space-y-0.5">
                                            <p className="font-semibold text-slate-900">
                                              {sub.staffName}
                                            </p>
                                            <p className="text-[11px] text-slate-500">
                                              {sub.staffDepartment}
                                            </p>
                                            <p className="text-[11px] font-mono text-slate-600 tabular-nums">
                                              {sub.submittedTimeWita}
                                            </p>
                                          </div>
                                        </td>
                                      )}
                                      <td className="py-2 px-3 text-center align-middle">
                                        <HkPhotoThumb
                                          photoId={ans?.photoId}
                                          driveFileId={ans?.driveFileId}
                                          driveUrl={ans?.driveUrl}
                                          alt={`${areaTitle} - ${q.label}`}
                                          className="w-14 h-14 rounded-lg object-cover border border-slate-200 mx-auto"
                                          onPreview={(src, caption) =>
                                            setPreviewPhoto({ src, caption })
                                          }
                                        />
                                      </td>
                                    </tr>
                                  );
                                });
                              })}
                            </tbody>
                          </table>
                        </div>
                      </section>
                    );
                  })
                )}

                {/* Official Signature Footer Block (Date Range) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 text-xs">
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <p className="font-bold text-slate-700 uppercase tracking-wide text-[11px]">
                      Pelaksana Dalam Periode (Public Area Team HK)
                    </p>
                    {rangeSignatures.staff.length > 0 ? (
                      <ul className="space-y-1 text-slate-700">
                        {rangeSignatures.staff.map((st) => (
                          <li key={st.staffName}>
                            <strong>{st.staffName}</strong> · {st.count} area
                            disubmit (terakhir {st.lastTime})
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-400 italic">-</p>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <p className="font-bold text-slate-700 uppercase tracking-wide text-[11px]">
                      Approver Dalam Periode (Housekeeping Leader)
                    </p>
                    {rangeSignatures.leaders.length > 0 ? (
                      <ul className="space-y-1 text-emerald-800 font-semibold">
                        {rangeSignatures.leaders.map((ld) => (
                          <li key={ld.leaderName}>
                            {ld.leaderName} · {ld.shiftCount} shift approved
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-500">
                        Belum ada shift yang di-approve pada rentang ini.
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Photo Lightbox Modal */}
      {previewPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau Foto Bukti HK PA"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 print:hidden"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="max-w-3xl w-full bg-[#0E2242] border border-[#254578] rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#1E3A63] flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-white truncate">
                {previewPhoto.caption}
              </p>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                aria-label="Tutup foto"
                className="w-8 h-8 rounded-lg bg-[#132B52] text-slate-200 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-[#081428] flex items-center justify-center max-h-[78vh]">
              <img
                src={previewPhoto.src}
                alt={previewPhoto.caption}
                className="max-h-[72vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
