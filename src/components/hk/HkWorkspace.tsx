import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BedDouble,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Edit3,
  FileSpreadsheet,
  History as HistoryIcon,
  Image as ImageIcon,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { ReportDatePicker } from '../common/ReportDatePicker';
import {
  formatHkQuestionShiftsLabel,
  getHkAreasForShift,
  getHkPhotoModeShortLabel,
  getHkQuestionsForShift,
  getHkShiftMeta,
  HK_PA_PHOTO_MODE_OPTIONS,
  HK_PA_QUESTION_TYPE_OPTIONS,
  HK_SHIFT_KEYS,
  HK_SHIFTS,
  isHkAllShiftsSelected,
  isHkPhotoModeRequiredFlag,
  normalizeHkPaPhotoMode,
  normalizeHkPaQuestionShifts,
  normalizeHkPaQuestionType,
  resolveHkPhotoRequirement,
  type HkPaAreaTemplate,
  type HkPaPhotoMode,
  type HkPaQuestionType,
  type HkShiftKey,
} from '../../data/hkPaTemplate';
import type { AuthUserSession } from '../../services/authClient';
import {
  approveHkPaShift,
  compressHkPhotoToDataUrl,
  createHkPaArea,
  createHkPaQuestion,
  deleteHkPaArea,
  deleteHkPaQuestion,
  deleteHkPaSubmission,
  fetchHkState,
  moveHkPaQuestion,
  moveHkPaShiftDate,
  pullHkFromSheets,
  reopenHkPaShift,
  submitHkPaArea,
  syncHkSheetsNow,
  testHkSheetsConnection,
  updateHkPaArea,
  updateHkPaQuestion,
  updateHkSheetsConfig,
  updateHkShiftSchedule,
  type HkAnswerDraft,
  type HkPaAreaSubmission,
  type HkShiftSchedule,
  type HkShiftSummary,
  type HkSnapshot,
} from '../../services/hkClient';
import type { SupportedLocale } from '../../types/fleet';
import { getHkStatusMeta, HkReportPrintView } from './HkReportPrintView';
import { HkPhotoThumb } from './HkPhotoThumb';
import { HkRoomInspectionPanel } from './HkRoomInspectionPanel';

export type HkSubTab = 'pa' | 'room' | 'leader' | 'report' | 'settings';
type HkMainTab = 'pa' | 'room' | 'report' | 'approval' | 'settings';
type ApprovalFilter = 'all' | 'pa' | 'room';
type ReportSource = 'pa' | 'room';

interface HkWorkspaceProps {
  user: AuthUserSession | null;
  locale?: SupportedLocale;
  requestedSubTab?: {
    tab: HkSubTab;
    nonce: number;
  } | null;
}

type PaAreaFilter = 'all' | 'pending' | 'done' | 'issues';

function detectDefaultShiftByWita(): HkShiftKey {
  const witaMs = Date.now() + 8 * 60 * 60 * 1000;
  const hour = new Date(witaMs).getUTCHours();
  if (hour >= 7 && hour < 15) return 'pagi';
  if (hour >= 15 && hour < 23) return 'sore';
  return 'malam';
}

const DEFAULT_SHIFT_SCHEDULE_UI: HkShiftSchedule = {
  pagi: { start: '07:00', end: '15:00' },
  sore: { start: '15:00', end: '23:00' },
  malam: { start: '23:00', end: '07:00' },
};

function computeShiftCutoffPreview(
  start: string,
  end: string
): { cutoffLabel: string; isOvernight: boolean } {
  const sm = start.match(/^(\d{2}):(\d{2})$/);
  const em = end.match(/^(\d{2}):(\d{2})$/);
  if (!sm || !em) return { cutoffLabel: '-', isOvernight: false };
  const startMin = Number(sm[1]) * 60 + Number(sm[2]);
  const endMin = Number(em[1]) * 60 + Number(em[2]);
  const isOvernight = endMin <= startMin;
  const cutoffTotal = (endMin + 60) % 1440;
  const cHh = String(Math.floor(cutoffTotal / 60)).padStart(2, '0');
  const cMm = String(cutoffTotal % 60).padStart(2, '0');
  const cutoffNextDay = isOvernight || endMin + 60 >= 1440;
  return {
    cutoffLabel: cutoffNextDay ? `${cHh}:${cMm} WITA (+1 hari)` : `${cHh}:${cMm} WITA`,
    isOvernight,
  };
}

function getPreviousDateStr(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function toggleShiftSelection(
  current: HkShiftKey[],
  target: HkShiftKey
): HkShiftKey[] {
  const normalized = normalizeHkPaQuestionShifts(current);
  // When "Semua" (all 3 shifts) is active, clicking a single shift switches
  // straight to that shift instead of unchecking it into the other two.
  if (isHkAllShiftsSelected(normalized)) {
    return [target];
  }
  const exists = normalized.includes(target);
  if (exists && normalized.length <= 1) {
    return normalized;
  }
  const next = exists
    ? normalized.filter((k) => k !== target)
    : [...normalized, target];
  return HK_SHIFT_KEYS.filter((k) => next.includes(k));
}

function isSameHkShifts(
  a?: HkShiftKey[],
  b?: HkShiftKey[]
): boolean {
  const na = normalizeHkPaQuestionShifts(a);
  const nb = normalizeHkPaQuestionShifts(b);
  return na.length === nb.length && na.every((k, i) => k === nb[i]);
}

export const HkWorkspace: React.FC<HkWorkspaceProps> = ({
  user,
  requestedSubTab,
}) => {
  const isOwner = Boolean(user?.isOwner);
  const perms = useMemo(() => new Set(user?.permissions ?? []), [user?.permissions]);
  const canPa = isOwner || perms.has('hk-pa') || perms.has('hk-leader') || perms.has('hk-settings');
  const canLeader = isOwner || perms.has('hk-leader');
  const canRoom =
    isOwner ||
    perms.has('hk-room') ||
    perms.has('hk-room-leader') ||
    perms.has('hk-settings');
  const canRoomLeader = isOwner || perms.has('hk-room-leader');
  const canAnyApproval = canLeader || canRoomLeader;
  const canSettings = isOwner || perms.has('hk-settings');

  const availableTabs = useMemo(() => {
    const list: Array<{ id: HkMainTab; label: string }> = [];
    if (canPa) {
      list.push({ id: 'pa', label: 'PA · Public Area' });
    }
    if (canRoom) {
      list.push({ id: 'room', label: 'Room Inspection' });
    }
    if (canPa || canRoom) {
      list.push({ id: 'report', label: 'Report' });
    }
    if (canAnyApproval) {
      list.push({ id: 'approval', label: 'Approval' });
    }
    if (canSettings) {
      list.push({ id: 'settings', label: 'Pengaturan' });
    }
    return list;
  }, [canAnyApproval, canPa, canRoom, canSettings]);

  const [activeSubTab, setActiveSubTab] = useState<HkMainTab>(() =>
    canPa ? 'pa' : canRoom ? 'room' : canAnyApproval ? 'approval' : 'settings'
  );
  const [reportSource, setReportSource] = useState<ReportSource>(() =>
    canPa ? 'pa' : 'room'
  );
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>('all');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [activeShift, setActiveShift] = useState<HkShiftKey>(() =>
    detectDefaultShiftByWita()
  );
  const [snapshot, setSnapshot] = useState<HkSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // PA Checklist interactive state
  const [areaFilter, setAreaFilter] = useState<PaAreaFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedAreaId, setExpandedAreaId] = useState<string | null>(null);
  const [draftsByKey, setDraftsByKey] = useState<
    Record<string, Record<string, HkAnswerDraft>>
  >({});
  const [submittingAreaKey, setSubmittingAreaKey] = useState<string | null>(
    null
  );
  const [deletingSubId, setDeletingSubId] = useState<string | null>(null);
  const [areaSubmitErrors, setAreaSubmitErrors] = useState<
    Record<string, string>
  >({});

  // Leader Approval state
  const [leaderNoteInput, setLeaderNoteInput] = useState<string>('');
  const [approvalTargetDate, setApprovalTargetDate] = useState<string>('');
  const [approvingKey, setApprovingKey] = useState<string | null>(null);
  const [reopeningKey, setReopeningKey] = useState<string | null>(null);
  const [movingDateKey, setMovingDateKey] = useState<string | null>(null);
  const [leaderInspectAreaId, setLeaderInspectAreaId] = useState<string | null>(
    null
  );

  // Lightbox preview for photos in Checklist & Leader view
  const [previewPhoto, setPreviewPhoto] = useState<{
    src: string;
    caption: string;
  } | null>(null);

  // Settings CRUD state
  const [newAreaTitle, setNewAreaTitle] = useState<string>('');
  const [newAreaQuestion, setNewAreaQuestion] = useState<string>('');
  const [addingArea, setAddingArea] = useState<boolean>(false);
  const [editingAreaId, setEditingAreaId] = useState<string | null>(null);
  const [editAreaTitleInput, setEditAreaTitleInput] = useState<string>('');
  const [confirmDeleteAreaId, setConfirmDeleteAreaId] = useState<string | null>(
    null
  );
  const [newQuestionByArea, setNewQuestionByArea] = useState<
    Record<string, string>
  >({});
  const [newQuestionTypeByArea, setNewQuestionTypeByArea] = useState<
    Record<string, HkPaQuestionType>
  >({});
  const [newQuestionRequiredByArea, setNewQuestionRequiredByArea] = useState<
    Record<string, boolean>
  >({});
  const [newQuestionPhotoModeByArea, setNewQuestionPhotoModeByArea] = useState<
    Record<string, HkPaPhotoMode>
  >({});
  const [newQuestionShiftsByArea, setNewQuestionShiftsByArea] = useState<
    Record<string, HkShiftKey[]>
  >({});
  const [editingQuestion, setEditingQuestion] = useState<{
    areaId: string;
    questionId: string;
    label: string;
    type: HkPaQuestionType;
    required: boolean;
    photoRequired: boolean;
    photoMode: HkPaPhotoMode;
    shifts: HkShiftKey[];
  } | null>(null);
  const [settingsBusyId, setSettingsBusyId] = useState<string | null>(null);
  const [settingsExpandedAreaId, setSettingsExpandedAreaId] = useState<
    string | null
  >(null);

  // Google Spreadsheet Sync state
  const [sheetsEnabled, setSheetsEnabled] = useState<boolean>(false);
  const [sheetsUrl, setSheetsUrl] = useState<string>('');
  const [sheetsSecretInput, setSheetsSecretInput] = useState<string>('');
  const [sheetsClearSecret, setSheetsClearSecret] = useState<boolean>(false);
  const [savingSheets, setSavingSheets] = useState<boolean>(false);
  const [testingSheets, setTestingSheets] = useState<boolean>(false);
  const [syncingSheets, setSyncingSheets] = useState<boolean>(false);
  const [pullingSheets, setPullingSheets] = useState<boolean>(false);

  // Shift schedule settings state
  const [shiftScheduleDraft, setShiftScheduleDraft] = useState<HkShiftSchedule>(
    DEFAULT_SHIFT_SCHEDULE_UI
  );
  const [savingShiftSchedule, setSavingShiftSchedule] = useState<boolean>(false);

  const syncSheetsStateFromSnapshot = useCallback((snap: HkSnapshot) => {
    if (snap.sheetsSync) {
      setSheetsEnabled(Boolean(snap.sheetsSync.enabled));
      setSheetsUrl(snap.sheetsSync.scriptUrl || '');
    }
    if (snap.shiftSchedule) {
      setShiftScheduleDraft({
        pagi: { ...snap.shiftSchedule.pagi },
        sore: { ...snap.shiftSchedule.sore },
        malam: { ...snap.shiftSchedule.malam },
      });
    }
  }, []);

  useEffect(() => {
    if (!requestedSubTab) return;
    if (requestedSubTab.tab === 'room') {
      if (canRoom) setActiveSubTab('room');
      return;
    }
    if (requestedSubTab.tab === 'leader') {
      if (canAnyApproval) {
        setActiveSubTab('approval');
        if (canLeader && !canRoomLeader) setApprovalFilter('pa');
        else if (!canLeader && canRoomLeader) setApprovalFilter('room');
        else setApprovalFilter('all');
      }
      return;
    }
    if (requestedSubTab.tab === 'report') {
      if (canPa || canRoom) {
        setActiveSubTab('report');
        setReportSource(canPa ? 'pa' : 'room');
      }
      return;
    }
    if (requestedSubTab.tab === 'settings') {
      if (canSettings) {
        setActiveSubTab('settings');
      }
      return;
    }
    if (canPa) {
      setActiveSubTab('pa');
    }
  }, [canAnyApproval, canLeader, canPa, canRoom, canRoomLeader, canSettings, requestedSubTab]);

  useEffect(() => {
    if (!availableTabs.some((t) => t.id === activeSubTab) && availableTabs[0]) {
      setActiveSubTab(availableTabs[0].id);
    }
  }, [activeSubTab, availableTabs]);

  const loadState = useCallback(
    async (dateOverride?: string, silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const data = await fetchHkState(dateOverride);
        setSnapshot(data);
        syncSheetsStateFromSnapshot(data);
        setSelectedDate(data.selectedDate);
        if (!dateOverride && data.defaultShift) {
          setActiveShift(data.defaultShift);
        }
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat data HK Public Area.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [syncSheetsStateFromSnapshot]
  );

  const handleSaveShiftSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingShiftSchedule(true);
    setError(null);
    setNotice(null);
    try {
      const res = await updateHkShiftSchedule(shiftScheduleDraft);
      setSnapshot(res.state);
      syncSheetsStateFromSnapshot(res.state);
      setNotice(
        'Jam shift HK PA berhasil disimpan. Batas edit & jadwal notifikasi otomatis mengikuti jam baru (+1 jam setelah selesai).'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan jam shift HK PA.'
      );
    } finally {
      setSavingShiftSchedule(false);
    }
  };

  useEffect(() => {
    void loadState(undefined, false);
  }, [loadState]);

  const currentActorKey = useMemo(() => {
    if (!user) return '';
    if (user.username?.trim()) return `staff:${user.username.trim().toLowerCase()}`;
    return `staff:${(user.email || '').trim().toLowerCase()}`;
  }, [user]);

  const effectiveDate = snapshot?.selectedDate || selectedDate || '';
  const prevEffectiveDate = useMemo(
    () => getPreviousDateStr(effectiveDate),
    [effectiveDate]
  );
  useEffect(() => {
    setApprovalTargetDate(effectiveDate);
  }, [effectiveDate, activeShift]);
  const areas = useMemo(() => snapshot?.areas ?? [], [snapshot?.areas]);
  const areasForActiveShift = useMemo(
    () => getHkAreasForShift(areas, activeShift),
    [areas, activeShift]
  );
  const currentShiftSummary: HkShiftSummary | null =
    snapshot?.shiftSummaries?.[activeShift] ?? null;

  const submissionMapForShift = useMemo(() => {
    const map = new Map<string, HkPaAreaSubmission>();
    if (!snapshot) return map;
    for (const sub of snapshot.submissions) {
      if (sub.reportDate === effectiveDate && sub.shift === activeShift) {
        map.set(sub.areaId, sub);
      }
    }
    return map;
  }, [activeShift, effectiveDate, snapshot]);

  const leaderAreasForShift = useMemo(
    () =>
      areas.filter(
        (area) =>
          getHkQuestionsForShift(area, activeShift).length > 0 ||
          submissionMapForShift.has(area.id)
      ),
    [areas, activeShift, submissionMapForShift]
  );

  const pendingLeaderCount = useMemo(() => {
    if (!snapshot) return 0;
    return snapshot.recentPendingShifts.filter(
      (s) => s.status === 'pending_approval' || s.status === 'in_progress'
    ).length;
  }, [snapshot]);

  const paDatesWithData = useMemo(() => {
    if (!snapshot) return {};
    if (snapshot.paDatesWithData && Object.keys(snapshot.paDatesWithData).length > 0) {
      return snapshot.paDatesWithData;
    }
    const map: Record<string, number> = {};
    for (const s of snapshot.reportSubmissions) {
      if (s.reportDate) map[s.reportDate] = (map[s.reportDate] ?? 0) + 1;
    }
    for (const item of snapshot.recentPendingShifts) {
      if (item.reportDate && !map[item.reportDate]) {
        map[item.reportDate] = Math.max(1, item.submittedCount);
      }
    }
    return map;
  }, [snapshot]);

  const getDraftForArea = useCallback(
    (area: HkPaAreaTemplate): Record<string, HkAnswerDraft> => {
      const key = `${effectiveDate}__${activeShift}__${area.id}`;
      const existingDraft = draftsByKey[key];
      const existingSub = submissionMapForShift.get(area.id);
      const result: Record<string, HkAnswerDraft> = {};

      const shiftQuestions = getHkQuestionsForShift(area, activeShift);
      for (const q of shiftQuestions) {
        if (existingDraft && existingDraft[q.id]) {
          result[q.id] = existingDraft[q.id];
        } else if (existingSub?.answers?.[q.id]) {
          const saved = existingSub.answers[q.id];
          result[q.id] = {
            yesNo: saved.yesNo ?? null,
            textValue: saved.textValue || '',
            remark: saved.remark || '',
            photoId: saved.photoId,
            photoFileName: saved.photoFileName,
          };
        } else {
          result[q.id] = {
            yesNo: null,
            textValue: '',
            remark: '',
          };
        }
      }
      return result;
    },
    [activeShift, draftsByKey, effectiveDate, submissionMapForShift]
  );

  const updateQuestionDraft = useCallback(
    (
      area: HkPaAreaTemplate,
      questionId: string,
      patch: Partial<HkAnswerDraft>
    ) => {
      const key = `${effectiveDate}__${activeShift}__${area.id}`;
      setDraftsByKey((prev) => {
        const baseAreaDraft = prev[key] || getDraftForArea(area);
        return {
          ...prev,
          [key]: {
            ...baseAreaDraft,
            [questionId]: {
              ...(baseAreaDraft[questionId] || {
                yesNo: null,
                textValue: '',
                remark: '',
              }),
              ...patch,
            },
          },
        };
      });
      setAreaSubmitErrors((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    },
    [activeShift, effectiveDate, getDraftForArea]
  );

  const handlePhotoUploadForQuestion = async (
    area: HkPaAreaTemplate,
    questionId: string,
    fileList: FileList | null
  ) => {
    const file = fileList?.[0];
    if (!file) return;
    const key = `${effectiveDate}__${activeShift}__${area.id}`;
    try {
      const dataUrl = await compressHkPhotoToDataUrl(file);
      updateQuestionDraft(area, questionId, {
        photoDataUrl: dataUrl,
        photoFileName: file.name,
      });
    } catch (err) {
      setAreaSubmitErrors((prev) => ({
        ...prev,
        [key]:
          err instanceof Error
            ? err.message
            : 'Gagal memproses foto yang dipilih.',
      }));
    }
  };

  const handleSubmitArea = async (area: HkPaAreaTemplate) => {
    if (!effectiveDate) return;
    const key = `${effectiveDate}__${activeShift}__${area.id}`;
    const draft = getDraftForArea(area);

    const payloadAnswers: Record<
      string,
      {
        yesNo?: 'yes' | 'no' | null;
        textValue?: string;
        remark?: string;
        photoDataUrl?: string;
        photoId?: string;
        photoFileName?: string;
      }
    > = {};

    const shiftQuestions = getHkQuestionsForShift(area, activeShift);
    if (shiftQuestions.length === 0) {
      setAreaSubmitErrors((prev) => ({
        ...prev,
        [key]: `Area ini tidak memiliki pertanyaan untuk ${getHkShiftMeta(activeShift).label}.`,
      }));
      return;
    }

    for (const q of shiftQuestions) {
      const entry = draft[q.id];
      const qType = normalizeHkPaQuestionType(q.type);
      if (qType === 'text') {
        const cleanText = (entry?.textValue || '').trim();
        if (q.required !== false && !cleanText) {
          setAreaSubmitErrors((prev) => ({
            ...prev,
            [key]: `Jawaban wajib diisi pada item "${q.label}".`,
          }));
          return;
        }
      } else if (!entry || (entry.yesNo !== 'yes' && entry.yesNo !== 'no')) {
        setAreaSubmitErrors((prev) => ({
          ...prev,
          [key]: `Pilih Yes atau No pada item "${q.label}".`,
        }));
        return;
      }
      const photoRule = resolveHkPhotoRequirement(
        q,
        qType === 'yes_no' ? entry?.yesNo : null
      );
      const hasPhoto = Boolean(entry?.photoDataUrl || entry?.photoId);
      if (!photoRule.disabled && photoRule.required && !hasPhoto) {
        setAreaSubmitErrors((prev) => ({
          ...prev,
          [key]: `Foto bukti wajib diunggah pada item "${q.label}".`,
        }));
        return;
      }
      payloadAnswers[q.id] = {
        yesNo: qType === 'yes_no' ? entry.yesNo : null,
        ...(qType === 'text' && (entry?.textValue || '').trim()
          ? { textValue: (entry?.textValue || '').trim() }
          : {}),
        ...(entry?.remark.trim() ? { remark: entry.remark.trim() } : {}),
        ...(!photoRule.disabled && entry?.photoDataUrl
          ? { photoDataUrl: entry.photoDataUrl }
          : {}),
        ...(!photoRule.disabled && entry?.photoId && !entry?.photoDataUrl
          ? { photoId: entry.photoId }
          : {}),
        ...(!photoRule.disabled && entry?.photoFileName
          ? { photoFileName: entry.photoFileName }
          : {}),
      };
    }

    setSubmittingAreaKey(key);
    setAreaSubmitErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setNotice(null);

    try {
      const res = await submitHkPaArea(area.id, {
        reportDate: effectiveDate,
        shift: activeShift,
        answers: payloadAnswers,
      });
      setSnapshot(res.state);
      setDraftsByKey((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      const shiftMeta = getHkShiftMeta(activeShift);
      setNotice(
        res.shiftSummary.status === 'pending_approval'
          ? `${area.title} (${shiftMeta.shortLabel}) berhasil disubmit! Semua area (${res.shiftSummary.submittedCount}/${res.shiftSummary.totalAreas}) selesai — status kini Pending Approval HK Leader.`
          : `${area.title} (${shiftMeta.shortLabel}) berhasil disubmit oleh ${res.submission.staffName} pukul ${res.submission.submittedTimeWita} (${res.shiftSummary.submittedCount}/${res.shiftSummary.totalAreas} area).`
      );
      setExpandedAreaId(null);
    } catch (err) {
      setAreaSubmitErrors((prev) => ({
        ...prev,
        [key]:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan checklist area ini.',
      }));
    } finally {
      setSubmittingAreaKey(null);
    }
  };

  const handleDeleteSubmission = async (sub: HkPaAreaSubmission) => {
    if (deletingSubId) return;
    setDeletingSubId(sub.id);
    setNotice(null);
    setError(null);
    try {
      const res = await deleteHkPaSubmission(sub.id, { date: effectiveDate });
      setSnapshot(res.state);
      setNotice(`Submission area "${sub.areaTitleSnapshot}" dihapus.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghapus submission area.'
      );
    } finally {
      setDeletingSubId(null);
    }
  };

  const handleApproveShift = async (date: string, shift: HkShiftKey) => {
    const k = `${date}__${shift}`;
    const targetDate =
      approvalTargetDate && /^\d{4}-\d{2}-\d{2}$/.test(approvalTargetDate)
        ? approvalTargetDate
        : date;
    setApprovingKey(k);
    setError(null);
    setNotice(null);
    try {
      const res = await approveHkPaShift({
        reportDate: date,
        targetDate: targetDate !== date ? targetDate : undefined,
        shift,
        leaderNote: leaderNoteInput.trim() || undefined,
      });
      setSnapshot(res.state);
      if (res.approval.reportDate !== date) {
        setSelectedDate(res.approval.reportDate);
      }
      setLeaderNoteInput('');
      const pendingCount = Math.max(
        0,
        res.approval.totalAreaCount - res.approval.submittedAreaCount
      );
      const movedNote =
        res.approval.reportDate !== date
          ? ` Data dipindahkan dari ${date} (${res.movedCount ?? 0} area${
              res.skippedCount ? `, ${res.skippedCount} dilewati karena sudah ada` : ''
            }) sehingga tanggal ${date} kembali terbuka untuk input staf.`
          : '';
      setNotice(
        pendingCount > 0
          ? `${res.shiftSummary.shiftLabel} tanggal ${res.approval.reportDate} telah di-Approve oleh ${res.approval.approvedByName} pukul ${res.approval.approvedTimeWita} (${res.approval.submittedAreaCount}/${res.approval.totalAreaCount} area · ${pendingCount} Pending / Tidak Tuntas).${movedNote}`
          : `${res.shiftSummary.shiftLabel} tanggal ${res.approval.reportDate} telah di-Approve (Done) oleh ${res.approval.approvedByName} pukul ${res.approval.approvedTimeWita}.${movedNote}`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal melakukan Approval shift.'
      );
    } finally {
      setApprovingKey(null);
    }
  };

  const handleMoveShiftDate = async (opts: {
    sourceDate: string;
    targetDate: string;
    shift: HkShiftKey;
    submissionIds?: string[];
    label?: string;
    stayOnSource?: boolean;
  }) => {
    const busyKey = opts.submissionIds?.length
      ? opts.submissionIds[0]
      : `shift:${opts.sourceDate}__${opts.shift}`;
    setMovingDateKey(busyKey);
    setError(null);
    setNotice(null);
    try {
      const res = await moveHkPaShiftDate({
        sourceDate: opts.sourceDate,
        targetDate: opts.targetDate,
        shift: opts.shift,
        submissionIds: opts.submissionIds,
        focusDate: opts.stayOnSource ? opts.sourceDate : opts.targetDate,
      });
      setSnapshot(res.state);
      if (!opts.stayOnSource) {
        setSelectedDate(opts.targetDate);
      }
      const skipNote =
        res.skippedCount > 0
          ? ` (${res.skippedCount} area dilewati karena sudah ada di tanggal tujuan)`
          : '';
      const subject = opts.label
        ? opts.label
        : `${res.movedCount} area${res.movedApproval ? ' beserta status Approval' : ''}`;
      setNotice(
        `Berhasil memindahkan ${subject} dari ${opts.sourceDate} ke ${opts.targetDate}${skipNote}. Tanggal ${opts.sourceDate} siap untuk input staf hari ini.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memindahkan tanggal section.'
      );
    } finally {
      setMovingDateKey(null);
    }
  };

  const handleReopenShift = async (date: string, shift: HkShiftKey) => {
    const k = `${date}__${shift}`;
    setReopeningKey(k);
    setError(null);
    setNotice(null);
    try {
      const res = await reopenHkPaShift({ reportDate: date, shift });
      setSnapshot(res.state);
      setNotice(
        `Approval ${res.shiftSummary.shiftLabel} tanggal ${date} dibuka kembali untuk revisi staf.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal membuka kembali shift.'
      );
    } finally {
      setReopeningKey(null);
    }
  };

  const handleChangeDate = (nextDate: string) => {
    if (!nextDate) return;
    setSelectedDate(nextDate);
    void loadState(nextDate, true);
  };

  const handleApplyReportFilter = useCallback(
    async (params: {
      mode: 'single' | 'range';
      startDate: string;
      endDate: string;
    }) => {
      const data = await fetchHkState(params.startDate, {
        startDate: params.startDate,
        endDate: params.endDate,
      });
      setSnapshot(data);
      syncSheetsStateFromSnapshot(data);
      if (params.mode === 'single') {
        setSelectedDate(data.selectedDate);
      }
      setError(null);
    },
    [syncSheetsStateFromSnapshot]
  );

  const filteredAreas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return areasForActiveShift.filter((area) => {
      const sub = submissionMapForShift.get(area.id);
      if (areaFilter === 'pending' && sub) return false;
      if (areaFilter === 'done' && !sub) return false;
      if (areaFilter === 'issues') {
        const hasNo =
          sub &&
          Object.values(sub.answers || {}).some((a) => a.yesNo === 'no');
        if (!hasNo) return false;
      }
      if (!q) return true;
      const shiftQuestions = getHkQuestionsForShift(area, activeShift);
      return (
        area.title.toLowerCase().includes(q) ||
        shiftQuestions.some((qu) => qu.label.toLowerCase().includes(q))
      );
    });
  }, [activeShift, areaFilter, areasForActiveShift, searchQuery, submissionMapForShift]);

  // Settings Handlers
  const handleAddArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAreaTitle.trim() || addingArea) return;
    setAddingArea(true);
    setError(null);
    setNotice(null);
    try {
      const res = await createHkPaArea({
        title: newAreaTitle.trim(),
        initialQuestionLabel: newAreaQuestion.trim() || undefined,
        photoRequired: true,
      });
      setSnapshot(res.state);
      setNewAreaTitle('');
      setNewAreaQuestion('');
      setSettingsExpandedAreaId(res.area.id);
      setNotice(`Area baru "${res.area.title}" ditambahkan ke checklist PA.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menambah area baru.'
      );
    } finally {
      setAddingArea(false);
    }
  };

  const handleSaveAreaRename = async (areaId: string) => {
    if (!editAreaTitleInput.trim()) return;
    setSettingsBusyId(areaId);
    setError(null);
    try {
      const res = await updateHkPaArea(areaId, {
        title: editAreaTitleInput.trim(),
      });
      setSnapshot(res.state);
      setEditingAreaId(null);
      setNotice(`Nama area diperbarui menjadi "${res.area.title}".`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memperbarui nama area.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleMoveArea = async (areaId: string, direction: 'up' | 'down') => {
    setSettingsBusyId(areaId);
    setError(null);
    try {
      const res = await updateHkPaArea(areaId, { direction });
      setSnapshot(res.state);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memindahkan urutan area.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleDeleteArea = async (areaId: string) => {
    setSettingsBusyId(areaId);
    setError(null);
    try {
      const res = await deleteHkPaArea(areaId);
      setSnapshot(res.state);
      setConfirmDeleteAreaId(null);
      setNotice('Area berhasil dihapus dari checklist PA.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus area.');
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleAddQuestion = async (areaId: string) => {
    const label = (newQuestionByArea[areaId] || '').trim();
    if (!label) return;
    setSettingsBusyId(areaId);
    setError(null);
    try {
      const qType: HkPaQuestionType =
        newQuestionTypeByArea[areaId] ?? 'yes_no';
      const rawPhotoMode: HkPaPhotoMode =
        newQuestionPhotoModeByArea[areaId] ?? 'required';
      const photoMode: HkPaPhotoMode =
        qType === 'text'
          ? isHkPhotoModeRequiredFlag(rawPhotoMode)
            ? 'required'
            : 'optional'
          : rawPhotoMode;
      const textRequired = newQuestionRequiredByArea[areaId] ?? true;
      const selectedShifts = normalizeHkPaQuestionShifts(
        newQuestionShiftsByArea[areaId]
      );
      const res = await createHkPaQuestion(areaId, {
        label,
        type: qType,
        ...(qType === 'text' ? { required: textRequired } : {}),
        photoRequired: isHkPhotoModeRequiredFlag(photoMode),
        photoMode,
        shifts: selectedShifts,
      });
      setSnapshot(res.state);
      setNewQuestionByArea((prev) => ({ ...prev, [areaId]: '' }));
      if (!isSameHkShifts(selectedShifts, res.question.shifts)) {
        setError(
          `Section "${formatHkQuestionShiftsLabel(selectedShifts)}" belum tersimpan oleh server (kembali ke ${formatHkQuestionShiftsLabel(res.question.shifts)}). Pastikan file backend server/hkStore.ts terbaru sudah di-deploy.`
        );
      } else {
        setNotice(
          `Pertanyaan "${res.question.label}" (${formatHkQuestionShiftsLabel(res.question.shifts)}) ditambahkan.`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menambah pertanyaan.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleSaveQuestionEdit = async () => {
    if (!editingQuestion || !editingQuestion.label.trim()) return;
    setSettingsBusyId(editingQuestion.questionId);
    setError(null);
    try {
      const requestedShifts = normalizeHkPaQuestionShifts(
        editingQuestion.shifts
      );
      const nextPhotoMode: HkPaPhotoMode =
        editingQuestion.type === 'text'
          ? isHkPhotoModeRequiredFlag(editingQuestion.photoMode)
            ? 'required'
            : 'optional'
          : editingQuestion.photoMode;
      const res = await updateHkPaQuestion(
        editingQuestion.areaId,
        editingQuestion.questionId,
        {
          label: editingQuestion.label.trim(),
          type: editingQuestion.type,
          ...(editingQuestion.type === 'text'
            ? { required: editingQuestion.required }
            : {}),
          photoRequired: isHkPhotoModeRequiredFlag(nextPhotoMode),
          photoMode: nextPhotoMode,
          shifts: requestedShifts,
        }
      );
      setSnapshot(res.state);
      setEditingQuestion(null);
      if (!isSameHkShifts(requestedShifts, res.question.shifts)) {
        setError(
          `Section "${formatHkQuestionShiftsLabel(requestedShifts)}" belum tersimpan oleh server (kembali ke ${formatHkQuestionShiftsLabel(res.question.shifts)}). Pastikan file backend server/hkStore.ts terbaru sudah di-deploy.`
        );
      } else {
        setNotice(
          `Pertanyaan "${res.question.label}" (${formatHkQuestionShiftsLabel(res.question.shifts)}) diperbarui.`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memperbarui pertanyaan.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleMoveQuestion = async (
    areaId: string,
    questionId: string,
    direction: 'up' | 'down'
  ) => {
    setSettingsBusyId(questionId);
    setError(null);
    try {
      const res = await moveHkPaQuestion(areaId, questionId, direction);
      setSnapshot(res.state);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal mengubah urutan pertanyaan.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleDeleteQuestion = async (areaId: string, questionId: string) => {
    setSettingsBusyId(questionId);
    setError(null);
    try {
      const res = await deleteHkPaQuestion(areaId, questionId);
      setSnapshot(res.state);
      setNotice('Pertanyaan dihapus dari area PA.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghapus pertanyaan.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  // Spreadsheet Sync Handlers
  const handleSaveSheetsConfig = async () => {
    setSavingSheets(true);
    setError(null);
    setNotice(null);
    try {
      const res = await updateHkSheetsConfig({
        enabled: sheetsEnabled,
        scriptUrl: sheetsUrl.trim(),
        scriptSecret: sheetsSecretInput.trim() || undefined,
        clearSecret: sheetsClearSecret,
      });
      setSnapshot(res.state);
      syncSheetsStateFromSnapshot(res.state);
      setSheetsSecretInput('');
      setSheetsClearSecret(false);
      setNotice('Konfigurasi Google Spreadsheet HK berhasil disimpan.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan konfigurasi Spreadsheet HK.'
      );
    } finally {
      setSavingSheets(false);
    }
  };

  const handleTestSheets = async () => {
    setTestingSheets(true);
    setError(null);
    setNotice(null);
    try {
      const res = await testHkSheetsConnection({
        scriptUrl: sheetsUrl.trim() || undefined,
        scriptSecret: sheetsSecretInput.trim() || undefined,
      });
      setSnapshot(res.state);
      syncSheetsStateFromSnapshot(res.state);
      setNotice(res.message);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menguji koneksi Spreadsheet HK.'
      );
    } finally {
      setTestingSheets(false);
    }
  };

  const handleSyncSheets = async () => {
    setSyncingSheets(true);
    setError(null);
    setNotice(null);
    try {
      const res = await syncHkSheetsNow();
      setSnapshot(res.state);
      syncSheetsStateFromSnapshot(res.state);
      setNotice(res.message);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal sinkronisasi ke Spreadsheet HK.'
      );
    } finally {
      setSyncingSheets(false);
    }
  };

  const handlePullSheets = async () => {
    setPullingSheets(true);
    setError(null);
    setNotice(null);
    try {
      const res = await pullHkFromSheets();
      setSnapshot(res.state);
      syncSheetsStateFromSnapshot(res.state);
      setNotice(res.message);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memulihkan data dari Spreadsheet HK.'
      );
    } finally {
      setPullingSheets(false);
    }
  };

  if (loading && !snapshot) {
    return (
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-10 flex flex-col items-center justify-center gap-3 text-slate-300">
        <Loader2 className="w-6 h-6 animate-spin text-[#D4A853]" />
        <p className="text-sm font-medium">Memuat modul Housekeeping (PA)...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top HK Module Header + Sub-Menu Navigation */}
      <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#E7C675]" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white tracking-tight">
                Housekeeping
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                Public Area (PA) & Room Inspection · Checklist, Approval Leader, Laporan & Pengaturan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadState(effectiveDate, true)}
              disabled={refreshing}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>Segarkan</span>
            </button>
          </div>
        </div>

        {/* Top HK Module Tabs: PA, Room Inspection & Unified Approval */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1E3A63]">
          {availableTabs.map((tab) => {
            const active = activeSubTab === tab.id;
            const totalPendingApproval =
              (canLeader ? pendingLeaderCount : 0) +
              (canRoomLeader ? snapshot?.pendingRoomApprovalsCount ?? 0 : 0);
            const badgeCount =
              tab.id === 'approval' ? totalPendingApproval : undefined;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'bg-[#132B52] text-slate-200 hover:bg-[#193768] border border-[#254578]'
                }`}
              >
                {tab.id === 'pa' && <ClipboardCheck className="w-4 h-4" />}
                {tab.id === 'room' && <BedDouble className="w-4 h-4" />}
                {tab.id === 'report' && <FileSpreadsheet className="w-4 h-4" />}
                {tab.id === 'approval' && <ShieldCheck className="w-4 h-4" />}
                {tab.id === 'settings' && <Settings className="w-4 h-4" />}
                <span>{tab.label}</span>
                {typeof badgeCount === 'number' && badgeCount > 0 && (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums inline-flex items-center justify-center ${
                      active
                        ? 'bg-[#081428] text-[#E7C675]'
                        : 'bg-amber-400 text-[#081428]'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-100 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
              <span>{error}</span>
            </span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-red-200 hover:text-white font-semibold cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {notice && (
          <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-emerald-100 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>{notice}</span>
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-emerald-200 hover:text-white font-semibold cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}
      </section>

      {/* ==================================================================== */}
      {/* SUB-MENU: ROOM INSPECTION CHECK LIST                                 */}
      {/* ==================================================================== */}
      {activeSubTab === 'room' && canRoom && snapshot && (
        <HkRoomInspectionPanel
          user={user}
          snapshot={snapshot}
          canRoom={canRoom}
          canRoomLeader={canRoomLeader}
          canSettings={canSettings}
          currentActorKey={currentActorKey}
          onSnapshotUpdate={(next) => {
            setSnapshot(next);
            syncSheetsStateFromSnapshot(next);
          }}
          onPreviewPhoto={(photo) => setPreviewPhoto(photo)}
          onNotify={(msg) => setNotice(msg)}
          onError={(msg) => setError(msg)}
          hideApprovalTab
          hideReportTab
        />
      )}

      {/* ==================================================================== */}
      {/* UNIFIED APPROVAL MENU (PA + ROOM)                                    */}
      {/* ==================================================================== */}
      {activeSubTab === 'approval' && canAnyApproval && snapshot && (
        <div className="space-y-4">
          <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center">
                  <ShieldCheck className="w-4.5 h-4.5 text-[#E7C675]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Approval Housekeeping (PA &amp; Room)
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Semua antrean persetujuan Public Area dan Room Inspection dalam 1 menu.
                  </p>
                </div>
              </div>

              {canLeader && canRoomLeader && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      {
                        id: 'all' as const,
                        label: 'Semua',
                        count:
                          pendingLeaderCount +
                          (snapshot.pendingRoomApprovalsCount ?? 0),
                      },
                      {
                        id: 'pa' as const,
                        label: 'PA',
                        count: pendingLeaderCount,
                      },
                      {
                        id: 'room' as const,
                        label: 'Room',
                        count: snapshot.pendingRoomApprovalsCount ?? 0,
                      },
                    ] as const
                  ).map((opt) => {
                    const active = approvalFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setApprovalFilter(opt.id)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#D4A853] text-[#081428]'
                            : 'bg-[#132B52] text-slate-200 border border-[#254578] hover:bg-[#193768]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {opt.count > 0 && (
                          <span
                            className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold inline-flex items-center justify-center tabular-nums ${
                              active
                                ? 'bg-[#081428] text-[#E7C675]'
                                : 'bg-amber-400 text-[#081428]'
                            }`}
                          >
                            {opt.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {canRoomLeader && (approvalFilter === 'all' || approvalFilter === 'room') && (
            <HkRoomInspectionPanel
              user={user}
              snapshot={snapshot}
              canRoom={canRoom}
              canRoomLeader={canRoomLeader}
              canSettings={canSettings}
              currentActorKey={currentActorKey}
              onSnapshotUpdate={(next) => {
                setSnapshot(next);
                syncSheetsStateFromSnapshot(next);
              }}
              onPreviewPhoto={(photo) => setPreviewPhoto(photo)}
              onNotify={(msg) => setNotice(msg)}
              onError={(msg) => setError(msg)}
              approvalOnly
            />
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-MENU: PA · PUBLIC AREA (CHECKLIST / LAPORAN / SETTING)           */}
      {/* & PA APPROVAL BLOCK (when activeSubTab === 'approval')               */}
      {/* ==================================================================== */}
      {((activeSubTab === 'pa' && canPa) ||
        (activeSubTab === 'approval' &&
          canLeader &&
          (approvalFilter === 'all' || approvalFilter === 'pa'))) &&
        snapshot && (
        <div className="space-y-4">
          {/* PA Mode Header (matches Room Inspection structure) */}
          {activeSubTab === 'pa' && canPa && (
          <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center">
                  <ClipboardCheck className="w-4.5 h-4.5 text-[#E7C675]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    PA · Public Area Check List
                  </h3>
              <p className="text-[11px] text-slate-300">
                    {areas.length} area · Shift Pagi, Sore, Malam · Submit partial per area · Approval HK Leader
                  </p>
                </div>
              </div>
            </div>
          </section>
          )}

      {/* ==================================================================== */}
      {/* PA CHECKLIST (PAGI / SORE / MALAM + PARTIAL SUBMIT)                  */}
      {/* ==================================================================== */}
      {activeSubTab === 'pa' && canPa && currentShiftSummary && (
        <div className="space-y-4">
          {/* Date & Shift Section Selector */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white">
                  Pilih Tanggal & Section Shift Kerja
                </h2>
                <p className="text-xs text-slate-300">
                  Anda dapat mengerjakan & submit sebagian area terlebih dahulu (misal Lobby dulu, lalu Pool).
                </p>
              </div>
              <div className="inline-flex items-center gap-2 text-xs text-slate-300">
                <span className="font-semibold">Tanggal Kerja:</span>
                <ReportDatePicker
                  ariaLabel="Tanggal Kerja PA"
                  value={effectiveDate}
                  dataDates={paDatesWithData}
                  onChange={handleChangeDate}
                />
              </div>
            </div>

            {/* Reminder Banner: finish yesterday's overnight Night shift first before morning shift */}
            {snapshot.overnightPendingShift &&
              !(
                effectiveDate === snapshot.overnightPendingShift.reportDate &&
                activeShift === 'malam'
              ) && (
                <div className="rounded-2xl border border-amber-400/50 bg-amber-500/15 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                    <div className="text-xs space-y-0.5">
                      <p className="font-bold text-amber-200">
                        Prioritaskan Shift Malam Tanggal{' '}
                        {snapshot.overnightPendingShift.reportDate} Terlebih Dahulu
                      </p>
                      <p className="text-amber-100/90">
                        Progress saat ini:{' '}
                        <span className="font-semibold">
                          {snapshot.overnightPendingShift.submittedCount} /{' '}
                          {snapshot.overnightPendingShift.totalAreas} area
                        </span>
                        {snapshot.overnightPendingShift.cutoffTimeWita
                          ? ` · Batas edit hingga ${snapshot.overnightPendingShift.cutoffTimeWita}`
                          : ''}
                        . Selesaikan shift malam sebelum mengisi Shift Pagi.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const targetDate =
                        snapshot.overnightPendingShift!.reportDate;
                      setActiveShift('malam');
                      setExpandedAreaId(null);
                      void loadState(targetDate, true);
                    }}
                    className="min-h-[38px] px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#081428] text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Buka Night Shift {snapshot.overnightPendingShift.reportDate}
                  </button>
                </div>
              )}

            {/* 3 Section Shift Cards: Pagi, Sore, Malam */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {HK_SHIFTS.map((shiftMeta) => {
                const sum = snapshot.shiftSummaries[shiftMeta.key];
                const isSelected = activeShift === shiftMeta.key;
                const statusMeta = getHkStatusMeta(sum.status);
                const pct =
                  sum.totalAreas > 0
                    ? Math.min(
                        100,
                        Math.round((sum.submittedCount / sum.totalAreas) * 100)
                      )
                    : 0;
                return (
                  <button
                    key={shiftMeta.key}
                    type="button"
                    onClick={() => {
                      setActiveShift(shiftMeta.key);
                      setExpandedAreaId(null);
                    }}
                    className={`text-left rounded-2xl p-4 border transition-all cursor-pointer space-y-2.5 ${
                      isSelected
                        ? 'bg-[#132B52] border-[#D4A853] shadow-lg'
                        : 'bg-[#0B1B36] border-[#1E3A63] hover:border-[#2C528E]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white">
                        {shiftMeta.label}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-300">
                      <span>{sum.windowLabel || shiftMeta.windowLabel}</span>
                      {sum.cutoffTimeWita && (
                        <span className="text-amber-300/90 tabular-nums">
                          Terkunci: {sum.cutoffTimeWita}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-slate-300">
                          {sum.submittedCount} / {sum.totalAreas} area disubmit
                        </span>
                        <span className="font-bold text-[#E7C675]">{pct}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#081428] overflow-hidden border border-[#1E3A63]">
                        <div
                          className={`h-full transition-all ${
                            sum.status === 'approved'
                              ? 'bg-emerald-400'
                              : sum.status === 'pending_approval'
                                ? 'bg-amber-400'
                                : 'bg-[#D4A853]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Shift Status + Quick Leader Approval Bar */}
            {currentShiftSummary.status === 'approved' &&
            currentShiftSummary.approval ? (
              <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-emerald-100">
                      Status: Done / Approved · {currentShiftSummary.shiftLabel}
                    </p>
                    <p className="text-emerald-200/90 tabular-nums">
                      Disetujui oleh{' '}
                      <strong>
                        {currentShiftSummary.approval.approvedByName}
                      </strong>{' '}
                      pada {currentShiftSummary.approval.approvedAtLabelWita}
                      {currentShiftSummary.approval.submittedAreaCount <
                        currentShiftSummary.approval.totalAreaCount && (
                        <span className="ml-1.5 text-amber-200 font-semibold">
                          · {currentShiftSummary.approval.submittedAreaCount}/
                          {currentShiftSummary.approval.totalAreaCount} selesai (
                          {currentShiftSummary.approval.totalAreaCount -
                            currentShiftSummary.approval.submittedAreaCount}{' '}
                          Pending / Tidak Tuntas)
                        </span>
                      )}
                    </p>
                    {currentShiftSummary.approval.leaderNote && (
                      <p className="text-emerald-100 italic">
                        Catatan Leader: &ldquo;
                        {currentShiftSummary.approval.leaderNote}&rdquo;
                      </p>
                    )}
                  </div>
                </div>
                {canLeader && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleReopenShift(effectiveDate, activeShift)
                    }
                    disabled={
                      reopeningKey === `${effectiveDate}__${activeShift}`
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-xl border border-emerald-300/40 bg-emerald-950/50 hover:bg-emerald-900/60 text-xs font-semibold text-emerald-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Buka Kembali untuk Revisi</span>
                  </button>
                )}
              </div>
            ) : currentShiftSummary.status === 'pending_approval' ? (
              <div className="rounded-xl border border-amber-400/45 bg-amber-500/15 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Clock className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-amber-100">
                      Semua Area ({currentShiftSummary.submittedCount}/
                      {currentShiftSummary.totalAreas}) Sudah Disubmit · Status: Pending Approval
                    </p>
                    <p className="text-amber-200/90">
                      Menunggu approval dari HK Leader agar status laporan menjadi Done / Approved.
                    </p>
                  </div>
                </div>
                {canLeader && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSubTab('approval');
                      setApprovalFilter('pa');
                    }}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Review & Approve Sekarang</span>
                  </button>
                )}
              </div>
            ) : currentShiftSummary.status === 'in_progress' ? (
              <div className="rounded-xl border border-sky-400/35 bg-sky-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-sky-100">
                <span>
                  Status shift saat ini: <strong>Progress</strong> (
                  <span className="tabular-nums font-bold">
                    {currentShiftSummary.submittedCount}/
                    {currentShiftSummary.totalAreas}
                  </span>{' '}
                  area ·{' '}
                  <span className="text-amber-200 font-semibold tabular-nums">
                    {Math.max(
                      0,
                      currentShiftSummary.totalAreas -
                        currentShiftSummary.submittedCount
                    )}{' '}
                    Pending / Tidak Tuntas
                  </span>
                  ). Tidak perlu menunggu lengkap — shift dapat langsung di-approve HK Leader.
                </span>
                {canLeader && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSubTab('approval');
                      setApprovalFilter('pa');
                    }}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Review & Approve Sekarang</span>
                  </button>
                )}
              </div>
            ) : canLeader ? (
              <div className="rounded-xl border border-slate-500/35 bg-slate-800/40 p-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200">
                <span>
                  Belum ada area yang disubmit pada shift ini (semua dianggap{' '}
                  <strong className="text-amber-200">Pending / Tidak Tuntas</strong>
                  ). HK Leader tetap dapat melakukan approval jika shift telah berakhir.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubTab('approval');
                    setApprovalFilter('pa');
                  }}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-[#E7C675] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Buka Approval Shift</span>
                </button>
              </div>
            ) : null}
          </section>

          {/* Filter & Search Bar */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      id: 'all',
                      label: `Semua Area (${areasForActiveShift.length})`,
                    },
                    {
                      id: 'pending',
                      label: `Belum Submit (${Math.max(
                        0,
                        areasForActiveShift.length -
                          currentShiftSummary.submittedCount
                      )})`,
                    },
                    {
                      id: 'done',
                      label: `Sudah Submit (${currentShiftSummary.submittedCount})`,
                    },
                    {
                      id: 'issues',
                      label: `Temuan No (${currentShiftSummary.noCount})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAreaFilter(f.id)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                      areaFilter === f.id
                        ? 'bg-[#D4A853] text-[#081428]'
                        : 'bg-[#132B52] text-slate-200 hover:bg-[#193768] border border-[#254578]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama area atau item..."
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
            </div>
          </section>

          {/* Area Checklist Cards */}
          <div className="space-y-3">
            {filteredAreas.length === 0 ? (
              <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-8 text-center text-xs text-slate-400">
                Tidak ada area PA yang cocok dengan filter saat ini.
              </div>
            ) : (
              filteredAreas.map((area) => {
                const sub = submissionMapForShift.get(area.id);
                const isExpanded = expandedAreaId === area.id;
                const key = `${effectiveDate}__${activeShift}__${area.id}`;
                const draft = getDraftForArea(area);
                const isShiftApproved =
                  currentShiftSummary.status === 'approved';
                const isCutoffLockedForUser = Boolean(
                  currentShiftSummary.isLockedByCutoff && !canLeader
                );
                const isFormLocked = isShiftApproved || isCutoffLockedForUser;
                const isSubmitting = submittingAreaKey === key;
                const areaErr = areaSubmitErrors[key];
                const shiftQuestions = getHkQuestionsForShift(area, activeShift);

                const canDeleteThisSub = Boolean(
                  sub &&
                    !isShiftApproved &&
                    !isCutoffLockedForUser &&
                    (canLeader ||
                      canSettings ||
                      sub.staffKey.toLowerCase() === currentActorKey)
                );

                return (
                  <article
                    key={area.id}
                    className={`rounded-2xl border transition-colors overflow-hidden ${
                      sub
                        ? isShiftApproved
                          ? 'bg-[#0E2242] border-emerald-500/40'
                          : 'bg-[#0E2242] border-sky-400/40'
                        : 'bg-[#0E2242] border-[#1E3A63]'
                    }`}
                  >
                    {/* Card Header (Click to Expand/Collapse) */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setExpandedAreaId((prev) =>
                          prev === area.id ? null : area.id
                        )
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setExpandedAreaId((prev) =>
                            prev === area.id ? null : area.id
                          );
                        }
                      }}
                      className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#132B52]/55 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <span
                          className={`w-8 h-8 rounded-xl text-xs font-bold tabular-nums flex items-center justify-center shrink-0 border ${
                            sub
                              ? isShiftApproved
                                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                                : 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                              : 'bg-[#132B52] text-[#E7C675] border-[#254578]'
                          }`}
                        >
                          {area.no}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm sm:text-base font-bold text-white">
                              {area.title}
                            </h3>
                            {sub ? (
                              isShiftApproved ? (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
                                  Done / Approved
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-200 border border-sky-400/40">
                                  Sudah Disubmit
                                </span>
                              )
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#132B52] text-slate-300 border border-[#254578]">
                                Belum Disubmit
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-300">
                            {sub ? (
                              <span className="tabular-nums">
                                Pembuat: <strong className="text-white">{sub.staffName}</strong> · Jam Kerja: <strong className="text-[#E7C675]">{sub.submittedTimeWita}</strong> · {shiftQuestions.length} item checklist
                              </span>
                            ) : (
                              <span>
                                {shiftQuestions.length} pertanyaan untuk {getHkShiftMeta(activeShift).shortLabel} · Foto bukti sesuai aturan item
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#132B52] border border-[#254578] text-xs font-semibold text-[#E7C675] inline-flex items-center gap-1.5">
                          <span>
                            {isExpanded
                              ? 'Tutup'
                              : sub
                                ? 'Lihat / Edit'
                                : 'Isi Area'}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Expanded Checklist Form */}
                    {isExpanded && (
                      <div className="p-4 sm:p-5 pt-2 border-t border-[#1E3A63] bg-[#0B1B36]/80 space-y-4">
                        {isShiftApproved && (
                          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-100 flex items-center gap-2">
                            <Lock className="w-4 h-4 text-emerald-300 shrink-0" />
                            <span>
                              Shift ini sudah di-Approve oleh HK Leader sehingga isian terkunci.
                            </span>
                          </div>
                        )}
                        {!isShiftApproved && isCutoffLockedForUser && (
                          <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100 flex items-center gap-2">
                            <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                            <span>
                              Shift ini sudah terkunci otomatis sejak{' '}
                              <strong className="text-white">
                                {currentShiftSummary.cutoffTimeWita || 'batas akhir shift + 1 jam'}
                              </strong>
                              . Hanya pemilik akses HK Approver yang dapat mengubah data.
                            </span>
                          </div>
                        )}

                        <div className="space-y-3">
                          {shiftQuestions.map((q, qIdx) => {
                            const entry = draft[q.id] || {
                              yesNo: null,
                              textValue: '',
                              remark: '',
                            };
                            const qType = normalizeHkPaQuestionType(q.type);
                            const isTextQuestion = qType === 'text';
                            const photoRule = resolveHkPhotoRequirement(
                              q,
                              isTextQuestion ? null : entry.yesNo
                            );
                            const hasPhoto = Boolean(
                              entry.photoDataUrl || entry.photoId
                            );
                            const isCustomShifts = !isHkAllShiftsSelected(q.shifts);
                            return (
                              <div
                                key={q.id}
                                className="rounded-xl border border-[#1E3A63] bg-[#0E2242] p-3.5 sm:p-4 space-y-3"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-xs sm:text-sm font-bold text-white">
                                      {qIdx + 1}. {q.label}
                                    </p>
                                    {isCustomShifts && (
                                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md border bg-[#D4A853]/15 text-[#E7C675] border-[#D4A853]/40">
                                        {formatHkQuestionShiftsLabel(q.shifts)}
                                      </span>
                                    )}
                                    {isTextQuestion && (
                                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md border bg-sky-500/15 text-sky-200 border-sky-400/35">
                                        {q.required === false
                                          ? 'Isian Opsional'
                                          : 'Isian Wajib *'}
                                      </span>
                                    )}
                                  </div>
                                  <span
                                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                                      photoRule.disabled
                                        ? 'bg-slate-700/50 text-slate-300 border-slate-500/40'
                                        : hasPhoto
                                          ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35'
                                          : photoRule.required
                                            ? 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                                            : 'bg-[#132B52] text-slate-300 border-[#254578]'
                                    }`}
                                  >
                                    {photoRule.disabled
                                      ? photoRule.statusLabel
                                      : hasPhoto
                                        ? 'Foto Siap'
                                        : photoRule.statusLabel}
                                  </span>
                                </div>

                                {isTextQuestion ? (
                                  <div>
                                    <textarea
                                      rows={2}
                                      disabled={isFormLocked}
                                      value={entry.textValue || ''}
                                      onChange={(e) =>
                                        updateQuestionDraft(area, q.id, {
                                          textValue: e.target.value,
                                        })
                                      }
                                      placeholder={
                                        q.required === false
                                          ? 'Tulis jawaban Anda (opsional)...'
                                          : 'Tulis jawaban Anda...'
                                      }
                                      className="w-full min-h-[68px] px-3 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853] disabled:opacity-60 resize-y"
                                    />
                                  </div>
                                ) : (
                                  /* Yes / No Radio Buttons */
                                  <div className="grid grid-cols-2 gap-2.5 max-w-xs">
                                    <button
                                      type="button"
                                      disabled={isFormLocked}
                                      onClick={() =>
                                        updateQuestionDraft(area, q.id, {
                                          yesNo: 'yes',
                                        })
                                      }
                                      className={`min-h-[42px] px-4 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                                        entry.yesNo === 'yes'
                                          ? 'bg-emerald-500 text-white border-emerald-400'
                                          : 'bg-[#132B52] text-slate-200 border-[#254578] hover:border-emerald-400/60'
                                      }`}
                                    >
                                      <Check className="w-4 h-4" />
                                      <span>YES</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={isFormLocked}
                                      onClick={() =>
                                        updateQuestionDraft(area, q.id, {
                                          yesNo: 'no',
                                        })
                                      }
                                      className={`min-h-[42px] px-4 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                                        entry.yesNo === 'no'
                                          ? 'bg-rose-500 text-white border-rose-400'
                                          : 'bg-[#132B52] text-slate-200 border-[#254578] hover:border-rose-400/60'
                                      }`}
                                    >
                                      <X className="w-4 h-4" />
                                      <span>NO</span>
                                    </button>
                                  </div>
                                )}

                                {/* Remark Input */}
                                <div>
                                  <input
                                    type="text"
                                    disabled={isFormLocked}
                                    value={entry.remark}
                                    onChange={(e) =>
                                      updateQuestionDraft(area, q.id, {
                                        remark: e.target.value,
                                      })
                                    }
                                    placeholder={
                                      !isTextQuestion && entry.yesNo === 'no'
                                        ? 'Tulis kendala / keterangan temuan (disarankan)...'
                                        : 'Catatan tambahan (opsional)...'
                                    }
                                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853] disabled:opacity-60"
                                  />
                                </div>

                                {/* Photo Upload + Preview (respects conditional photo rules) */}
                                <div className="space-y-2 pt-1">
                                  {photoRule.disabled && (
                                    <p className="text-[11px] text-slate-400 italic">
                                      {photoRule.disabledReason}
                                      {hasPhoto
                                        ? ' Foto yang sebelumnya dipilih tidak akan dikirim.'
                                        : ''}
                                    </p>
                                  )}
                                  <div className="flex flex-wrap items-center gap-3">
                                    {entry.photoDataUrl ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPreviewPhoto({
                                            src: entry.photoDataUrl!,
                                            caption: `${area.title} — ${q.label}`,
                                          })
                                        }
                                        className={`relative group cursor-pointer ${
                                          photoRule.disabled ? 'opacity-45' : ''
                                        }`}
                                      >
                                        <img
                                          src={entry.photoDataUrl}
                                          alt={q.label}
                                          className="w-16 h-16 rounded-xl object-cover border border-[#D4A853]"
                                        />
                                      </button>
                                    ) : entry.photoId ? (
                                      <div
                                        className={
                                          photoRule.disabled ? 'opacity-45' : ''
                                        }
                                      >
                                        <HkPhotoThumb
                                          photoId={entry.photoId}
                                          alt={`${area.title} — ${q.label}`}
                                          className="w-16 h-16 rounded-xl object-cover border border-[#254578]"
                                          onPreview={(src, caption) =>
                                            setPreviewPhoto({ src, caption })
                                          }
                                        />
                                      </div>
                                    ) : null}

                                    {!isFormLocked && (
                                      <div className="flex flex-wrap items-center gap-2">
                                        <label
                                          className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                                            photoRule.disabled
                                              ? 'bg-slate-800/60 border-slate-600/50 text-slate-400 cursor-not-allowed opacity-70'
                                              : 'bg-[#132B52] hover:bg-[#193768] border-[#254578] text-[#E7C675] cursor-pointer'
                                          }`}
                                        >
                                          <Camera className="w-4 h-4" />
                                          <span>
                                            {photoRule.disabled
                                              ? 'Upload Dinonaktifkan'
                                              : hasPhoto
                                                ? 'Ganti Foto Bukti'
                                                : photoRule.required
                                                  ? 'Upload / Ambil Foto (Wajib)'
                                                  : 'Upload Foto'}
                                          </span>
                                          <input
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            capture="environment"
                                            disabled={photoRule.disabled}
                                            className="hidden"
                                            onChange={(e) => {
                                              if (!photoRule.disabled) {
                                                void handlePhotoUploadForQuestion(
                                                  area,
                                                  q.id,
                                                  e.target.files
                                                );
                                              }
                                              e.target.value = '';
                                            }}
                                          />
                                        </label>

                                        <label
                                          className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                                            photoRule.disabled
                                              ? 'bg-slate-800/60 border-slate-600/50 text-slate-500 cursor-not-allowed opacity-70'
                                              : 'bg-[#0B1B36] hover:bg-[#132B52] border-[#254578] text-slate-200 cursor-pointer'
                                          }`}
                                        >
                                          <ImageIcon className="w-4 h-4" />
                                          <span>Pilih Galeri</span>
                                          <input
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            disabled={photoRule.disabled}
                                            className="hidden"
                                            onChange={(e) => {
                                              if (!photoRule.disabled) {
                                                void handlePhotoUploadForQuestion(
                                                  area,
                                                  q.id,
                                                  e.target.files
                                                );
                                              }
                                              e.target.value = '';
                                            }}
                                          />
                                        </label>

                                        {hasPhoto && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateQuestionDraft(area, q.id, {
                                                photoDataUrl: undefined,
                                                photoId: undefined,
                                                photoFileName: undefined,
                                              })
                                            }
                                            className="min-h-[40px] px-3 rounded-xl border border-red-400/35 bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-200 cursor-pointer"
                                          >
                                            Hapus Foto
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {areaErr && (
                          <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-100 flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
                            <span>{areaErr}</span>
                          </div>
                        )}

                        {!isFormLocked && (
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <p className="text-[11px] text-slate-300">
                              Pembuat tercatat otomatis sebagai{' '}
                              <strong className="text-white">
                                {user?.name || 'Staff HK'}
                              </strong>{' '}
                              dengan jam submit WITA saat disimpan.
                            </p>

                            <div className="flex flex-wrap items-center gap-2">
                              {canDeleteThisSub && sub && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDeleteSubmission(sub)
                                  }
                                  disabled={deletingSubId === sub.id}
                                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-red-400/35 bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                                >
                                  {deletingSubId === sub.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-4 h-4" />
                                  )}
                                  <span>Hapus Submit Area</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => void handleSubmitArea(area)}
                                disabled={isSubmitting}
                                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                              >
                                {isSubmitting ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Save className="w-4 h-4" />
                                )}
                                <span>
                                  {isSubmitting
                                    ? 'Menyimpan...'
                                    : sub
                                      ? 'Perbarui Submit Area Ini'
                                      : 'Submit Area Ini'}
                                </span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* PA MODE 2: LEADER APPROVAL QUEUE & VERIFICATION                      */}
      {/* ==================================================================== */}
      {activeSubTab === 'approval' &&
        canLeader &&
        (approvalFilter === 'all' || approvalFilter === 'pa') && (
        <div className="space-y-4">
          {/* Pending & In-Progress Queue Across Dates */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <ClipboardCheck className="w-4.5 h-4.5 text-[#E7C675]" />
                  <span>Approval PA · Public Area</span>
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Periksa hasil kerja tim PA (Yes/No, catatan &amp; foto bukti) lalu klik Approve agar status berubah menjadi Done.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 text-xs text-slate-300">
                <span className="font-semibold">Tanggal Fokus:</span>
                <ReportDatePicker
                  ariaLabel="Tanggal Fokus Approval PA"
                  value={effectiveDate}
                  dataDates={paDatesWithData}
                  compact
                  onChange={handleChangeDate}
                />
              </div>
            </div>

            {snapshot.recentPendingShifts.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#E7C675] uppercase tracking-wide">
                  Shift Aktif / Menunggu Approval ({snapshot.recentPendingShifts.length})
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {snapshot.recentPendingShifts.slice(0, 6).map((item) => {
                    const statusMeta = getHkStatusMeta(item.status);
                    const isFocused =
                      item.reportDate === effectiveDate &&
                      item.shift === activeShift;
                    return (
                      <div
                        key={`${item.reportDate}__${item.shift}`}
                        className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 transition-colors ${
                          isFocused
                            ? 'bg-[#132B52] border-[#D4A853]'
                            : 'bg-[#0B1B36] border-[#1E3A63]'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-white tabular-nums">
                              {item.reportDate} · {item.shiftLabel}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 tabular-nums">
                            {item.submittedCount}/{item.totalAreas} area ·{' '}
                            {item.yesCount} Yes · {item.noCount} No
                            {item.lastSubmittedBy
                              ? ` · Terakhir: ${item.lastSubmittedBy} (${item.lastSubmittedTimeWita})`
                              : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveShift(item.shift);
                            if (item.reportDate !== effectiveDate) {
                              handleChangeDate(item.reportDate);
                            }
                          }}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-xs font-semibold text-[#E7C675] shrink-0 cursor-pointer"
                        >
                          Buka
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Shift Switcher for Focused Date */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1E3A63]">
              {HK_SHIFTS.map((s) => {
                const sum = snapshot.shiftSummaries[s.key];
                const isSel = activeShift === s.key;
                const meta = getHkStatusMeta(sum.status);
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setActiveShift(s.key)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border cursor-pointer transition-colors ${
                      isSel
                        ? 'bg-[#D4A853] text-[#081428] border-[#D4A853]'
                        : 'bg-[#132B52] text-slate-200 border-[#254578] hover:bg-[#193768]'
                    }`}
                  >
                    <span>
                      {s.label} ({sum.submittedCount}/{sum.totalAreas})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Selected Shift Approval Action Panel */}
            {currentShiftSummary && (
              <div className="rounded-2xl border border-[#254578] bg-[#0B1B36] p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm sm:text-base font-bold text-white">
                      {currentShiftSummary.shiftLabel} · Tanggal{' '}
                      <span className="tabular-nums">{effectiveDate}</span>
                    </h3>
                    <p className="text-xs text-slate-300 tabular-nums">
                      Kelengkapan: {currentShiftSummary.submittedCount}/
                      {currentShiftSummary.totalAreas} area ·{' '}
                      <span className="text-emerald-300 font-semibold">
                        {currentShiftSummary.yesCount} Yes
                      </span>{' '}
                      ·{' '}
                      <span className="text-rose-300 font-semibold">
                        {currentShiftSummary.noCount} No
                      </span>
                    </p>
                  </div>

                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold border ${
                      getHkStatusMeta(currentShiftSummary.status).badgeClass
                    }`}
                  >
                    {getHkStatusMeta(currentShiftSummary.status).label}
                  </span>
                </div>

                {/* Contributors List */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <span className="font-semibold text-white inline-flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-[#E7C675]" />
                    <span>Petugas:</span>
                  </span>
                  {currentShiftSummary.contributors.length > 0 ? (
                    currentShiftSummary.contributors.map((c) => (
                      <span
                        key={c.staffKey}
                        className="px-2.5 py-1 rounded-lg bg-[#132B52] border border-[#254578] text-slate-100 tabular-nums"
                      >
                        {c.staffName} · {c.areaCount} area ·{' '}
                        {c.lastSubmittedTimeWita}
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-400">
                      Belum ada submit pada shift ini.
                    </span>
                  )}
                </div>

                {/* Approve / Reopen Controls */}
                {currentShiftSummary.status === 'approved' &&
                currentShiftSummary.approval ? (
                  <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs space-y-0.5 text-emerald-100">
                        <p className="font-bold">
                          Sudah Di-Approve oleh{' '}
                          {currentShiftSummary.approval.approvedByName} (
                          {currentShiftSummary.approval.approvedAtLabelWita})
                        </p>
                        {currentShiftSummary.approval.submittedAreaCount <
                          currentShiftSummary.approval.totalAreaCount && (
                          <p className="text-amber-200 font-semibold tabular-nums">
                            {currentShiftSummary.approval.submittedAreaCount}/
                            {currentShiftSummary.approval.totalAreaCount} area selesai ·{' '}
                            {currentShiftSummary.approval.totalAreaCount -
                              currentShiftSummary.approval.submittedAreaCount}{' '}
                            area Pending / Tidak Tuntas
                          </p>
                        )}
                        {currentShiftSummary.approval.leaderNote && (
                          <p className="italic">
                            Catatan: &ldquo;
                            {currentShiftSummary.approval.leaderNote}&rdquo;
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleReopenShift(effectiveDate, activeShift)
                        }
                        disabled={
                          reopeningKey === `${effectiveDate}__${activeShift}`
                        }
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-emerald-300/40 bg-emerald-950/60 hover:bg-emerald-900/60 text-xs font-semibold text-emerald-100 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Batalkan Approve (Reopen)</span>
                      </button>
                    </div>

                    <div className="pt-2.5 border-t border-emerald-400/25 flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-emerald-100 font-semibold">
                        <Calendar className="w-3.5 h-3.5 text-[#E7C675]" />
                        <span>Pindahkan Tanggal Section:</span>
                      </span>
                      <ReportDatePicker
                        ariaLabel="Pindahkan Tanggal Section"
                        value={approvalTargetDate}
                        dataDates={paDatesWithData}
                        compact
                        onChange={setApprovalTargetDate}
                      />
                      <button
                        type="button"
                        onClick={() => setApprovalTargetDate(prevEffectiveDate)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-[11px] font-semibold text-[#E7C675] cursor-pointer"
                      >
                        Kemarin ({prevEffectiveDate})
                      </button>
                      {approvalTargetDate &&
                        approvalTargetDate !== effectiveDate && (
                          <button
                            type="button"
                            disabled={
                              movingDateKey ===
                              `shift:${effectiveDate}__${activeShift}`
                            }
                            onClick={() =>
                              void handleMoveShiftDate({
                                sourceDate: effectiveDate,
                                targetDate: approvalTargetDate,
                                shift: activeShift,
                              })
                            }
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-[#D4A853] hover:bg-[#E7C675] disabled:bg-slate-700 disabled:text-slate-400 text-[#081428] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {movingDateKey ===
                            `shift:${effectiveDate}__${activeShift}` ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Calendar className="w-3.5 h-3.5" />
                            )}
                            <span>
                              Pindahkan ke {approvalTargetDate}
                            </span>
                          </button>
                        )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 pt-2 border-t border-[#1E3A63]">
                    <div className="rounded-xl border border-[#254578] bg-[#0E2242] p-3 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-slate-200 font-semibold">
                          <Calendar className="w-3.5 h-3.5 text-[#E7C675]" />
                          <span>Tanggal Section yang Dikerjakan:</span>
                        </span>
                        <ReportDatePicker
                          ariaLabel="Tanggal Section yang Dikerjakan"
                          value={approvalTargetDate}
                          dataDates={paDatesWithData}
                          compact
                          onChange={setApprovalTargetDate}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setApprovalTargetDate(prevEffectiveDate)
                          }
                          className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            approvalTargetDate === prevEffectiveDate
                              ? 'bg-[#D4A853] text-[#081428] border-[#D4A853]'
                              : 'bg-[#132B52] hover:bg-[#193768] text-[#E7C675] border-[#254578]'
                          }`}
                        >
                          Kemarin ({prevEffectiveDate})
                        </button>
                        {approvalTargetDate !== effectiveDate && (
                          <button
                            type="button"
                            onClick={() => setApprovalTargetDate(effectiveDate)}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-[11px] font-semibold text-slate-200 cursor-pointer"
                          >
                            Reset ({effectiveDate})
                          </button>
                        )}
                      </div>
                      {approvalTargetDate &&
                        approvalTargetDate !== effectiveDate && (
                          <p className="text-[11px] text-amber-200 leading-relaxed">
                            Saat klik Approve, data shift ini akan dipindahkan ke
                            tanggal{' '}
                            <span className="font-bold tabular-nums">
                              {approvalTargetDate}
                            </span>{' '}
                            dan tanggal{' '}
                            <span className="font-bold tabular-nums">
                              {effectiveDate}
                            </span>{' '}
                            kembali kosong untuk input staf.
                          </p>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="text"
                        value={leaderNoteInput}
                        onChange={(e) => setLeaderNoteInput(e.target.value)}
                        placeholder="Catatan HK Leader saat approval (opsional)..."
                        className="flex-1 min-w-[220px] min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0E2242] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                      />
                      <button
                        type="button"
                        disabled={
                          approvingKey === `${effectiveDate}__${activeShift}`
                        }
                        onClick={() =>
                          void handleApproveShift(effectiveDate, activeShift)
                        }
                        className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        {approvingKey === `${effectiveDate}__${activeShift}` ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ShieldCheck className="w-4 h-4" />
                        )}
                        <span>
                          {approvalTargetDate &&
                          approvalTargetDate !== effectiveDate
                            ? `Pindahkan ke ${approvalTargetDate} & Approve`
                            : currentShiftSummary.status === 'pending_approval'
                              ? 'Approve Laporan Shift (Done)'
                              : `Approve Shift (${currentShiftSummary.submittedCount}/${currentShiftSummary.totalAreas} · ${Math.max(
                                  0,
                                  currentShiftSummary.totalAreas -
                                    currentShiftSummary.submittedCount
                                )} Pending)`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Submitted Areas Preview Table for Leader Verification */}
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-bold text-slate-200">
                    Detail Area & Foto Bukti ({currentShiftSummary.submittedCount}
                    /{currentShiftSummary.totalAreas} area):
                  </p>
                  <div className="divide-y divide-[#1E3A63] rounded-xl border border-[#1E3A63] bg-[#0E2242] overflow-hidden">
                    {leaderAreasForShift.map((area) => {
                      const sub = submissionMapForShift.get(area.id);
                      const openArea = leaderInspectAreaId === area.id;
                      const noCount = sub
                        ? Object.values(sub.answers).filter(
                            (a) => a.yesNo === 'no'
                          ).length
                        : 0;
                      return (
                        <div key={area.id} className="p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="text-xs font-bold text-[#E7C675] tabular-nums w-6">
                                {area.no}.
                              </span>
                              <span className="text-xs font-bold text-white">
                                {area.title}
                              </span>
                              {sub ? (
                                <span className="text-[11px] text-slate-300 tabular-nums">
                                  · {sub.staffName} ({sub.submittedTimeWita})
                                </span>
                              ) : (
                                <span className="text-[11px] text-amber-300 font-semibold">
                                  · Pending / Tidak Tuntas
                                </span>
                              )}
                              {noCount > 0 && (
                                <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 text-[10px] font-bold">
                                  {noCount} Temuan No
                                </span>
                              )}
                            </div>

                            {sub && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={movingDateKey === sub.id}
                                  onClick={() =>
                                    void handleMoveShiftDate({
                                      sourceDate: effectiveDate,
                                      targetDate:
                                        approvalTargetDate &&
                                        approvalTargetDate !== effectiveDate
                                          ? approvalTargetDate
                                          : prevEffectiveDate,
                                      shift: activeShift,
                                      submissionIds: [sub.id],
                                      label: `area ${area.title}`,
                                      stayOnSource: true,
                                    })
                                  }
                                  className="min-h-[32px] px-2.5 rounded-lg bg-[#0B1B36] hover:bg-[#193768] disabled:opacity-60 border border-[#254578] text-[11px] font-semibold text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                                  title="Pindahkan submission area ini ke tanggal lain (misal lembur lewat 00:00)"
                                >
                                  {movingDateKey === sub.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Calendar className="w-3 h-3" />
                                  )}
                                  <span>
                                    {approvalTargetDate &&
                                    approvalTargetDate !== effectiveDate
                                      ? `Pindah ke ${approvalTargetDate}`
                                      : 'Pindah ke Kemarin'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLeaderInspectAreaId((prev) =>
                                      prev === area.id ? null : area.id
                                    )
                                  }
                                  className="min-h-[32px] px-2.5 rounded-lg bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-[11px] font-semibold text-[#E7C675] cursor-pointer"
                                >
                                  {openArea ? 'Tutup Bukti' : 'Lihat Foto & Hasil'}
                                </button>
                              </div>
                            )}
                          </div>

                          {sub && openArea && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                              {(() => {
                                const shiftQs = getHkQuestionsForShift(area, activeShift);
                                const qIds = new Set(shiftQs.map((item) => item.id));
                                const extraQs = Object.entries(sub.answers || {})
                                  .filter(([id]) => !qIds.has(id))
                                  .map(([id, a]) => ({
                                    id,
                                    label: a.questionLabelSnapshot || id,
                                    type: a.questionTypeSnapshot,
                                  }));
                                return [...shiftQs, ...extraQs];
                              })().map((q) => {
                                const ans = sub.answers[q.id];
                                return (
                                  <div
                                    key={q.id}
                                    className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-2.5 flex items-start gap-3"
                                  >
                                    <HkPhotoThumb
                                      photoId={ans?.photoId}
                                      driveFileId={ans?.driveFileId}
                                      driveUrl={ans?.driveUrl}
                                      alt={`${area.title} - ${q.label}`}
                                      className="w-16 h-16 rounded-lg object-cover border border-[#254578] shrink-0"
                                      onPreview={(src, caption) =>
                                        setPreviewPhoto({ src, caption })
                                      }
                                    />
                                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                                      <p className="font-semibold text-white">
                                        {q.label}
                                      </p>
                                      {normalizeHkPaQuestionType(q.type) ===
                                        'text' ||
                                      ans?.questionTypeSnapshot === 'text' ||
                                      (Boolean(ans?.textValue) &&
                                        !ans?.yesNo) ? (
                                        <div className="space-y-1">
                                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/20 text-sky-200">
                                            JAWABAN TEKS
                                          </span>
                                          <p className="text-xs text-slate-100 whitespace-pre-wrap break-words">
                                            {ans?.textValue || '-'}
                                          </p>
                                        </div>
                                      ) : (
                                        <span
                                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                                            ans?.yesNo === 'yes'
                                              ? 'bg-emerald-500/20 text-emerald-200'
                                              : 'bg-rose-500/20 text-rose-200'
                                          }`}
                                        >
                                          {ans?.yesNo === 'yes' ? 'YES' : 'NO'}
                                        </span>
                                      )}
                                      {ans?.remark && (
                                        <p className="text-[11px] text-slate-300">
                                          Catatan: {ans.remark}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Activity History Log */}
          {snapshot.history.length > 0 && (
            <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <HistoryIcon className="w-4 h-4 text-[#E7C675]" />
                <span>Riwayat Aktivitas PA & Approval</span>
              </h3>
              <div className="divide-y divide-[#1E3A63] max-h-64 overflow-y-auto">
                {snapshot.history.slice(0, 25).map((h) => (
                  <div
                    key={h.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white">{h.action}</p>
                      <p className="text-slate-300">{h.summary}</p>
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {new Date(h.timestamp).toLocaleString('id-ID', {
                        timeZone: 'Asia/Makassar',
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      WITA
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* UNIFIED REPORT MENU (PA + ROOM INSPECTION)                           */}
      {/* ==================================================================== */}
      {activeSubTab === 'report' && (canPa || canRoom) && snapshot && (
        <div className="space-y-4">
          <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center">
                  <FileSpreadsheet className="w-4.5 h-4.5 text-[#E7C675]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Report Housekeeping
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Pilih jenis report di samping · Mendukung filter, sort by, download Excel, PDF, &amp; Print
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {canPa && (
                  <button
                    type="button"
                    onClick={() => setReportSource('pa')}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      reportSource === 'pa'
                        ? 'bg-[#D4A853] text-[#081428]'
                        : 'bg-[#132B52] text-slate-200 border border-[#254578] hover:bg-[#193768]'
                    }`}
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>Public Area (PA)</span>
                  </button>
                )}
                {canRoom && (
                  <button
                    type="button"
                    onClick={() => setReportSource('room')}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      reportSource === 'room'
                        ? 'bg-[#D4A853] text-[#081428]'
                        : 'bg-[#132B52] text-slate-200 border border-[#254578] hover:bg-[#193768]'
                    }`}
                  >
                    <BedDouble className="w-3.5 h-3.5" />
                    <span>Room Inspection</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {reportSource === 'pa' && canPa && (
            <HkReportPrintView
              todayDate={snapshot.todayDate}
              reportDate={effectiveDate}
              areas={areas}
              submissions={snapshot.reportSubmissions}
              approvals={snapshot.reportApprovals}
              paDatesWithData={paDatesWithData}
              onApplyFilter={handleApplyReportFilter}
            />
          )}

          {reportSource === 'room' && canRoom && (
            <HkRoomInspectionPanel
              user={user}
              snapshot={snapshot}
              canRoom={canRoom}
              canRoomLeader={canRoomLeader}
              canSettings={canSettings}
              currentActorKey={currentActorKey}
              onSnapshotUpdate={(next) => {
                setSnapshot(next);
                syncSheetsStateFromSnapshot(next);
              }}
              onPreviewPhoto={(photo) => setPreviewPhoto(photo)}
              onNotify={(msg) => setNotice(msg)}
              onError={(msg) => setError(msg)}
              reportOnly
            />
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-MENU TOP-LEVEL: PENGATURAN HK                                    */}
      {/* ==================================================================== */}
      {activeSubTab === 'settings' && canSettings && snapshot && (
        <div className="space-y-4">
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-[#E7C675]" />
                <span>Pengaturan Jam Shift HK PA</span>
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Atur jam mulai dan selesai tiap shift (WITA). Checklist staf terkunci otomatis 1 jam setelah shift selesai, lalu notifikasi otomatis terkirim ke HK Leader (termasuk peringatan jika progress 0 area / workflow tidak berjalan).
              </p>
            </div>
            <form
              onSubmit={(e) => void handleSaveShiftSchedule(e)}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {HK_SHIFTS.map((shiftMeta) => {
                  const range = shiftScheduleDraft[shiftMeta.key];
                  const preview = computeShiftCutoffPreview(
                    range.start,
                    range.end
                  );
                  return (
                    <div
                      key={shiftMeta.key}
                      className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#E7C675]">
                          {shiftMeta.label}
                        </span>
                        {preview.isOvernight && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-200">
                            Lintas Hari
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="space-y-1">
                          <span className="block text-[11px] text-slate-300">
                            Mulai (WITA)
                          </span>
                          <input
                            type="time"
                            required
                            value={range.start}
                            onChange={(e) =>
                              setShiftScheduleDraft((prev) => ({
                                ...prev,
                                [shiftMeta.key]: {
                                  ...prev[shiftMeta.key],
                                  start: e.target.value,
                                },
                              }))
                            }
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0E2242] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="block text-[11px] text-slate-300">
                            Selesai (WITA)
                          </span>
                          <input
                            type="time"
                            required
                            value={range.end}
                            onChange={(e) =>
                              setShiftScheduleDraft((prev) => ({
                                ...prev,
                                [shiftMeta.key]: {
                                  ...prev[shiftMeta.key],
                                  end: e.target.value,
                                },
                              }))
                            }
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0E2242] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                          />
                        </label>
                      </div>
                      <p className="text-[11px] text-slate-300">
                        Kunci &amp; Notif (+1 jam):{' '}
                        <span className="font-semibold text-amber-300 tabular-nums">
                          {preview.cutoffLabel}
                        </span>
                      </p>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-[11px] text-slate-400">
                  Untuk shift lintas hari (mis. Malam 23:00–07:00), pada jam 00:00–07:00 sistem otomatis membuka tanggal hari sebelumnya agar tim menyelesaikan Shift Malam lebih dulu sebelum Shift Pagi.
                </p>
                <button
                  type="submit"
                  disabled={savingShiftSchedule}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {savingShiftSchedule ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Simpan Jam Shift</span>
                </button>
              </div>
            </form>
          </section>

          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Settings className="w-5 h-5 text-[#E7C675]" />
                <span>Pengaturan Area & Pertanyaan HK PA</span>
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Tambah, edit, urutkan, atau hapus pertanyaan checklist. Setiap pertanyaan dapat ditampilkan di semua section atau khusus section tertentu (Pagi, Sore, Malam, atau kombinasinya).
              </p>
            </div>

            {/* Add New Area Form */}
            <form
              onSubmit={(e) => void handleAddArea(e)}
              className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3.5 sm:p-4 space-y-3"
            >
              <p className="text-xs font-bold text-[#E7C675]">
                + Tambah Area Public Baru
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newAreaTitle}
                  onChange={(e) => setNewAreaTitle(e.target.value)}
                  placeholder="Nama Area Baru (contoh: Corridor LT4)"
                  required
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0E2242] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
                <input
                  type="text"
                  value={newAreaQuestion}
                  onChange={(e) => setNewAreaQuestion(e.target.value)}
                  placeholder="Pertanyaan pertama (contoh: Vacuum & dusting list)"
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0E2242] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={addingArea || !newAreaTitle.trim()}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {addingArea ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span>Tambah Area PA</span>
                </button>
              </div>
            </form>

            {/* Areas & Questions Editor */}
            <div className="space-y-3">
              {areas.map((area, areaIdx) => {
                const isOpen = settingsExpandedAreaId === area.id;
                const isEditingTitle = editingAreaId === area.id;
                const isConfirmDelete = confirmDeleteAreaId === area.id;

                return (
                  <div
                    key={area.id}
                    className="rounded-2xl border border-[#1E3A63] bg-[#0B1B36] overflow-hidden"
                  >
                    <div className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="w-7 h-7 rounded-lg bg-[#132B52] border border-[#254578] text-xs font-bold text-[#E7C675] tabular-nums flex items-center justify-center shrink-0">
                          {area.no}
                        </span>
                        {isEditingTitle ? (
                          <div className="flex flex-wrap items-center gap-2 flex-1">
                            <input
                              type="text"
                              value={editAreaTitleInput}
                              onChange={(e) =>
                                setEditAreaTitleInput(e.target.value)
                              }
                              className="min-h-[36px] px-3 py-1 rounded-lg bg-[#0E2242] border border-[#D4A853] text-xs text-white flex-1 min-w-[160px]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                void handleSaveAreaRename(area.id)
                              }
                              className="min-h-[36px] px-3 rounded-lg bg-[#D4A853] text-[#081428] text-xs font-bold cursor-pointer"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingAreaId(null)}
                              className="min-h-[36px] px-3 rounded-lg bg-[#132B52] text-slate-300 text-xs cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">
                              {area.title}
                            </p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {area.questions.length} pertanyaan checklist
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={areaIdx === 0 || settingsBusyId === area.id}
                          onClick={() => void handleMoveArea(area.id, 'up')}
                          aria-label="Naikkan urutan area"
                          className="min-h-[34px] min-w-[34px] rounded-lg bg-[#132B52] border border-[#254578] text-slate-200 hover:text-white inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={
                            areaIdx === areas.length - 1 ||
                            settingsBusyId === area.id
                          }
                          onClick={() => void handleMoveArea(area.id, 'down')}
                          aria-label="Turunkan urutan area"
                          className="min-h-[34px] min-w-[34px] rounded-lg bg-[#132B52] border border-[#254578] text-slate-200 hover:text-white inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAreaId(area.id);
                            setEditAreaTitleInput(area.title);
                          }}
                          aria-label="Ubah nama area"
                          className="min-h-[34px] min-w-[34px] rounded-lg bg-[#132B52] border border-[#254578] text-slate-200 hover:text-white inline-flex items-center justify-center cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        {isConfirmDelete ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteArea(area.id)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Yakin Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAreaId(null)}
                              className="min-h-[34px] px-2 rounded-lg bg-[#132B52] text-slate-300 text-[11px] cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAreaId(area.id)}
                            aria-label="Hapus area"
                            className="min-h-[34px] min-w-[34px] rounded-lg border border-red-400/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setSettingsExpandedAreaId((prev) =>
                              prev === area.id ? null : area.id
                            )
                          }
                          className="min-h-[34px] px-3 rounded-lg bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-xs font-semibold text-[#E7C675] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{isOpen ? 'Tutup' : 'Kelola Pertanyaan'}</span>
                          {isOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="p-3.5 sm:p-4 pt-2 border-t border-[#1E3A63] bg-[#0E2242]/80 space-y-3">
                        <div className="space-y-2">
                          {area.questions.map((q, qIdx) => {
                            const isEditingQ =
                              editingQuestion?.areaId === area.id &&
                              editingQuestion?.questionId === q.id;
                            return (
                              <div
                                key={q.id}
                                className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-3 flex flex-wrap items-center justify-between gap-2"
                              >
                                {isEditingQ ? (
                                  <div className="flex flex-wrap items-center gap-2 flex-1">
                                    <input
                                      type="text"
                                      value={editingQuestion.label}
                                      onChange={(e) =>
                                        setEditingQuestion({
                                          ...editingQuestion,
                                          label: e.target.value,
                                        })
                                      }
                                      className="min-h-[36px] px-3 py-1 rounded-lg bg-[#0E2242] border border-[#D4A853] text-xs text-white flex-1 min-w-[200px]"
                                    />
                                    <select
                                      value={editingQuestion.type}
                                      onChange={(e) => {
                                        const nextType = e.target
                                          .value as HkPaQuestionType;
                                        const nextPhotoMode: HkPaPhotoMode =
                                          nextType === 'text'
                                            ? isHkPhotoModeRequiredFlag(
                                                editingQuestion.photoMode
                                              )
                                              ? 'required'
                                              : 'optional'
                                            : editingQuestion.photoMode;
                                        setEditingQuestion({
                                          ...editingQuestion,
                                          type: nextType,
                                          photoMode: nextPhotoMode,
                                          photoRequired:
                                            isHkPhotoModeRequiredFlag(
                                              nextPhotoMode
                                            ),
                                        });
                                      }}
                                      aria-label="Jenis jawaban pertanyaan"
                                      className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#0E2242] border border-[#254578] text-xs text-white"
                                    >
                                      {HK_PA_QUESTION_TYPE_OPTIONS.map((opt) => (
                                        <option
                                          key={opt.value}
                                          value={opt.value}
                                        >
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                    {editingQuestion.type === 'text' && (
                                      <select
                                        value={
                                          editingQuestion.required
                                            ? 'required'
                                            : 'optional'
                                        }
                                        onChange={(e) =>
                                          setEditingQuestion({
                                            ...editingQuestion,
                                            required:
                                              e.target.value === 'required',
                                          })
                                        }
                                        aria-label="Status wajib jawaban teks"
                                        className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#0E2242] border border-[#254578] text-xs text-white"
                                      >
                                        <option value="required">
                                          Jawaban Wajib
                                        </option>
                                        <option value="optional">
                                          Jawaban Opsional
                                        </option>
                                      </select>
                                    )}
                                    <select
                                      value={
                                        editingQuestion.type === 'text'
                                          ? isHkPhotoModeRequiredFlag(
                                              editingQuestion.photoMode
                                            )
                                            ? 'required'
                                            : 'optional'
                                          : editingQuestion.photoMode
                                      }
                                      onChange={(e) => {
                                        const nextMode = e.target
                                          .value as HkPaPhotoMode;
                                        setEditingQuestion({
                                          ...editingQuestion,
                                          photoMode: nextMode,
                                          photoRequired:
                                            isHkPhotoModeRequiredFlag(nextMode),
                                        });
                                      }}
                                      aria-label="Aturan upload foto"
                                      className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#0E2242] border border-[#254578] text-xs text-white"
                                    >
                                      {editingQuestion.type === 'text' ? (
                                        <>
                                          <option value="required">
                                            Foto Wajib
                                          </option>
                                          <option value="optional">
                                            Foto Opsional
                                          </option>
                                        </>
                                      ) : (
                                        HK_PA_PHOTO_MODE_OPTIONS.map((opt) => (
                                          <option
                                            key={opt.value}
                                            value={opt.value}
                                          >
                                            {opt.label}
                                          </option>
                                        ))
                                      )}
                                    </select>
                                    <div
                                      role="group"
                                      aria-label="Pilih section shift untuk pertanyaan"
                                      className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#0E2242] border border-[#254578] p-1"
                                    >
                                      {(() => {
                                        const normalizedEditShifts =
                                          normalizeHkPaQuestionShifts(
                                            editingQuestion.shifts
                                          );
                                        const allSelected =
                                          isHkAllShiftsSelected(
                                            normalizedEditShifts
                                          );
                                        return (
                                          <>
                                            <button
                                              type="button"
                                              aria-pressed={allSelected}
                                              onClick={() =>
                                                setEditingQuestion((prev) =>
                                                  prev
                                                    ? {
                                                        ...prev,
                                                        shifts: [
                                                          ...HK_SHIFT_KEYS,
                                                        ],
                                                      }
                                                    : prev
                                                )
                                              }
                                              className={`min-h-[28px] px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                                allSelected
                                                  ? 'bg-[#D4A853] text-[#081428]'
                                                  : 'text-slate-300 hover:bg-[#132B52] hover:text-white'
                                              }`}
                                            >
                                              {allSelected && (
                                                <Check className="w-3 h-3" />
                                              )}
                                              Semua
                                            </button>
                                            {HK_SHIFTS.map((s) => {
                                              const active =
                                                !allSelected &&
                                                normalizedEditShifts.includes(
                                                  s.key
                                                );
                                              return (
                                                <button
                                                  key={s.key}
                                                  type="button"
                                                  aria-pressed={active}
                                                  onClick={() =>
                                                    setEditingQuestion((prev) =>
                                                      prev
                                                        ? {
                                                            ...prev,
                                                            shifts:
                                                              toggleShiftSelection(
                                                                prev.shifts,
                                                                s.key
                                                              ),
                                                          }
                                                        : prev
                                                    )
                                                  }
                                                  className={`min-h-[28px] px-2 rounded-md text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                                    active
                                                      ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                                                      : 'border-transparent text-slate-300 hover:bg-[#132B52] hover:text-white'
                                                  }`}
                                                >
                                                  {active && (
                                                    <Check className="w-3 h-3" />
                                                  )}
                                                  {s.shortLabel}
                                                </button>
                                              );
                                            })}
                                            <span className="px-1.5 text-[10px] font-semibold text-[#E7C675]">
                                              {formatHkQuestionShiftsLabel(
                                                normalizedEditShifts
                                              )}
                                            </span>
                                          </>
                                        );
                                      })()}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleSaveQuestionEdit()
                                      }
                                      className="min-h-[34px] px-3 rounded-lg bg-[#D4A853] text-[#081428] text-xs font-bold cursor-pointer"
                                    >
                                      Simpan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingQuestion(null)}
                                      className="min-h-[34px] px-3 rounded-lg bg-[#132B52] text-slate-300 text-xs cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <p className="text-xs font-semibold text-white">
                                        {qIdx + 1}. {q.label}
                                      </p>
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {normalizeHkPaQuestionType(q.type) ===
                                        'text' ? (
                                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/45 text-sky-200">
                                            Isian Teks ·{' '}
                                            {q.required === false
                                              ? 'Opsional'
                                              : 'Wajib'}
                                          </span>
                                        ) : (
                                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#132B52] border border-[#254578] text-slate-300">
                                            Yes/No
                                          </span>
                                        )}
                                        <span
                                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                            normalizeHkPaQuestionType(
                                              q.type
                                            ) !== 'text' &&
                                            q.photoMode &&
                                            q.photoMode !== 'required' &&
                                            q.photoMode !== 'optional'
                                              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                              : q.photoRequired
                                                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                                                : 'bg-slate-500/15 border-slate-400/35 text-slate-300'
                                          }`}
                                        >
                                          {getHkPhotoModeShortLabel(q)}
                                        </span>
                                        <span
                                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                                            isHkAllShiftsSelected(q.shifts)
                                              ? 'bg-[#132B52] border-[#254578] text-slate-300'
                                              : 'bg-[#D4A853]/15 border-[#D4A853]/45 text-[#E7C675]'
                                          }`}
                                        >
                                          {formatHkQuestionShiftsLabel(q.shifts)}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={qIdx === 0}
                                        onClick={() =>
                                          void handleMoveQuestion(
                                            area.id,
                                            q.id,
                                            'up'
                                          )
                                        }
                                        aria-label="Naikkan pertanyaan"
                                        className="min-h-[32px] min-w-[32px] rounded-lg bg-[#132B52] border border-[#254578] text-slate-200 disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={
                                          qIdx === area.questions.length - 1
                                        }
                                        onClick={() =>
                                          void handleMoveQuestion(
                                            area.id,
                                            q.id,
                                            'down'
                                          )
                                        }
                                        aria-label="Turunkan pertanyaan"
                                        className="min-h-[32px] min-w-[32px] rounded-lg bg-[#132B52] border border-[#254578] text-slate-200 disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const qType =
                                            normalizeHkPaQuestionType(q.type);
                                          const rawMode =
                                            normalizeHkPaPhotoMode(
                                              q.photoMode,
                                              q.photoRequired
                                            );
                                          const photoMode: HkPaPhotoMode =
                                            qType === 'text'
                                              ? isHkPhotoModeRequiredFlag(
                                                  rawMode
                                                )
                                                ? 'required'
                                                : 'optional'
                                              : rawMode;
                                          setEditingQuestion({
                                            areaId: area.id,
                                            questionId: q.id,
                                            label: q.label,
                                            type: qType,
                                            required: q.required !== false,
                                            photoRequired:
                                              isHkPhotoModeRequiredFlag(
                                                photoMode
                                              ),
                                            photoMode,
                                            shifts: normalizeHkPaQuestionShifts(
                                              q.shifts
                                            ),
                                          });
                                        }}
                                        aria-label="Edit pertanyaan"
                                        className="min-h-[32px] min-w-[32px] rounded-lg bg-[#132B52] border border-[#254578] text-slate-200 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={area.questions.length <= 1}
                                        onClick={() =>
                                          void handleDeleteQuestion(
                                            area.id,
                                            q.id
                                          )
                                        }
                                        aria-label="Hapus pertanyaan"
                                        title={
                                          area.questions.length <= 1
                                            ? 'Minimal 1 pertanyaan per area'
                                            : 'Hapus pertanyaan ini'
                                        }
                                        className="min-h-[32px] min-w-[32px] rounded-lg border border-red-400/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Add Question Inline Form */}
                        <div className="pt-2 border-t border-[#1E3A63] flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={newQuestionByArea[area.id] || ''}
                            onChange={(e) =>
                              setNewQuestionByArea((prev) => ({
                                ...prev,
                                [area.id]: e.target.value,
                              }))
                            }
                            placeholder={`Tambah pertanyaan baru di ${area.title}...`}
                            className="flex-1 min-w-[200px] min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                          />
                          <select
                            value={
                              newQuestionTypeByArea[area.id] ?? 'yes_no'
                            }
                            onChange={(e) => {
                              const nextType = e.target
                                .value as HkPaQuestionType;
                              setNewQuestionTypeByArea((prev) => ({
                                ...prev,
                                [area.id]: nextType,
                              }));
                              if (nextType === 'text') {
                                const currentMode =
                                  newQuestionPhotoModeByArea[area.id] ??
                                  'required';
                                setNewQuestionPhotoModeByArea((prev) => ({
                                  ...prev,
                                  [area.id]: isHkPhotoModeRequiredFlag(
                                    currentMode
                                  )
                                    ? 'required'
                                    : 'optional',
                                }));
                              }
                            }}
                            aria-label="Jenis jawaban pertanyaan baru"
                            className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                          >
                            {HK_PA_QUESTION_TYPE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          {(newQuestionTypeByArea[area.id] ?? 'yes_no') ===
                            'text' && (
                            <select
                              value={
                                (newQuestionRequiredByArea[area.id] ?? true)
                                  ? 'required'
                                  : 'optional'
                              }
                              onChange={(e) =>
                                setNewQuestionRequiredByArea((prev) => ({
                                  ...prev,
                                  [area.id]: e.target.value === 'required',
                                }))
                              }
                              aria-label="Status wajib jawaban teks baru"
                              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                            >
                              <option value="required">Jawaban Wajib</option>
                              <option value="optional">Jawaban Opsional</option>
                            </select>
                          )}
                          <select
                            value={
                              (newQuestionTypeByArea[area.id] ?? 'yes_no') ===
                              'text'
                                ? isHkPhotoModeRequiredFlag(
                                    newQuestionPhotoModeByArea[area.id] ??
                                      'required'
                                  )
                                  ? 'required'
                                  : 'optional'
                                : (newQuestionPhotoModeByArea[area.id] ??
                                  'required')
                            }
                            onChange={(e) =>
                              setNewQuestionPhotoModeByArea((prev) => ({
                                ...prev,
                                [area.id]: e.target.value as HkPaPhotoMode,
                              }))
                            }
                            aria-label="Aturan foto pertanyaan baru"
                            className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                          >
                            {(newQuestionTypeByArea[area.id] ?? 'yes_no') ===
                            'text' ? (
                              <>
                                <option value="required">Foto Wajib</option>
                                <option value="optional">Foto Opsional</option>
                              </>
                            ) : (
                              HK_PA_PHOTO_MODE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))
                            )}
                          </select>
                          <div
                            role="group"
                            aria-label="Section shift pertanyaan baru"
                            className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[#0B1B36] border border-[#254578] p-1"
                          >
                            {(() => {
                              const currentShifts = normalizeHkPaQuestionShifts(
                                newQuestionShiftsByArea[area.id]
                              );
                              const allSelected =
                                isHkAllShiftsSelected(currentShifts);
                              return (
                                <>
                                  <button
                                    type="button"
                                    aria-pressed={allSelected}
                                    onClick={() =>
                                      setNewQuestionShiftsByArea((prev) => ({
                                        ...prev,
                                        [area.id]: [...HK_SHIFT_KEYS],
                                      }))
                                    }
                                    className={`min-h-[28px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                      allSelected
                                        ? 'bg-[#D4A853] text-[#081428]'
                                        : 'text-slate-300 hover:bg-[#132B52] hover:text-white'
                                    }`}
                                  >
                                    {allSelected && (
                                      <Check className="w-3 h-3" />
                                    )}
                                    Semua
                                  </button>
                                  {HK_SHIFTS.map((s) => {
                                    const active =
                                      !allSelected &&
                                      currentShifts.includes(s.key);
                                    return (
                                      <button
                                        key={s.key}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() =>
                                          setNewQuestionShiftsByArea((prev) => ({
                                            ...prev,
                                            [area.id]: toggleShiftSelection(
                                              normalizeHkPaQuestionShifts(
                                                prev[area.id]
                                              ),
                                              s.key
                                            ),
                                          }))
                                        }
                                        className={`min-h-[28px] px-2 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                          active
                                            ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                                            : 'border-transparent text-slate-300 hover:bg-[#132B52] hover:text-white'
                                        }`}
                                      >
                                        {active && (
                                          <Check className="w-3 h-3" />
                                        )}
                                        {s.shortLabel}
                                      </button>
                                    );
                                  })}
                                  <span className="px-1.5 text-[10px] font-semibold text-[#E7C675]">
                                    {formatHkQuestionShiftsLabel(currentShifts)}
                                  </span>
                                </>
                              );
                            })()}
                          </div>
                          <button
                            type="button"
                            disabled={
                              !(newQuestionByArea[area.id] || '').trim() ||
                              settingsBusyId === area.id
                            }
                            onClick={() => void handleAddQuestion(area.id)}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Tambah Pertanyaan</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-4 py-3 text-xs text-slate-300 flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-[#E7C675] shrink-0" />
            <span>
              Pengaturan koneksi Google Spreadsheet untuk modul Housekeeping kini dipusatkan di menu{' '}
              <strong className="text-[#E7C675]">IT → Database</strong>.
            </span>
          </div>
        </div>
      )}

      {/* Lightbox Photo Preview */}
      {previewPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau Foto Bukti PA"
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
