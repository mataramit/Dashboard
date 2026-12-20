import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  History as HistoryIcon,
  Image as ImageIcon,
  ListChecks,
  Loader2,
  Lock,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  getModPhotoConditionShortLabel,
  MOD_PHOTO_CONDITION_OPTIONS,
  MOD_SECTIONS_TEMPLATE,
  normalizeModPhotoConditionMode,
  resolveModPhotoRequirement,
  type ModPhotoConditionMode,
  type ModQuestionTemplate,
  type ModQuestionType,
  type ModSectionTemplate,
  type ModSubSectionTemplate,
  type ModVerificationType,
} from '../../data/modTemplate';
import {
  connectGoogleDriveWithPopup,
  getInMemoryDriveAccessToken,
  type AuthUserSession,
} from '../../services/authClient';
import { uploadModPhotoToGoogleDrive } from '../../services/googleDriveModService';
import { GoogleDriveAuthExpiredError } from '../../services/googleDriveSignageService';
import {
  createModQuestion,
  createModSection,
  createModSubSection,
  deleteModQuestion,
  deleteModSchedule,
  deleteModSection,
  deleteModSubmission,
  deleteModSubSection,
  fetchModState,
  moveModQuestion,
  pullModSheets,
  regenerateModTargetQr,
  saveModSchedule,
  saveModSheetsConfig,
  submitModSubSection,
  syncModSheetsNow,
  testModSheetsConnection,
  updateModQuestion,
  updateModSection,
  updateModSubSection,
  updateModTargetConfig,
  type ModAnswerEntry,
  type ModHistoryCategory,
  type ModSnapshot,
  type ModSubSectionSubmission,
} from '../../services/modClient';
import {
  addDaysToYmd,
  evaluateModActiveWindow,
  formatModActiveHoursLabel,
  getClientWitaDateAndTime,
  normalizeModDayOffset,
  normalizeModHHMM,
} from '../../utils/modScheduleUtils';
import type { SupportedLocale } from '../../types/fleet';
import { FeatureManualButton } from '../FeatureManualButton';
import { SpreadsheetSyncPanel } from '../SpreadsheetSyncPanel';
import { ModReportPrintView } from './ModReportPrintView';
import { ModVerificationModal } from './ModVerificationModal';

export type ModTabKey = 'checklist' | 'report' | 'history' | 'settings';

interface ModWorkspaceProps {
  user: AuthUserSession | null;
  locale?: SupportedLocale;
  requestedReport?: {
    tab: ModTabKey;
    date?: string;
    nonce: number;
  } | null;
}

type ChecklistFilter = 'all' | 'pending' | 'ready' | 'done';

interface ActiveVerificationSession {
  verificationToken: string;
  verifiedAt: string;
  detectedSummary: string;
  method: ModVerificationType;
}

const HISTORY_LABELS: Record<ModHistoryCategory, string> = {
  mod_submit: 'Submit MOD',
  mod_target_update: 'Target Verifikasi',
  mod_qr_regenerate: 'QR Acak',
  mod_submission_delete: 'Hapus Data',
  mod_template_update: 'Section & Pertanyaan',
  mod_schedule_update: 'Jadwal MOD',
  sheets_sync: 'Spreadsheet',
};

const QUESTION_TYPE_LABELS: Record<ModQuestionType, string> = {
  yes_no: 'Yes / No + Remark',
  text: 'Teks / Isian',
  photo: 'Upload Foto',
};

function formatDateTimeWita(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

async function compressModImageToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File gambar tidak dapat dibaca atau rusak.'));
      el.src = objectUrl;
    });

    const maxDim = 760;
    const scale = Math.min(
      1,
      maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
    );
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    if (dataUrl.length > 150_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > 170_000) {
      const smallerCanvas = document.createElement('canvas');
      smallerCanvas.width = Math.max(1, Math.round(width * 0.72));
      smallerCanvas.height = Math.max(1, Math.round(height * 0.72));
      const smallCtx = smallerCanvas.getContext('2d');
      if (smallCtx) {
        smallCtx.drawImage(canvas, 0, 0, smallerCanvas.width, smallerCanvas.height);
        dataUrl = smallerCanvas.toDataURL('image/jpeg', 0.62);
      }
    }
    if (!dataUrl.startsWith('data:image/')) {
      throw new Error('Gagal mengonversi foto ke format gambar.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const ModWorkspace: React.FC<ModWorkspaceProps> = ({
  user,
  locale = 'id',
  requestedReport = null,
}) => {
  const perms = user?.permissions ?? [];
  const canManageSettings = perms.includes('mod-settings');
  const canInspect = perms.includes('mod') || canManageSettings;

  const [activeTab, setActiveTab] = useState<ModTabKey>('checklist');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [snapshot, setSnapshot] = useState<ModSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Checklist Navigation & State
  const [activeSectionId, setActiveSectionId] = useState<string>(
    MOD_SECTIONS_TEMPLATE[0]?.id || 'sec_project'
  );
  const [activeSubId, setActiveSubId] = useState<string>(
    MOD_SECTIONS_TEMPLATE[0]?.subSections[0]?.id || 'sub_1'
  );
  const [checklistFilter, setChecklistFilter] = useState<ChecklistFilter>('all');
  const [checklistSearch, setChecklistSearch] = useState('');

  // Active 2-stage Verification state per subSectionId + 1x-per-section face pass
  const [verifyModalSub, setVerifyModalSub] =
    useState<ModSubSectionTemplate | null>(null);
  const [faceVerifiedSections, setFaceVerifiedSections] = useState<
    Record<string, string>
  >({});
  const [verifiedSessions, setVerifiedSessions] = useState<
    Record<string, ActiveVerificationSession>
  >({});

  // Draft form answers keyed by subSectionId -> questionId -> ModAnswerEntry
  const [draftAnswers, setDraftAnswers] = useState<
    Record<string, Record<string, ModAnswerEntry>>
  >({});
  const [submittingSub, setSubmittingSub] = useState(false);
  const [uploadingPhotoKey, setUploadingPhotoKey] = useState<string | null>(null);

  // Admin Delete submission state
  const [deleteTargetSubId, setDeleteTargetSubId] = useState<string | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deletingSubmission, setDeletingSubmission] = useState(false);

  // History filters
  const [historyFilter, setHistoryFilter] = useState<'all' | ModHistoryCategory>(
    'all'
  );
  const [historySearch, setHistorySearch] = useState('');

  // Admin MOD Settings (Targets, Active Hours, QR & Daily Roster)
  const [witaNow, setWitaNow] = useState(() => getClientWitaDateAndTime());
  const [scheduleDateInput, setScheduleDateInput] = useState('');
  const [scheduleUserKeyInput, setScheduleUserKeyInput] = useState('');
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [deletingScheduleDate, setDeletingScheduleDate] = useState<string | null>(null);

  const [settingsSectionFilter, setSettingsSectionFilter] = useState<string>('all');
  const [settingsSearch, setSettingsSearch] = useState('');
  const [editingTargetSubId, setEditingTargetSubId] = useState<string>('sub_1');
  const [editVerifType, setEditVerifType] =
    useState<ModVerificationType>('photo');
  const [editTargetLabel, setEditTargetLabel] = useState('');
  const [editTargetDesc, setEditTargetDesc] = useState('');
  const [editExpectedCode, setEditExpectedCode] = useState('');
  const [editActiveDayOffset, setEditActiveDayOffset] = useState<0 | 1>(0);
  const [editActiveStartTime, setEditActiveStartTime] = useState('');
  const [editActiveEndTime, setEditActiveEndTime] = useState('');
  const [editRefUrl, setEditRefUrl] = useState('');
  const [editRefId, setEditRefId] = useState('');
  const [editRefName, setEditRefName] = useState('');
  const [clearRefImage, setClearRefImage] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const [uploadingRefPhoto, setUploadingRefPhoto] = useState(false);
  const [refPhotoError, setRefPhotoError] = useState<string | null>(null);
  const [refPhotoNotice, setRefPhotoNotice] = useState<string | null>(null);
  const [qrPreviewDataUrl, setQrPreviewDataUrl] = useState<string | null>(null);
  const [regeneratingQr, setRegeneratingQr] = useState(false);

  // Admin MOD Template Editor (Sections, Sub-Sections, Questions)
  const [tmplSectionId, setTmplSectionId] = useState<string>(
    MOD_SECTIONS_TEMPLATE[0]?.id || 'sec_project'
  );
  const [tmplSubId, setTmplSubId] = useState<string>(
    MOD_SECTIONS_TEMPLATE[0]?.subSections[0]?.id || 'sub_1'
  );
  const [showAddSection, setShowAddSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [editSectionTitle, setEditSectionTitle] = useState('');
  const [showDeleteSection, setShowDeleteSection] = useState(false);
  const [deleteSectionReason, setDeleteSectionReason] = useState('');

  const [showAddSubSection, setShowAddSubSection] = useState(false);
  const [newSubNo, setNewSubNo] = useState('');
  const [newSubTitle, setNewSubTitle] = useState('');
  const [newSubInstruction, setNewSubInstruction] = useState('');
  const [newSubFirstQLabel, setNewSubFirstQLabel] = useState('');
  const [newSubFirstQType, setNewSubFirstQType] =
    useState<ModQuestionType>('yes_no');
  const [newSubFirstQRequired, setNewSubFirstQRequired] = useState(true);

  const [editSubNo, setEditSubNo] = useState('');
  const [editSubSectionId, setEditSubSectionId] = useState('');
  const [editSubTitle, setEditSubTitle] = useState('');
  const [editSubInstruction, setEditSubInstruction] = useState('');
  const [showDeleteSubSection, setShowDeleteSubSection] = useState(false);
  const [deleteSubSectionReason, setDeleteSubSectionReason] = useState('');

  const [newQLabel, setNewQLabel] = useState('');
  const [newQType, setNewQType] = useState<ModQuestionType>('yes_no');
  const [newQMaxMb, setNewQMaxMb] = useState('10');
  const [newQRequired, setNewQRequired] = useState(true);
  const [newQPhotoMode, setNewQPhotoMode] =
    useState<ModPhotoConditionMode>('always_optional');
  const [newQPhotoDependsOn, setNewQPhotoDependsOn] = useState('');
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [editQLabel, setEditQLabel] = useState('');
  const [editQType, setEditQType] = useState<ModQuestionType>('yes_no');
  const [editQMaxMb, setEditQMaxMb] = useState('10');
  const [editQRequired, setEditQRequired] = useState(false);
  const [editQPhotoMode, setEditQPhotoMode] =
    useState<ModPhotoConditionMode>('always_optional');
  const [editQPhotoDependsOn, setEditQPhotoDependsOn] = useState('');
  const [deletingQId, setDeletingQId] = useState<string | null>(null);
  const [deleteQReason, setDeleteQReason] = useState('');
  const [busyTemplateAction, setBusyTemplateAction] = useState(false);

  // Spreadsheet Sync state
  const [sheetsEnabled, setSheetsEnabled] = useState(false);
  const [sheetsUrl, setSheetsUrl] = useState('');
  const [sheetsSecretInput, setSheetsSecretInput] = useState('');
  const [sheetsClearSecret, setSheetsClearSecret] = useState(false);
  const [savingSheets, setSavingSheets] = useState(false);
  const [testingSheets, setTestingSheets] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [pullingSheets, setPullingSheets] = useState(false);

  const selectedDateRef = useRef<string>('');
  selectedDateRef.current = selectedDate;

  const hydrateSheetsForm = useCallback((snap: ModSnapshot) => {
    if (snap.sheetsSync) {
      setSheetsEnabled(snap.sheetsSync.enabled);
      setSheetsUrl(snap.sheetsSync.scriptUrl || '');
      setSheetsSecretInput('');
      setSheetsClearSecret(false);
    }
  }, []);

  const loadState = useCallback(
    async (dateOverride?: string, silent = false) => {
      if (!canInspect) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      setErrorMsg(null);
      try {
        const targetDate = dateOverride ?? (selectedDateRef.current || undefined);
        const snap = await fetchModState(targetDate);
        setSnapshot(snap);
        if (!selectedDateRef.current) {
          setSelectedDate(snap.selectedDate);
        }
        hydrateSheetsForm(snap);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Gagal memuat data MOD Report.'
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [canInspect, hydrateSheetsForm]
  );

  useEffect(() => {
    void loadState();
  }, [loadState]);

  useEffect(() => {
    if (!requestedReport) return;
    const allowedTab: ModTabKey =
      !canManageSettings &&
      (requestedReport.tab === 'history' || requestedReport.tab === 'settings')
        ? 'report'
        : requestedReport.tab;
    setActiveTab(allowedTab);
    if (requestedReport.date && /^\d{4}-\d{2}-\d{2}$/.test(requestedReport.date)) {
      selectedDateRef.current = requestedReport.date;
      setSelectedDate(requestedReport.date);
      setDeleteTargetSubId(null);
      setDeleteReason('');
      void loadState(requestedReport.date);
    }
  }, [canManageSettings, loadState, requestedReport]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setWitaNow(getClientWitaDateAndTime());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (snapshot) {
      setWitaNow(getClientWitaDateAndTime());
      if (!scheduleDateInput) {
        setScheduleDateInput(snapshot.selectedDate || snapshot.todayDate);
      }
    }
  }, [scheduleDateInput, snapshot]);

  const handleDateChange = async (nextDate: string) => {
    setSelectedDate(nextDate);
    setDeleteTargetSubId(null);
    setDeleteReason('');
    await loadState(nextDate);
  };

  // Submissions map for selected date
  const submissionMap = useMemo(() => {
    const map = new Map<string, ModSubSectionSubmission>();
    if (!snapshot) return map;
    for (const s of snapshot.reportSubmissions) {
      map.set(s.subSectionId, s);
    }
    return map;
  }, [snapshot]);

  const sections: ModSectionTemplate[] = useMemo(
    () =>
      snapshot?.sections && snapshot.sections.length > 0
        ? snapshot.sections
        : MOD_SECTIONS_TEMPLATE,
    [snapshot?.sections]
  );

  const subSectionMap = useMemo(() => {
    const map = new Map<string, ModSubSectionTemplate>();
    for (const sec of sections) {
      for (const sub of sec.subSections) {
        map.set(sub.id, sub);
      }
    }
    return map;
  }, [sections]);

  useEffect(() => {
    if (!canManageSettings && (activeTab === 'history' || activeTab === 'settings')) {
      setActiveTab('checklist');
    }
  }, [activeTab, canManageSettings]);

  // Keep selections valid when dynamic sections/sub-sections change
  useEffect(() => {
    const firstSec = sections[0];
    if (!firstSec) return;
    if (!sections.some((s) => s.id === activeSectionId)) {
      setActiveSectionId(firstSec.id);
    }
    if (!subSectionMap.has(activeSubId)) {
      const fallbackSub =
        sections.find((s) => s.id === activeSectionId)?.subSections[0] ||
        sections.flatMap((s) => s.subSections)[0];
      if (fallbackSub) {
        setActiveSubId(fallbackSub.id);
      }
    }
    if (!sections.some((s) => s.id === tmplSectionId)) {
      setTmplSectionId(firstSec.id);
    }
    if (!subSectionMap.has(tmplSubId)) {
      const sec = sections.find((s) => s.id === tmplSectionId) || firstSec;
      const fallbackSub =
        sec.subSections[0] || sections.flatMap((s) => s.subSections)[0];
      if (fallbackSub) {
        setTmplSubId(fallbackSub.id);
      }
    }
    if (!subSectionMap.has(editingTargetSubId)) {
      const fallbackSub = sections.flatMap((s) => s.subSections)[0];
      if (fallbackSub) {
        setEditingTargetSubId(fallbackSub.id);
      }
    }
  }, [activeSectionId, activeSubId, editingTargetSubId, sections, subSectionMap, tmplSectionId, tmplSubId]);

  const effectiveReportDate =
    selectedDate || snapshot?.selectedDate || snapshot?.todayDate || witaNow.modDate;
  const effectiveTodayWita = snapshot?.todayDate || witaNow.modDate;

  const getSubTimeEvaluation = useCallback(
    (subId: string) => {
      const t = snapshot?.targets?.[subId];
      const tpl = subSectionMap.get(subId);
      return evaluateModActiveWindow({
        activeStartTime: t?.activeStartTime ?? tpl?.defaultActiveStartTime,
        activeEndTime: t?.activeEndTime ?? tpl?.defaultActiveEndTime,
        activeDayOffset: t?.activeDayOffset ?? tpl?.defaultActiveDayOffset,
        reportDate: effectiveReportDate,
        todayWita: effectiveTodayWita,
        currentTimeShortWita: witaNow.modTimeShort,
      });
    },
    [
      effectiveReportDate,
      effectiveTodayWita,
      snapshot?.targets,
      subSectionMap,
      witaNow.modTimeShort,
    ]
  );

  const totalSubSections = useMemo(
    () => sections.reduce((sum, s) => sum + s.subSections.length, 0),
    [sections]
  );
  const doneSubCount = useMemo(() => {
    let count = 0;
    for (const key of submissionMap.keys()) {
      if (subSectionMap.has(key)) count += 1;
    }
    return count;
  }, [subSectionMap, submissionMap]);
  const pendingSubCount = Math.max(0, totalSubSections - doneSubCount);
  const readySubCount = useMemo(() => {
    let count = 0;
    for (const sec of sections) {
      for (const sub of sec.subSections) {
        if (!submissionMap.has(sub.id) && getSubTimeEvaluation(sub.id).allowed) {
          count += 1;
        }
      }
    }
    return count;
  }, [getSubTimeEvaluation, sections, submissionMap]);
  const doneSectionsCount = useMemo(() => {
    let count = 0;
    for (const sec of sections) {
      if (
        sec.subSections.length > 0 &&
        sec.subSections.every((sub) => submissionMap.has(sub.id))
      ) {
        count += 1;
      }
    }
    return count;
  }, [sections, submissionMap]);

  const activeSection = useMemo(
    () => sections.find((s) => s.id === activeSectionId) || sections[0],
    [activeSectionId, sections]
  );

  const doesSubMatchFilter = useCallback(
    (sub: ModSubSectionTemplate) => {
      const isDone = submissionMap.has(sub.id);
      if (checklistFilter === 'done') return isDone;
      if (checklistFilter === 'pending') return !isDone;
      if (checklistFilter === 'ready') {
        return !isDone && getSubTimeEvaluation(sub.id).allowed;
      }
      return true;
    },
    [checklistFilter, getSubTimeEvaluation, submissionMap]
  );

  const filteredSections = useMemo(() => {
    const q = checklistSearch.trim().toLowerCase();
    return sections.filter((sec) => {
      if (!q && checklistFilter === 'all') return true;
      const subMatches = sec.subSections.filter((sub) => {
        if (!doesSubMatchFilter(sub)) return false;
        if (!q) return true;
        return (
          sec.title.toLowerCase().includes(q) ||
          sub.title.toLowerCase().includes(q) ||
          String(sub.no).includes(q)
        );
      });
      if (subMatches.length > 0) return true;
      if (q && sec.title.toLowerCase().includes(q)) {
        return sec.subSections.some((sub) => doesSubMatchFilter(sub));
      }
      return false;
    });
  }, [checklistFilter, checklistSearch, doesSubMatchFilter, sections]);

  const filteredActiveSubSections = useMemo(() => {
    const subs = activeSection?.subSections || [];
    const q = checklistSearch.trim().toLowerCase();
    const secTitleMatches = Boolean(q && activeSection?.title.toLowerCase().includes(q));
    return subs.filter((sub) => {
      if (!doesSubMatchFilter(sub)) return false;
      if (!q || secTitleMatches) return true;
      return (
        sub.title.toLowerCase().includes(q) || String(sub.no).includes(q)
      );
    });
  }, [activeSection, checklistSearch, doesSubMatchFilter]);

  // Keep active selection aligned with current category filter / search results
  useEffect(() => {
    if (filteredSections.length === 0) return;
    const activeSecVisible = filteredSections.some((s) => s.id === activeSectionId);
    if (!activeSecVisible) {
      const nextSec = filteredSections[0];
      setActiveSectionId(nextSec.id);
      const nextSub = nextSec.subSections.find((sub) => doesSubMatchFilter(sub)) || nextSec.subSections[0];
      if (nextSub) setActiveSubId(nextSub.id);
      return;
    }
    if (
      filteredActiveSubSections.length > 0 &&
      !filteredActiveSubSections.some((sub) => sub.id === activeSubId)
    ) {
      setActiveSubId(filteredActiveSubSections[0].id);
    }
  }, [
    activeSectionId,
    activeSubId,
    doesSubMatchFilter,
    filteredActiveSubSections,
    filteredSections,
  ]);

  const activeSubSection = useMemo(
    () =>
      subSectionMap.get(activeSubId) ||
      filteredActiveSubSections[0] ||
      activeSection?.subSections[0] ||
      sections.flatMap((s) => s.subSections)[0],
    [activeSection, activeSubId, filteredActiveSubSections, sections, subSectionMap]
  );

  // Ensure whenever user clicks a sub-section we initialize draft answers from existing submission (if any)
  useEffect(() => {
    if (!activeSubSection) return;
    const subId = activeSubSection.id;
    const existing = submissionMap.get(subId);
    setDraftAnswers((prev) => {
      if (prev[subId]) return prev;
      if (existing) {
        return { ...prev, [subId]: { ...existing.answers } };
      }
      return { ...prev, [subId]: {} };
    });
  }, [activeSubSection, submissionMap]);

  // Populate settings editor whenever editingTargetSubId or snapshot changes
  useEffect(() => {
    if (!snapshot?.targets) return;
    const t = snapshot.targets[editingTargetSubId];
    if (!t) return;
    setEditVerifType(t.verificationType);
    setEditTargetLabel(t.targetLabel);
    setEditTargetDesc(t.targetDescription);
    setEditExpectedCode(t.expectedCode || '');
    setEditActiveDayOffset(normalizeModDayOffset(t.activeDayOffset));
    setEditActiveStartTime(normalizeModHHMM(t.activeStartTime));
    setEditActiveEndTime(normalizeModHHMM(t.activeEndTime));
    setEditRefUrl(t.referenceImageUrl || '');
    setEditRefId(t.referenceImageFileId || '');
    setEditRefName(t.referenceImageFileName || '');
    setClearRefImage(false);
    setRefPhotoError(null);
    setRefPhotoNotice(null);
  }, [editingTargetSubId, snapshot]);

  // Render QR code preview for Admin when editing QR target
  useEffect(() => {
    let alive = true;
    const token = snapshot?.targets?.[editingTargetSubId]?.qrToken;
    if (editVerifType === 'qr' && token) {
      QRCode.toDataURL(token, {
        width: 300,
        margin: 2,
        errorCorrectionLevel: 'M',
      })
        .then((url) => {
          if (alive) setQrPreviewDataUrl(url);
        })
        .catch(() => {
          if (alive) setQrPreviewDataUrl(null);
        });
    } else {
      setQrPreviewDataUrl(null);
    }
    return () => {
      alive = false;
    };
  }, [editVerifType, editingTargetSubId, snapshot]);

  // Hydrate Template Section/Sub-Section editor forms when selection changes
  const tmplSection = useMemo(
    () => sections.find((s) => s.id === tmplSectionId) || sections[0],
    [sections, tmplSectionId]
  );
  const tmplSub = useMemo(
    () =>
      subSectionMap.get(tmplSubId) ||
      tmplSection?.subSections[0] ||
      sections.flatMap((s) => s.subSections)[0] ||
      null,
    [sections, subSectionMap, tmplSection, tmplSubId]
  );

  useEffect(() => {
    if (tmplSection) {
      setEditSectionTitle(tmplSection.title);
      setShowDeleteSection(false);
      setDeleteSectionReason('');
    }
  }, [tmplSection]);

  useEffect(() => {
    if (tmplSub) {
      setEditSubNo(String(tmplSub.no));
      setEditSubSectionId(tmplSub.sectionId);
      setEditSubTitle(tmplSub.title);
      setEditSubInstruction(tmplSub.instruction || '');
      setShowDeleteSubSection(false);
      setDeleteSubSectionReason('');
      setEditingQId(null);
      setDeletingQId(null);
      setDeleteQReason('');
    }
  }, [tmplSub]);

  const getValidDriveToken = useCallback(async (): Promise<string> => {
    const existing = getInMemoryDriveAccessToken();
    if (existing) return existing;
    return connectGoogleDriveWithPopup();
  }, []);

  const updateAnswerField = (
    subId: string,
    qId: string,
    patch: Partial<ModAnswerEntry>
  ) => {
    setDraftAnswers((prev) => {
      const subDraft = prev[subId] || {};
      const current = subDraft[qId] || {};
      return {
        ...prev,
        [subId]: {
          ...subDraft,
          [qId]: { ...current, ...patch },
        },
      };
    });
  };

  const handleUploadInspectionPhoto = async (
    sub: ModSubSectionTemplate,
    qId: string,
    file: File,
    maxSizeMb = 10
  ) => {
    if (file.size > maxSizeMb * 1024 * 1024) {
      setErrorMsg(`Ukuran foto lampiran maksimal ${maxSizeMb} MB sesuai standar MOD.`);
      return;
    }
    const busyKey = `${sub.id}:${qId}`;
    setUploadingPhotoKey(busyKey);
    setErrorMsg(null);
    try {
      const existingToken = getInMemoryDriveAccessToken();
      if (existingToken) {
        try {
          const result = await uploadModPhotoToGoogleDrive(file, existingToken, {
            prefix: `MOD-No${sub.no}`,
          });
          updateAnswerField(sub.id, qId, {
            photoUrl: result.previewUrl,
            photoFileName: result.fileName,
            photoDriveFileId: result.fileId,
          });
          setNoticeMsg(`Foto "${result.fileName}" berhasil diunggah ke Google Drive.`);
          return;
        } catch (err) {
          if (!(err instanceof GoogleDriveAuthExpiredError)) {
            // Fall through to compact inline photo storage below
          }
        }
      }

      const compactUrl = await compressModImageToDataUrl(file);
      const safeFileName = (file.name || `MOD-No${sub.no}.jpg`).slice(0, 120);
      updateAnswerField(sub.id, qId, {
        photoUrl: compactUrl,
        photoFileName: safeFileName,
        photoDriveFileId: '',
      });
      setNoticeMsg(`Foto "${safeFileName}" berhasil dilampirkan.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memproses foto lampiran MOD.'
      );
    } finally {
      setUploadingPhotoKey(null);
    }
  };

  const handleUploadTargetRefPhoto = async (file: File) => {
    if (file.size > 15 * 1024 * 1024) {
      const msg = 'Ukuran foto acuan maksimal 15 MB.';
      setRefPhotoError(msg);
      setErrorMsg(msg);
      return;
    }
    setUploadingRefPhoto(true);
    setRefPhotoError(null);
    setRefPhotoNotice(null);
    setErrorMsg(null);
    try {
      const existingToken = getInMemoryDriveAccessToken();
      if (existingToken) {
        try {
          const result = await uploadModPhotoToGoogleDrive(file, existingToken, {
            prefix: `REF-${editingTargetSubId}`,
          });
          setEditRefUrl(result.previewUrl);
          setEditRefId(result.fileId);
          setEditRefName(result.fileName);
          setClearRefImage(false);
          const okMsg =
            'Foto contoh terunggah ke Google Drive. Klik "Simpan Target Sub-Section" untuk menyimpan.';
          setRefPhotoNotice(okMsg);
          setNoticeMsg(okMsg);
          return;
        } catch {
          // Fall back seamlessly to direct compressed server storage when Drive token/permission fails
        }
      }

      const compactUrl = await compressModImageToDataUrl(file);
      const safeFileName = (file.name || `ref-${editingTargetSubId}.jpg`).slice(0, 120);
      setEditRefUrl(compactUrl);
      setEditRefId('');
      setEditRefName(safeFileName);
      setClearRefImage(false);
      const okMsg =
        'Foto contoh berhasil diproses dan siap disimpan. Klik "Simpan Target Sub-Section" di bawah.';
      setRefPhotoNotice(okMsg);
      setNoticeMsg(okMsg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal memproses foto contoh acuan.';
      setRefPhotoError(msg);
      setErrorMsg(msg);
    } finally {
      setUploadingRefPhoto(false);
    }
  };

  const handleConnectDriveManual = async () => {
    setRefPhotoError(null);
    setRefPhotoNotice(null);
    try {
      await connectGoogleDriveWithPopup();
      setRefPhotoNotice('Google Drive terhubung. Upload foto berikutnya dapat tersimpan ke Drive.');
    } catch (err) {
      setRefPhotoError(
        err instanceof Error ? err.message : 'Gagal menghubungkan Google Drive.'
      );
    }
  };

  const handleSubmitSubSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubSection || !snapshot) return;
    const subId = activeSubSection.id;
    const assigned = snapshot.scheduleForSelectedDate;
    if (
      assigned &&
      currentUserKey &&
      assigned.assignedUserKey.toLowerCase() !== currentUserKey.toLowerCase()
    ) {
      setErrorMsg(
        `Checklist MOD tanggal ${effectiveReportDate} tidak dapat diproses karena yang memiliki jadwal adalah ${assigned.assignedUserName}.`
      );
      return;
    }

    const timeEval = getSubTimeEvaluation(subId);
    if (!timeEval.allowed) {
      setErrorMsg(timeEval.reason);
      return;
    }

    const activeTargetCfg = snapshot.targets?.[subId];
    const requiresVerification = activeTargetCfg?.verificationType !== 'none';
    const verification = verifiedSessions[subId];
    if (requiresVerification && !verification) {
      setErrorMsg('Silakan selesaikan verifikasi kamera 2 tahap terlebih dahulu.');
      return;
    }

    const rawAnswers = draftAnswers[subId] || {};
    const answers: Record<string, ModAnswerEntry> = { ...rawAnswers };
    for (const q of activeSubSection.questions) {
      const entry = rawAnswers[q.id] || {};
      if (q.type === 'photo') {
        const photoRule = resolveModPhotoRequirement(
          activeSubSection.questions,
          q,
          rawAnswers
        );
        if (photoRule.disabled) {
          answers[q.id] = {
            ...entry,
            photoUrl: '',
            photoFileName: '',
            photoDriveFileId: '',
          };
          continue;
        }
        if (photoRule.required && !entry.photoUrl?.trim()) {
          setErrorMsg(
            `Foto wajib "${q.label}" belum diunggah (${photoRule.hint})`
          );
          return;
        }
        continue;
      }
      if (!q.required) continue;
      if (q.type === 'yes_no' && entry.yesNo !== 'yes' && entry.yesNo !== 'no') {
        setErrorMsg(`Pertanyaan wajib "${q.label}" belum dijawab (Yes/No).`);
        return;
      }
      if (q.type === 'text' && !entry.textValue?.trim()) {
        setErrorMsg(`Pertanyaan wajib "${q.label}" belum diisi.`);
        return;
      }
    }

    setSubmittingSub(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await submitModSubSection(subId, {
        reportDate: effectiveReportDate,
        verificationToken: verification?.verificationToken || '',
        answers,
      });
      setSnapshot(res.state);
      // Clear consumed verification token for this sub-section
      setVerifiedSessions((prev) => {
        const next = { ...prev };
        delete next[subId];
        return next;
      });
      setNoticeMsg(
        `Sub-Section No. ${activeSubSection.no} (${activeSubSection.title}) berhasil disubmit pada ${res.submission.submittedTimeWita} dan ditandai Done!`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan inspeksi sub-section MOD.'
      );
    } finally {
      setSubmittingSub(false);
    }
  };

  const handleDeleteSubmission = async () => {
    if (!deleteTargetSubId || !snapshot) return;
    const existing = submissionMap.get(deleteTargetSubId);
    if (!existing) return;
    if (!deleteReason.trim()) {
      setErrorMsg('Alasan penghapusan data wajib diisi.');
      return;
    }
    setDeletingSubmission(true);
    setErrorMsg(null);
    try {
      const res = await deleteModSubmission(
        existing.id,
        deleteReason.trim(),
        selectedDate || snapshot.selectedDate
      );
      setSnapshot(res.state);
      setDeleteTargetSubId(null);
      setDeleteReason('');
      setNoticeMsg(`Data MOD No. ${existing.subNo} berhasil dihapus dengan alasan tercatat di History.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menghapus data MOD.'
      );
    } finally {
      setDeletingSubmission(false);
    }
  };

  const handleSaveTarget = async () => {
    setSavingTarget(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await updateModTargetConfig(editingTargetSubId, {
        verificationType: editVerifType,
        targetLabel: editTargetLabel.trim(),
        targetDescription: editTargetDesc.trim(),
        expectedCode: editExpectedCode.trim(),
        activeDayOffset: editActiveDayOffset,
        activeStartTime: editActiveStartTime.trim(),
        activeEndTime: editActiveEndTime.trim(),
        referenceImageUrl: clearRefImage ? '' : editRefUrl,
        referenceImageFileId: clearRefImage ? '' : editRefId,
        referenceImageFileName: clearRefImage ? '' : editRefName,
        clearReferenceImage: clearRefImage,
      });
      setSnapshot(res.state);
      setNoticeMsg(
        `Target verifikasi & jam aktif No. ${res.target.subNo} berhasil disimpan.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan target verifikasi MOD.'
      );
    } finally {
      setSavingTarget(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleDateInput || !scheduleUserKeyInput) {
      setErrorMsg('Pilih tanggal dan petugas MOD terlebih dahulu.');
      return;
    }
    const picked = (snapshot?.assignableUsers || []).find(
      (u) => u.userKey === scheduleUserKeyInput
    );
    setSavingSchedule(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await saveModSchedule({
        date: scheduleDateInput,
        assignedUserKey: scheduleUserKeyInput,
        assignedUserName: picked?.displayName,
        assignedDepartment: picked?.department,
      });
      setSnapshot(res.state);
      if (scheduleDateInput === effectiveReportDate) {
        await loadState(effectiveReportDate, true);
      }
      setNoticeMsg(
        `Jadwal MOD tanggal ${res.schedule.date} ditetapkan untuk ${res.schedule.assignedUserName}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan jadwal MOD.'
      );
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleDeleteSchedule = async (date: string) => {
    setDeletingScheduleDate(date);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await deleteModSchedule(date, effectiveReportDate);
      setSnapshot(res.state);
      setNoticeMsg(`Jadwal MOD tanggal ${date} berhasil dihapus.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menghapus jadwal MOD.'
      );
    } finally {
      setDeletingScheduleDate(null);
    }
  };

  const handleRegenerateQr = async () => {
    setRegeneratingQr(true);
    setErrorMsg(null);
    try {
      const res = await regenerateModTargetQr(editingTargetSubId);
      setSnapshot(res.state);
      setEditVerifType('qr');
      setNoticeMsg(
        `QR Code acak baru untuk No. ${res.target.subNo} berhasil dibuat (v${res.target.qrVersion}).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membuat QR Code acak.'
      );
    } finally {
      setRegeneratingQr(false);
    }
  };

  const handleSaveSheetsConfig = async () => {
    setSavingSheets(true);
    setErrorMsg(null);
    try {
      const res = await saveModSheetsConfig({
        enabled: sheetsEnabled,
        scriptUrl: sheetsUrl.trim(),
        scriptSecret: sheetsSecretInput.trim() || undefined,
        clearSecret: sheetsClearSecret,
      });
      setSnapshot(res.state);
      hydrateSheetsForm(res.state);
      setNoticeMsg('Konfigurasi Google Spreadsheet MOD berhasil disimpan.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan konfigurasi Spreadsheet MOD.'
      );
    } finally {
      setSavingSheets(false);
    }
  };

  const handleTestSheets = async () => {
    setTestingSheets(true);
    setErrorMsg(null);
    try {
      const res = await testModSheetsConnection({
        scriptUrl: sheetsUrl.trim(),
        scriptSecret: sheetsSecretInput.trim() || undefined,
      });
      setSnapshot(res.state);
      setNoticeMsg(res.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menguji koneksi Spreadsheet MOD.'
      );
    } finally {
      setTestingSheets(false);
    }
  };

  const handleSyncSheets = async () => {
    setSyncingSheets(true);
    setErrorMsg(null);
    try {
      const res = await syncModSheetsNow();
      setSnapshot(res.state);
      setNoticeMsg(res.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal sinkronisasi ke Spreadsheet MOD.'
      );
    } finally {
      setSyncingSheets(false);
    }
  };

  const handlePullSheets = async () => {
    setPullingSheets(true);
    setErrorMsg(null);
    try {
      const res = await pullModSheets();
      setSnapshot(res.state);
      setNoticeMsg(res.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memulihkan data dari Spreadsheet MOD.'
      );
    } finally {
      setPullingSheets(false);
    }
  };

  // Admin Template CRUD Handlers
  const handleCreateSection = async () => {
    if (!newSectionTitle.trim()) return;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const res = await createModSection(newSectionTitle.trim());
      setSnapshot(res.state);
      setTmplSectionId(res.section.id);
      setNewSectionTitle('');
      setShowAddSection(false);
      setNoticeMsg(`Section "${res.section.title}" berhasil ditambahkan.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah Section.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const handleSaveSection = async (direction?: 'up' | 'down') => {
    if (!tmplSection) return;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const res = await updateModSection(tmplSection.id, {
        ...(direction ? { direction } : { title: editSectionTitle.trim() }),
      });
      setSnapshot(res.state);
      setNoticeMsg(`Section "${res.section.title}" berhasil diperbarui.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui Section.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const handleDeleteSection = async () => {
    if (!tmplSection || !deleteSectionReason.trim()) return;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const res = await deleteModSection(tmplSection.id, deleteSectionReason.trim());
      setSnapshot(res.state);
      setShowDeleteSection(false);
      setDeleteSectionReason('');
      const nextFirst = res.state.sections[0];
      if (nextFirst) {
        setTmplSectionId(nextFirst.id);
        if (nextFirst.subSections[0]) {
          setTmplSubId(nextFirst.subSections[0].id);
          setEditingTargetSubId(nextFirst.subSections[0].id);
        }
      }
      setNoticeMsg(`Section "${tmplSection.title}" berhasil dihapus.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus Section.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const handleCreateSubSection = async () => {
    if (!tmplSection || !newSubTitle.trim()) return;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const res = await createModSubSection(tmplSection.id, {
        no: newSubNo.trim() ? Number(newSubNo) : undefined,
        title: newSubTitle.trim(),
        instruction: newSubInstruction.trim(),
        initialQuestionLabel: newSubFirstQLabel.trim() || undefined,
        initialQuestionType: newSubFirstQType,
        initialQuestionRequired: newSubFirstQRequired,
      });
      setSnapshot(res.state);
      setTmplSubId(res.subSection.id);
      setEditingTargetSubId(res.subSection.id);
      setNewSubNo('');
      setNewSubTitle('');
      setNewSubInstruction('');
      setNewSubFirstQLabel('');
      setNewSubFirstQType('yes_no');
      setNewSubFirstQRequired(true);
      setShowAddSubSection(false);
      setNoticeMsg(
        `Sub-Section No. ${res.subSection.no} (${res.subSection.title}) berhasil ditambahkan.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah Sub-Section.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const handleSaveSubSection = async () => {
    if (!tmplSub || !editSubTitle.trim()) return;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const res = await updateModSubSection(tmplSub.id, {
        sectionId: editSubSectionId,
        no: editSubNo.trim() ? Number(editSubNo) : undefined,
        title: editSubTitle.trim(),
        instruction: editSubInstruction.trim(),
      });
      setSnapshot(res.state);
      setTmplSectionId(res.subSection.sectionId);
      setNoticeMsg(`Sub-Section No. ${res.subSection.no} berhasil disimpan.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui Sub-Section.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const handleDeleteSubSection = async () => {
    if (!tmplSub || !deleteSubSectionReason.trim()) return;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const res = await deleteModSubSection(tmplSub.id, deleteSubSectionReason.trim());
      setSnapshot(res.state);
      setShowDeleteSubSection(false);
      setDeleteSubSectionReason('');
      const fallback =
        res.state.sections.find((s) => s.id === tmplSectionId)?.subSections[0] ||
        res.state.sections.flatMap((s) => s.subSections)[0];
      if (fallback) {
        setTmplSubId(fallback.id);
        setEditingTargetSubId(fallback.id);
      }
      setNoticeMsg(`Sub-Section No. ${tmplSub.no} berhasil dihapus.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus Sub-Section.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const handleCreateQuestion = async () => {
    if (!tmplSub || !newQLabel.trim()) return;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const isPhoto = newQType === 'photo';
      const res = await createModQuestion(tmplSub.id, {
        label: newQLabel.trim(),
        type: newQType,
        maxSizeMb: isPhoto ? Number(newQMaxMb) || 10 : undefined,
        required: isPhoto ? newQPhotoMode === 'always_required' : newQRequired,
        photoConditionMode: isPhoto ? newQPhotoMode : undefined,
        photoDependsOnQuestionId:
          isPhoto &&
          newQPhotoMode !== 'always_optional' &&
          newQPhotoMode !== 'always_required' &&
          newQPhotoDependsOn
            ? newQPhotoDependsOn
            : undefined,
      });
      setSnapshot(res.state);
      setNewQLabel('');
      setNewQPhotoDependsOn('');
      setNoticeMsg(`Pertanyaan baru ditambahkan ke Sub-Section No. ${tmplSub.no}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah pertanyaan.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const handleSaveQuestion = async (questionId: string) => {
    if (!tmplSub || !editQLabel.trim()) return;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const isPhoto = editQType === 'photo';
      const res = await updateModQuestion(tmplSub.id, questionId, {
        label: editQLabel.trim(),
        type: editQType,
        maxSizeMb: isPhoto ? Number(editQMaxMb) || 10 : undefined,
        required: isPhoto ? editQPhotoMode === 'always_required' : editQRequired,
        photoConditionMode: isPhoto ? editQPhotoMode : undefined,
        photoDependsOnQuestionId:
          isPhoto &&
          editQPhotoMode !== 'always_optional' &&
          editQPhotoMode !== 'always_required'
            ? editQPhotoDependsOn
            : undefined,
      });
      setSnapshot(res.state);
      setEditingQId(null);
      setNoticeMsg('Pertanyaan checklist MOD berhasil diperbarui.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui pertanyaan.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const handleToggleQuestionRequired = async (q: ModQuestionTemplate) => {
    if (!tmplSub) return;
    const isPhoto = q.type === 'photo';
    const currentMode = isPhoto
      ? normalizeModPhotoConditionMode(q.photoConditionMode, q.required)
      : null;
    const nextRequired = isPhoto
      ? currentMode !== 'always_required'
      : !q.required;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const res = await updateModQuestion(tmplSub.id, q.id, {
        required: nextRequired,
        ...(isPhoto
          ? {
              photoConditionMode: nextRequired
                ? 'always_required'
                : 'always_optional',
            }
          : {}),
      });
      setSnapshot(res.state);
      setNoticeMsg(
        `Status pertanyaan "${q.label}" diubah menjadi ${nextRequired ? 'Wajib' : 'Opsional'}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah status pertanyaan.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const handleMoveQuestion = async (questionId: string, direction: 'up' | 'down') => {
    if (!tmplSub) return;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const res = await moveModQuestion(tmplSub.id, questionId, direction);
      setSnapshot(res.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menggeser pertanyaan.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!tmplSub) return;
    setBusyTemplateAction(true);
    setErrorMsg(null);
    try {
      const res = await deleteModQuestion(
        tmplSub.id,
        questionId,
        deleteQReason.trim() || undefined
      );
      setSnapshot(res.state);
      setDeletingQId(null);
      setDeleteQReason('');
      setNoticeMsg('Pertanyaan checklist MOD berhasil dihapus.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus pertanyaan.');
    } finally {
      setBusyTemplateAction(false);
    }
  };

  const filteredHistory = useMemo(() => {
    const items = snapshot?.history || [];
    const q = historySearch.trim().toLowerCase();
    return items.filter((item) => {
      if (historyFilter !== 'all' && item.category !== historyFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.action.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.actorName.toLowerCase().includes(q) ||
        (item.reason || '').toLowerCase().includes(q)
      );
    });
  }, [historyFilter, historySearch, snapshot?.history]);

  const filteredSettingsSubs = useMemo(() => {
    const q = settingsSearch.trim().toLowerCase();
    const list: Array<{ secTitle: string; sub: ModSubSectionTemplate }> = [];
    for (const sec of sections) {
      if (settingsSectionFilter !== 'all' && sec.id !== settingsSectionFilter) {
        continue;
      }
      for (const sub of sec.subSections) {
        if (
          q &&
          !sub.title.toLowerCase().includes(q) &&
          !sec.title.toLowerCase().includes(q) &&
          !String(sub.no).includes(q)
        ) {
          continue;
        }
        list.push({ secTitle: sec.title, sub });
      }
    }
    return list;
  }, [sections, settingsSearch, settingsSectionFilter]);

  const currentUserKey = useMemo(() => {
    if (!user) return '';
    if (user.username && user.username.trim()) {
      return `staff:${user.username.trim().toLowerCase()}`;
    }
    return user.email ? `staff:${user.email.trim().toLowerCase()}` : '';
  }, [user]);

  const yesterdayHPlusOnePending = useMemo(() => {
    if (!snapshot || !effectiveTodayWita) return null;
    const yesterdayDate = addDaysToYmd(effectiveTodayWita, -1);
    if (!yesterdayDate || yesterdayDate === effectiveTodayWita) return null;
    if (effectiveReportDate === yesterdayDate) return null;

    const yestSchedule = (snapshot.schedules || []).find(
      (s) => s.date === yesterdayDate
    );
    if (
      yestSchedule &&
      currentUserKey &&
      yestSchedule.assignedUserKey.toLowerCase() !== currentUserKey.toLowerCase()
    ) {
      return null;
    }

    const submittedYest = new Set(
      (snapshot.submissions || [])
        .filter((s) => s.reportDate === yesterdayDate)
        .map((s) => s.subSectionId)
    );

    const readySubs: ModSubSectionTemplate[] = [];
    for (const sec of sections) {
      for (const sub of sec.subSections) {
        if (submittedYest.has(sub.id)) continue;
        const t = snapshot.targets?.[sub.id];
        const dayOffset = normalizeModDayOffset(
          t?.activeDayOffset ?? sub.defaultActiveDayOffset
        );
        if (dayOffset !== 1) continue;
        const win = evaluateModActiveWindow({
          activeStartTime: t?.activeStartTime ?? sub.defaultActiveStartTime,
          activeEndTime: t?.activeEndTime ?? sub.defaultActiveEndTime,
          activeDayOffset: dayOffset,
          reportDate: yesterdayDate,
          todayWita: effectiveTodayWita,
          currentTimeShortWita: witaNow.modTimeShort,
        });
        if (win.allowed) {
          readySubs.push(sub);
        }
      }
    }

    if (readySubs.length === 0) return null;
    return {
      yesterdayDate,
      firstSub: readySubs[0],
      count: readySubs.length,
    };
  }, [
    currentUserKey,
    effectiveReportDate,
    effectiveTodayWita,
    sections,
    snapshot,
    witaNow.modTimeShort,
  ]);

  const isSectionFaceVerified = useCallback(
    (sectionId: string): boolean => {
      const memKey = `${effectiveReportDate}__${sectionId}`;
      if (faceVerifiedSections[memKey]) return true;
      if (!snapshot || !currentUserKey) return false;
      return snapshot.reportSubmissions.some(
        (s) => s.sectionId === sectionId && s.staffKey === currentUserKey
      );
    },
    [currentUserKey, effectiveReportDate, faceVerifiedSections, snapshot]
  );

  if (!user || !canInspect) {
    return (
      <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-6 text-center space-y-2">
        <ShieldCheck className="w-8 h-8 text-[#E7C675] mx-auto" />
        <h2 className="font-display text-base font-bold text-white">
          Akses Menu MOD Terbatas
        </h2>
        <p className="text-xs text-slate-300 max-w-md mx-auto">
          Login dengan akun berizin MOD untuk membuka menu ini.
        </p>
      </div>
    );
  }

  const activeTarget = snapshot?.targets?.[activeSubSection.id] ?? null;
  const activeSubmission = submissionMap.get(activeSubSection.id) ?? null;
  const activeVerified = verifiedSessions[activeSubSection.id] ?? null;
  const activeTimeEval = getSubTimeEvaluation(activeSubSection.id);
  const activeSchedule = snapshot?.scheduleForSelectedDate ?? null;
  const isBlockedBySchedule = Boolean(
    activeSchedule &&
      currentUserKey &&
      activeSchedule.assignedUserKey.toLowerCase() !== currentUserKey.toLowerCase()
  );
  const scheduleBlockMessage =
    isBlockedBySchedule && activeSchedule
      ? `Checklist MOD tanggal ${effectiveReportDate} tidak dapat diproses karena yang memiliki jadwal adalah ${activeSchedule.assignedUserName}.`
      : null;
  const isSubExecutionBlocked = isBlockedBySchedule || !activeTimeEval.allowed;
  const requiresActiveVerification = activeTarget?.verificationType !== 'none';
  const showActiveForm = !requiresActiveVerification || Boolean(activeVerified);
  const currentSubDraft = draftAnswers[activeSubSection.id] || {};
  const editingSubTpl = subSectionMap.get(editingTargetSubId);
  const editingTarget = snapshot?.targets?.[editingTargetSubId] ?? null;

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-[#E7C675]" />
            <h1 className="font-display text-lg sm:text-xl font-bold text-white">
              MOD Report
            </h1>
            <FeatureManualButton feature="mod" locale={locale} />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                Staff Login
              </p>
              <p className="font-bold text-white truncate max-w-[180px]">
                {user.name}
              </p>
            </div>
            <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-3 py-2 tabular-nums">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                Progres MOD
              </p>
              <p className="font-bold text-[#E7C675]">
                {doneSubCount}/{totalSubSections} Sub · {doneSectionsCount}/{sections.length} Section Done
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadState(selectedDate || undefined)}
              disabled={loading}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
          </div>
        </div>

        {/* Navigation Sub-Tabs */}
        <div className="mt-4 pt-3 border-t border-[#1E3A63] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('checklist')}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'checklist'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] text-slate-200 hover:bg-[#193768]'
              }`}
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>Inspeksi MOD</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('report')}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'report'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] text-slate-200 hover:bg-[#193768]'
              }`}
            >
              <Printer className="w-4 h-4" />
              <span>MOD Report & PDF</span>
            </button>

            {canManageSettings && (
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeTab === 'history'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'bg-[#132B52] text-slate-200 hover:bg-[#193768]'
                }`}
              >
                <HistoryIcon className="w-4 h-4" />
                <span>History ({snapshot?.history.length || 0})</span>
              </button>
            )}

            {canManageSettings && (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeTab === 'settings'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'bg-[#132B52] text-slate-200 hover:bg-[#193768]'
                }`}
              >
                <Settings className="w-4 h-4" />
                <span>Pengaturan MOD</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <Calendar className="w-4 h-4 text-[#E7C675]" />
            <label htmlFor="mod-report-date" className="text-slate-300 font-semibold">
              Tanggal MOD:
            </label>
            <input
              id="mod-report-date"
              type="date"
              value={selectedDate || snapshot?.todayDate || ''}
              onChange={(e) => void handleDateChange(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-white font-mono text-xs"
            />
          </div>
        </div>
      </section>

      {/* Feedback Alerts */}
      {errorMsg && (
        <div className="print:hidden rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-xs text-red-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-200 hover:text-white font-bold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {noticeMsg && (
        <div className="print:hidden rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-xs text-emerald-100 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
            <span>{noticeMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeMsg(null)}
            className="text-emerald-200 hover:text-white font-bold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {loading && !snapshot ? (
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-12 text-center">
          <Loader2 className="w-7 h-7 animate-spin text-[#E7C675] mx-auto" />
          <p className="text-xs text-slate-300 mt-2">Memuat daftar inspeksi MOD...</p>
        </div>
      ) : null}

      {/* ==================================================================== */}
      {/* TAB 1: INSPEKSI MOD (18 SECTION -> 54 SUB-SECTION -> VERIFIKASI)     */}
      {/* ==================================================================== */}
      {snapshot && activeTab === 'checklist' && (
        <div className="print:hidden space-y-4">
          {yesterdayHPlusOnePending && (
            <div className="rounded-2xl border border-[#D4A853]/55 bg-[#D4A853]/15 px-4 py-3 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Clock className="w-4 h-4 text-[#E7C675] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold text-white">
                    Checklist H+1 dari Report {yesterdayHPlusOnePending.yesterdayDate} Siap Diisi ({yesterdayHPlusOnePending.count} Item)
                  </p>
                  <p className="text-[11px] text-amber-100/90 mt-0.5">
                    No. {yesterdayHPlusOnePending.firstSub.no} ({yesterdayHPlusOnePending.firstSub.title}) dikerjakan hari ini setelah closing agar total occupancy hari {yesterdayHPlusOnePending.yesterdayDate} akurat dan tetap tersimpan ke dalam 1 report.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setChecklistFilter('all');
                  setChecklistSearch('');
                  setActiveSectionId(yesterdayHPlusOnePending.firstSub.sectionId);
                  setActiveSubId(yesterdayHPlusOnePending.firstSub.id);
                  void handleDateChange(yesterdayHPlusOnePending.yesterdayDate);
                }}
                className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold shrink-0 cursor-pointer"
              >
                Buka Checklist H+1 ({yesterdayHPlusOnePending.yesterdayDate})
              </button>
            </div>
          )}

          {activeSchedule && (
            <div
              className={`rounded-2xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
                isBlockedBySchedule
                  ? 'border-red-400/50 bg-red-500/15 text-red-100'
                  : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {isBlockedBySchedule ? (
                  <Lock className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
                ) : (
                  <UserCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-bold">
                    {isBlockedBySchedule
                      ? scheduleBlockMessage
                      : `Jadwal MOD Tanggal ${effectiveReportDate}: ${activeSchedule.assignedUserName} (Tugas Anda)`}
                  </p>
                  {isBlockedBySchedule && (
                    <p className="text-[11px] text-red-200/90 mt-0.5">
                      Hanya petugas MOD yang terjadwal ({activeSchedule.assignedUserName}) yang dapat melakukan verifikasi &amp; submit checklist pada tanggal ini.
                    </p>
                  )}
                </div>
              </div>
              <span className="text-[11px] font-mono opacity-85">
                WITA {witaNow.modTimeShort}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Sidebar: 18 Sections & Sub-Sections */}
          <aside className="lg:col-span-4 bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 space-y-3">
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={checklistSearch}
                  onChange={(e) => setChecklistSearch(e.target.value)}
                  placeholder="Cari section / area (mis. Ballroom, Lobby, 3rd Floor)..."
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['all', `Semua (${totalSubSections})`],
                    ['pending', `Belum Dikerjakan (${pendingSubCount})`],
                    ['ready', `Sudah Masuk Waktu (${readySubCount})`],
                    ['done', `Done (${doneSubCount})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setChecklistFilter(key)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer text-left sm:text-center truncate ${
                      checklistFilter === key
                        ? 'bg-[#D4A853] text-[#081428]'
                        : 'bg-[#0B1B36] text-slate-300 border border-[#254578] hover:text-white'
                    }`}
                    title={label}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Section List: 5 rows visible + scroll */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-400">
                Section ({filteredSections.length}/{sections.length})
              </p>
              <div className="h-[264px] overflow-y-auto space-y-1.5 pr-1">
                {filteredSections.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-8 text-center">
                    Tidak ada checklist pada kategori ini.
                  </p>
                ) : (
                  filteredSections.map((sec) => {
                  const secDoneCount = sec.subSections.filter((s) =>
                    submissionMap.has(s.id)
                  ).length;
                  const secAllDone =
                    sec.subSections.length > 0 &&
                    secDoneCount === sec.subSections.length;
                  const isSelectedSec = sec.id === activeSection.id;

                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => {
                        setActiveSectionId(sec.id);
                        const matchingSub =
                          sec.subSections.find((s) => doesSubMatchFilter(s)) ||
                          sec.subSections[0];
                        if (matchingSub) {
                          setActiveSubId(matchingSub.id);
                        }
                      }}
                      className={`w-full min-h-[48px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                        isSelectedSec
                          ? 'border-[#D4A853] bg-[#D4A853] text-[#081428]'
                          : 'border-[#1E3A63] bg-[#081428]/80 text-white hover:bg-[#132B52]'
                      }`}
                    >
                      <span className="text-xs font-bold truncate">
                        {sec.order}. {sec.title}
                      </span>
                      {secAllDone ? (
                        <span
                          className={`text-[10px] font-bold uppercase shrink-0 ${
                            isSelectedSec ? 'text-[#081428]' : 'text-emerald-300'
                          }`}
                        >
                          Done ✓
                        </span>
                      ) : (
                        <span
                          className={`text-[11px] font-mono shrink-0 tabular-nums ${
                            isSelectedSec ? 'text-[#081428]/80' : 'text-slate-400'
                          }`}
                        >
                          {secDoneCount}/{sec.subSections.length}
                        </span>
                      )}
                    </button>
                  );
                })
                )}
              </div>
            </div>

            {/* Sub-Sections of Selected Section */}
            <div className="border-t border-[#1E3A63] pt-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#E7C675] truncate">
                  {activeSection.order}. {activeSection.title}
                </span>
                {isSectionFaceVerified(activeSection.id) && (
                  <span className="text-emerald-300 font-semibold shrink-0">
                    Selfie ✓
                  </span>
                )}
              </div>
              <div className="max-h-[240px] overflow-y-auto space-y-1 pr-1">
                {filteredActiveSubSections.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-2">
                    Tidak ada sub-section yang sesuai filter di section ini.
                  </p>
                ) : (
                  filteredActiveSubSections.map((sub) => {
                    const subDone = submissionMap.get(sub.id);
                    const subTimeEval = getSubTimeEvaluation(sub.id);
                    const isCurrentSub = sub.id === activeSubSection?.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setActiveSubId(sub.id)}
                      className={`w-full min-h-[40px] px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isCurrentSub
                          ? 'bg-[#193768] border border-[#D4A853] text-white font-bold'
                          : 'text-slate-200 hover:bg-[#132B52] border border-transparent'
                      }`}
                    >
                      <span className="truncate">
                        {sub.no}. {sub.title}
                      </span>
                      {subDone ? (
                        <span className="text-[10px] font-bold shrink-0 tabular-nums text-emerald-300">
                          Done · {subDone.submittedTimeWita}
                        </span>
                      ) : !subTimeEval.allowed ? (
                        <span className="text-[10px] font-semibold shrink-0 tabular-nums text-amber-300 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{subTimeEval.label.replace(' WITA', '')}</span>
                        </span>
                      ) : subTimeEval.hasWindow ? (
                        <span className="text-[10px] font-semibold shrink-0 tabular-nums text-sky-300">
                          Aktif · {subTimeEval.label.replace(' WITA', '')}
                        </span>
                      ) : null}
                    </button>
                    );
                  })
                )}
              </div>
            </div>
          </aside>

          {/* Main Sub-Section Execution Panel */}
          <div className="lg:col-span-8 bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-5">
            <div className="border-b border-[#1E3A63] pb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#E7C675]">
                  Section {activeSection.order}: {activeSection.title}
                </p>
                <h2 className="font-display text-lg font-bold text-white">
                  No. {activeSubSection.no} — {activeSubSection.title}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      activeTimeEval.allowed ? 'text-sky-300' : 'text-amber-300'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Jadwal Aktif: {activeTimeEval.label}</span>
                  </span>
                  {activeTimeEval.dayOffset === 1 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200">
                      H+1 ({activeTimeEval.targetExecutionDate}) · 1 Report tgl {effectiveReportDate}
                    </span>
                  )}
                  {activeTimeEval.hasWindow && (
                    <span className="text-slate-400">
                      · {activeTimeEval.allowed ? 'Masuk Waktu Checklist' : 'Belum / Di Luar Jam Aktif'}
                    </span>
                  )}
                </div>
              </div>

              {activeSubmission ? (
                <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200 text-right">
                  <p className="font-bold flex items-center justify-end gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                    <span>Done</span>
                  </p>
                  <p className="text-[11px] tabular-nums mt-0.5">
                    {activeSubmission.submittedTimeWita} · {activeSubmission.staffName}
                  </p>
                </div>
              ) : (
                <span className="text-xs font-semibold text-amber-200">
                  Belum Diisi
                </span>
              )}
            </div>

            {isSubExecutionBlocked && (
              <div className="rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 py-3 text-xs text-amber-100 flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  {scheduleBlockMessage || activeTimeEval.reason}
                </span>
              </div>
            )}

            {/* Verification Gate vs Question Form */}
            {!showActiveForm ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#254578] bg-[#0B1B36] p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-xs text-slate-400">
                        {activeTarget?.verificationType === 'qr'
                          ? 'QR Code Area'
                          : activeTarget?.verificationType === 'code'
                            ? 'Arahkan Kamera ke Kode Area'
                            : 'Arahkan Kamera ke Objek Area'}
                        {isSectionFaceVerified(activeSection.id)
                          ? ' · Selfie Section ✓'
                          : ' · 1x Selfie + Scan Area'}
                      </p>
                      <p className="text-sm font-bold text-white">
                        {activeTarget?.targetLabel ||
                          activeSubSection.defaultTargetLabel}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isSubExecutionBlocked}
                      onClick={() => setVerifyModalSub(activeSubSection)}
                      className="min-h-[42px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-45 disabled:cursor-not-allowed text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>
                        {activeSubmission ? 'Verifikasi Ulang' : 'Mulai Verifikasi'}
                      </span>
                    </button>
                  </div>

                  {activeTarget?.verificationType !== 'qr' &&
                    activeTarget?.referenceImageUrl && (
                      <div className="pt-1 space-y-1.5">
                        <p className="text-[11px] font-semibold text-slate-400">
                          Contoh Target:
                        </p>
                        <img
                          src={activeTarget.referenceImageUrl}
                          alt={activeTarget.targetLabel}
                          className="max-h-44 rounded-xl border border-[#254578] object-contain bg-black/30"
                        />
                      </div>
                    )}
                </div>

                {/* Submitted Summary Preview if already Done */}
                {activeSubmission && (
                  <div className="rounded-2xl border border-[#1E3A63] bg-[#081428] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A63] pb-2.5">
                      <div>
                        <p className="text-xs font-bold text-white">
                          Ringkasan Jawaban Tersimpan ({activeSubmission.submittedTimeWita})
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Verifikasi: {activeSubmission.verificationSummary}
                        </p>
                      </div>
                      {canManageSettings && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTargetSubId(
                              deleteTargetSubId === activeSubSection.id
                                ? null
                                : activeSubSection.id
                            )
                          }
                          className="min-h-[34px] px-3 py-1 rounded-lg border border-red-400/40 bg-red-500/15 text-red-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus Data</span>
                        </button>
                      )}
                    </div>

                    {deleteTargetSubId === activeSubSection.id && canManageSettings && (
                      <div className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 space-y-2">
                        <p className="text-xs font-semibold text-red-200">
                          Masukkan alasan penghapusan data sub-section ini:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={deleteReason}
                            onChange={(e) => setDeleteReason(e.target.value)}
                            placeholder="Alasan wajib diisi (mis. duplikat / salah tanggal)"
                            className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border border-red-400/40 bg-[#081428] text-xs text-white"
                          />
                          <button
                            type="button"
                            disabled={deletingSubmission || !deleteReason.trim()}
                            onClick={() => void handleDeleteSubmission()}
                            className="min-h-[38px] px-3.5 rounded-xl bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                          >
                            {deletingSubmission ? 'Menghapus...' : 'Konfirmasi Hapus'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="divide-y divide-[#1E3A63] text-xs">
                      {activeSubSection.questions.map((q: ModQuestionTemplate) => {
                        const ans = activeSubmission.answers?.[q.id];
                        return (
                          <div
                            key={q.id}
                            className="py-2 flex flex-wrap items-start justify-between gap-2"
                          >
                            <span className="text-slate-300 max-w-md">{q.label}</span>
                            <div className="text-right font-semibold text-white">
                              {q.type === 'yes_no' ? (
                                <div>
                                  <span
                                    className={
                                      ans?.yesNo === 'yes'
                                        ? 'text-emerald-300'
                                        : ans?.yesNo === 'no'
                                        ? 'text-red-300'
                                        : 'text-slate-400'
                                    }
                                  >
                                    {ans?.yesNo === 'yes'
                                      ? 'Yes ✓'
                                      : ans?.yesNo === 'no'
                                      ? 'No ✗'
                                      : '-'}
                                  </span>
                                  {ans?.remark && (
                                    <p className="text-[11px] font-normal text-slate-300 mt-0.5">
                                      Remark: {ans.remark}
                                    </p>
                                  )}
                                </div>
                              ) : q.type === 'text' ? (
                                <span>{ans?.textValue || '-'}</span>
                              ) : ans?.photoUrl ? (
                                ans.photoUrl.startsWith('data:image/') ? (
                                  <div className="space-y-1.5">
                                    <img
                                      src={ans.photoUrl}
                                      alt={ans.photoFileName || q.label}
                                      className="w-28 h-20 object-cover rounded-lg border border-[#254578]"
                                    />
                                    <span className="block text-[11px] text-[#E7C675] truncate max-w-[200px]">
                                      {ans.photoFileName || 'Foto Terlampir'}
                                    </span>
                                  </div>
                                ) : (
                                  <a
                                    href={ans.photoUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 text-[#E7C675] hover:underline"
                                  >
                                    <span>{ans.photoFileName || 'Lihat Foto'}</span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )
                              ) : (
                                <span className="text-slate-400">Tidak ada foto</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* VERIFIED (OR NO-VERIFICATION) FORM: QUESTIONS + UPLOAD */
              <form onSubmit={handleSubmitSubSection} className="space-y-4">
                {requiresActiveVerification && activeVerified ? (
                  <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-emerald-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                      <span>
                        <strong>Terverifikasi ({activeVerified.method.toUpperCase()}):</strong>{' '}
                        {activeVerified.detectedSummary}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-emerald-200 tabular-nums">
                      {formatDateTimeWita(activeVerified.verifiedAt)}
                    </span>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-3.5 py-2.5 text-xs text-slate-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldOff className="w-4 h-4 text-[#E7C675] shrink-0" />
                        <span>
                          <strong>Tanpa Verifikasi:</strong> Langsung isi checklist di bawah lalu klik Submit MOD.
                        </span>
                      </div>
                      {activeSubmission && canManageSettings && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTargetSubId(
                              deleteTargetSubId === activeSubSection.id
                                ? null
                                : activeSubSection.id
                            )
                          }
                          className="min-h-[32px] px-2.5 py-1 rounded-lg border border-red-400/40 bg-red-500/15 text-red-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus Data</span>
                        </button>
                      )}
                    </div>

                    {deleteTargetSubId === activeSubSection.id &&
                      activeSubmission &&
                      canManageSettings && (
                        <div className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 space-y-2">
                          <p className="text-xs font-semibold text-red-200">
                            Masukkan alasan penghapusan data sub-section ini:
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              value={deleteReason}
                              onChange={(e) => setDeleteReason(e.target.value)}
                              placeholder="Alasan wajib diisi (mis. duplikat / salah tanggal)"
                              className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border border-red-400/40 bg-[#081428] text-xs text-white"
                            />
                            <button
                              type="button"
                              disabled={deletingSubmission || !deleteReason.trim()}
                              onClick={() => void handleDeleteSubmission()}
                              className="min-h-[38px] px-3.5 rounded-xl bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                            >
                              {deletingSubmission ? 'Menghapus...' : 'Konfirmasi Hapus'}
                            </button>
                          </div>
                        </div>
                      )}
                  </div>
                )}

                <div className="space-y-3">
                  {activeSubSection.questions.map((q: ModQuestionTemplate, idx: number) => {
                    const ans = currentSubDraft[q.id] || {};
                    const photoBusy = uploadingPhotoKey === `${activeSubSection.id}:${q.id}`;

                    if (q.type === 'yes_no') {
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs sm:text-sm font-medium text-white">
                              {idx + 1}. {q.label}
                              {q.required ? (
                                <span className="ml-1.5 text-[10px] font-bold uppercase text-amber-300">
                                  * Wajib
                                </span>
                              ) : (
                                <span className="ml-1.5 text-[10px] font-medium text-slate-400">
                                  (Opsional)
                                </span>
                              )}
                            </p>
                            <div className="inline-flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  updateAnswerField(activeSubSection.id, q.id, {
                                    yesNo: 'yes',
                                  })
                                }
                                className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                                  ans.yesNo === 'yes'
                                    ? 'bg-emerald-500 border-emerald-400 text-[#081428]'
                                    : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                                }`}
                              >
                                Yes ✓
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateAnswerField(activeSubSection.id, q.id, {
                                    yesNo: 'no',
                                  })
                                }
                                className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                                  ans.yesNo === 'no'
                                    ? 'bg-red-500 border-red-400 text-white'
                                    : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                                }`}
                              >
                                No ✗
                              </button>
                            </div>
                          </div>

                          <input
                            type="text"
                            value={ans.remark || ''}
                            onChange={(e) =>
                              updateAnswerField(activeSubSection.id, q.id, {
                                remark: e.target.value,
                              })
                            }
                            placeholder="Remark / catatan temuan (opsional)..."
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#081428] text-xs text-white placeholder:text-slate-400"
                          />
                        </div>
                      );
                    }

                    if (q.type === 'text') {
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3.5 space-y-1.5"
                        >
                          <label className="block text-xs sm:text-sm font-medium text-white">
                            {idx + 1}. {q.label}
                            {q.required ? (
                              <span className="ml-1.5 text-[10px] font-bold uppercase text-amber-300">
                                * Wajib
                              </span>
                            ) : (
                              <span className="ml-1.5 text-[10px] font-medium text-slate-400">
                                (Opsional)
                              </span>
                            )}
                          </label>
                          <input
                            type="text"
                            value={ans.textValue || ''}
                            onChange={(e) =>
                              updateAnswerField(activeSubSection.id, q.id, {
                                textValue: e.target.value,
                              })
                            }
                            placeholder="Ketik jawaban..."
                            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#081428] text-xs text-white placeholder:text-slate-400"
                          />
                        </div>
                      );
                    }

                    // photo upload question (supports optional, required, or conditional Yes/No rules)
                    const photoRule = resolveModPhotoRequirement(
                      activeSubSection.questions,
                      q,
                      currentSubDraft
                    );
                    const uploadDisabled = photoBusy || photoRule.disabled;
                    return (
                      <div
                        key={q.id}
                        className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                          photoRule.disabled
                            ? 'border-slate-600/50 bg-[#0B1B36]/55'
                            : photoRule.required && !ans.photoUrl
                              ? 'border-amber-400/50 bg-[#0B1B36]'
                              : 'border-[#254578] bg-[#0B1B36]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs sm:text-sm font-medium text-white">
                              {idx + 1}. {q.label}
                              {photoRule.disabled ? (
                                <span className="ml-1.5 text-[10px] font-bold uppercase text-slate-400">
                                  (Nonaktif)
                                </span>
                              ) : photoRule.required ? (
                                <span className="ml-1.5 text-[10px] font-bold uppercase text-amber-300">
                                  * Wajib
                                </span>
                              ) : (
                                <span className="ml-1.5 text-[10px] font-medium text-slate-400">
                                  (Opsional)
                                </span>
                              )}
                            </p>
                            {photoRule.isConditional && (
                              <p
                                className={`text-[11px] ${
                                  photoRule.disabled
                                    ? 'text-slate-400'
                                    : photoRule.required
                                      ? 'text-amber-200/90'
                                      : 'text-sky-200/80'
                                }`}
                              >
                                {photoRule.hint}
                              </p>
                            )}
                          </div>

                          <label
                            className={`min-h-[40px] px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                              uploadDisabled
                                ? 'border-slate-600/50 bg-slate-800/60 text-slate-400 cursor-not-allowed opacity-70'
                                : 'border-[#254578] bg-[#132B52] hover:bg-[#193768] text-white cursor-pointer'
                            }`}
                          >
                            {photoBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin text-[#E7C675]" />
                            ) : (
                              <Upload
                                className={`w-4 h-4 ${
                                  photoRule.disabled
                                    ? 'text-slate-500'
                                    : 'text-[#E7C675]'
                                }`}
                              />
                            )}
                            <span>
                              {photoBusy
                                ? 'Mengunggah...'
                                : photoRule.disabled
                                  ? 'Upload Dinonaktifkan'
                                  : `Upload Foto (Maks ${q.maxSizeMb || 10} MB)`}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              disabled={uploadDisabled}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file && !photoRule.disabled) {
                                  void handleUploadInspectionPhoto(
                                    activeSubSection,
                                    q.id,
                                    file,
                                    q.maxSizeMb || 10
                                  );
                                }
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>

                        {ans.photoUrl && (
                          <div
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-2.5 ${
                              photoRule.disabled
                                ? 'border-slate-600/50 bg-[#081428]/50 opacity-55'
                                : 'border-[#1E3A63] bg-[#081428]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={ans.photoUrl}
                                alt={q.label}
                                className="w-16 h-12 object-cover rounded-lg border border-[#254578]"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">
                                  {ans.photoFileName || 'Foto Terunggah'}
                                </p>
                                {photoRule.disabled ? (
                                  <p className="text-[11px] text-amber-200/80">
                                    Tidak akan dikirim selama upload dinonaktifkan.
                                  </p>
                                ) : (
                                  !ans.photoUrl.startsWith('data:image/') && (
                                    <a
                                      href={ans.photoUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-[11px] text-[#E7C675] hover:underline inline-flex items-center gap-1"
                                    >
                                      <span>Buka Foto</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                updateAnswerField(activeSubSection.id, q.id, {
                                  photoUrl: '',
                                  photoFileName: '',
                                  photoDriveFileId: '',
                                })
                              }
                              className="text-xs text-red-300 hover:text-red-200 font-semibold px-2 py-1 cursor-pointer"
                            >
                              Hapus Foto
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {activeSubSection.questions.length === 0 && (
                    <p className="text-xs text-slate-400 rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-4 text-center">
                      Belum ada pertanyaan pada sub-section ini. Klik Submit MOD untuk tetap mencatat waktu penyelesaian atau tambahkan pertanyaan melalui Pengaturan MOD.
                    </p>
                  )}
                </div>

                <div className="pt-2 border-t border-[#1E3A63] flex justify-end">
                  <button
                    type="submit"
                    disabled={submittingSub || Boolean(uploadingPhotoKey) || isSubExecutionBlocked}
                    className="min-h-[42px] px-6 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 disabled:cursor-not-allowed text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    {submittingSub ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>{submittingSub ? 'Menyimpan...' : 'Submit MOD'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: EXACT MOD REPORT & PRINT / PDF                                */}
      {/* ==================================================================== */}
      {snapshot && activeTab === 'report' && (
        <ModReportPrintView
          reportDate={selectedDate || snapshot.selectedDate}
          currentUserName={user.name}
          sections={sections}
          submissions={snapshot.reportSubmissions}
        />
      )}

      {/* ==================================================================== */}
      {/* TAB 3: AUDIT HISTORY (STRICTLY ADMIN ONLY)                           */}
      {/* ==================================================================== */}
      {snapshot && activeTab === 'history' && canManageSettings && (
        <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E3A63] pb-3">
            <h2 className="font-display text-base font-bold text-white">
              History MOD (Khusus Admin)
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={historyFilter}
                onChange={(e) =>
                  setHistoryFilter(e.target.value as 'all' | ModHistoryCategory)
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
              >
                <option value="all">Semua Kategori</option>
                {Object.entries(HISTORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari staff, area, alasan..."
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
              />
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Belum ada catatan history MOD yang sesuai filter.
            </p>
          ) : (
            <div className="divide-y divide-[#1E3A63]">
              {filteredHistory.slice(0, 200).map((entry) => (
                <div
                  key={entry.id}
                  className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[#132B52] border border-[#254578] text-[#E7C675] text-[10px] font-bold">
                        {HISTORY_LABELS[entry.category] || entry.category}
                      </span>
                      <span className="font-bold text-white">{entry.action}</span>
                    </div>
                    <p className="text-slate-200">{entry.summary}</p>
                    {entry.reason && (
                      <p className="text-amber-200 font-medium">
                        Alasan: {entry.reason}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-[11px] text-slate-400 shrink-0 tabular-nums">
                    <p className="font-semibold text-slate-200">
                      {entry.actorName} ({entry.actorDepartment})
                    </p>
                    <p>{formatDateTimeWita(entry.timestamp)} WITA</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: PENGATURAN MOD (JADWAL, SECTIONS, TARGET & JAM AKTIF, SHEETS) */}
      {/* ==================================================================== */}
      {snapshot && activeTab === 'settings' && canManageSettings && (
        <div className="print:hidden space-y-6">
          {/* Section 1: Daily MOD Roster Assignment */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="border-b border-[#1E3A63] pb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-[#E7C675]" />
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    1. Penjadwalan Petugas MOD Harian
                  </h2>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Tentukan siapa yang bertugas MOD pada tanggal tertentu. User lain yang memiliki akses MOD tidak dapat memproses checklist pada tanggal yang sudah dijadwalkan.
                  </p>
                </div>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleSaveSchedule(e)}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-4 space-y-1">
                <label className="block text-xs font-semibold text-slate-300">
                  Tanggal Bertugas MOD
                </label>
                <input
                  type="date"
                  value={scheduleDateInput}
                  onChange={(e) => setScheduleDateInput(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-mono text-white"
                  required
                />
              </div>

              <div className="sm:col-span-5 space-y-1">
                <label className="block text-xs font-semibold text-slate-300">
                  Petugas MOD Terjadwal
                </label>
                <select
                  value={scheduleUserKeyInput}
                  onChange={(e) => setScheduleUserKeyInput(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                  required
                >
                  <option value="">-- Pilih Staff / User MOD --</option>
                  {(snapshot.assignableUsers || []).map((u) => (
                    <option key={u.userKey} value={u.userKey}>
                      {u.displayName} ({u.department})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={savingSchedule || !scheduleDateInput || !scheduleUserKeyInput}
                  className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {savingSchedule ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Simpan Jadwal</span>
                </button>
              </div>
            </form>

            {(snapshot.schedules || []).length === 0 ? (
              <p className="text-xs text-slate-400 rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-4 text-center">
                Belum ada jadwal khusus. Jika suatu tanggal belum dijadwalkan, semua user berizin MOD dapat mengisi checklist.
              </p>
            ) : (
              <div className="max-h-[220px] overflow-y-auto divide-y divide-[#1E3A63] rounded-xl border border-[#1E3A63] bg-[#0B1B36]">
                {snapshot.schedules.map((sched) => (
                  <div
                    key={sched.date}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                      <span className="px-2 py-0.5 rounded-lg bg-[#132B52] border border-[#254578] font-mono font-bold text-[#E7C675]">
                        {sched.date}
                      </span>
                      <span className="font-bold text-white truncate">
                        {sched.assignedUserName}
                      </span>
                      <span className="text-slate-400">
                        ({sched.assignedDepartment})
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-slate-400 hidden sm:inline">
                        Oleh {sched.updatedBy}
                      </span>
                      <button
                        type="button"
                        disabled={deletingScheduleDate === sched.date}
                        onClick={() => void handleDeleteSchedule(sched.date)}
                        className="min-h-[30px] px-2.5 py-1 rounded-lg border border-red-400/40 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 2: Manage Sections, Sub-Sections & Checklist Questions */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-5">
            <div className="border-b border-[#1E3A63] pb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ListChecks className="w-5 h-5 text-[#E7C675]" />
                <h2 className="font-display text-base font-bold text-white">
                  2. Kelola Section, Sub-Section &amp; Pertanyaan Checklist ({sections.length} Section · {totalSubSections} Sub)
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setShowAddSection((v) => !v)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Section</span>
              </button>
            </div>

            {/* Add Section Inline Bar */}
            {showAddSection && (
              <div className="rounded-xl border border-[#D4A853]/50 bg-[#0B1B36] p-3.5 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newSectionTitle}
                  onChange={(e) => setNewSectionTitle(e.target.value)}
                  placeholder="Nama Section baru (mis. Rooftop / Swimming Pool)..."
                  className="flex-1 min-w-[220px] min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                />
                <button
                  type="button"
                  disabled={busyTemplateAction || !newSectionTitle.trim()}
                  onClick={() => void handleCreateSection()}
                  className="min-h-[38px] px-4 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold cursor-pointer"
                >
                  Simpan Section Baru
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddSection(false);
                    setNewSectionTitle('');
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-[#254578] bg-[#132B52] text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Column: Section Selector + Sub-Sections of Section */}
              <div className="lg:col-span-5 space-y-3">
                {/* Active Section Editor Box */}
                {tmplSection && (
                  <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-[#E7C675]">
                        Pilih Section
                      </label>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          title="Geser Section ke atas"
                          disabled={busyTemplateAction || tmplSection.order <= 1}
                          onClick={() => void handleSaveSection('up')}
                          className="p-1.5 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-40 text-white cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Geser Section ke bawah"
                          disabled={
                            busyTemplateAction || tmplSection.order >= sections.length
                          }
                          onClick={() => void handleSaveSection('down')}
                          className="p-1.5 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-40 text-white cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <select
                      value={tmplSection.id}
                      onChange={(e) => {
                        const secId = e.target.value;
                        setTmplSectionId(secId);
                        const secObj = sections.find((s) => s.id === secId);
                        if (secObj?.subSections[0]) {
                          setTmplSubId(secObj.subSections[0].id);
                          setEditingTargetSubId(secObj.subSections[0].id);
                        }
                      }}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-white"
                    >
                      {sections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          {sec.order}. {sec.title} ({sec.subSections.length} sub)
                        </option>
                      ))}
                    </select>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={editSectionTitle}
                        onChange={(e) => setEditSectionTitle(e.target.value)}
                        placeholder="Edit nama section..."
                        className="flex-1 min-w-[150px] min-h-[36px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={
                          busyTemplateAction ||
                          !editSectionTitle.trim() ||
                          editSectionTitle.trim() === tmplSection.title
                        }
                        onClick={() => void handleSaveSection()}
                        className="min-h-[36px] px-3 rounded-lg bg-[#193768] hover:bg-[#234b8a] disabled:opacity-40 border border-[#254578] text-xs font-bold text-[#E7C675] cursor-pointer"
                      >
                        Update
                      </button>
                      {sections.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setShowDeleteSection((v) => !v)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-red-400/40 bg-red-500/15 text-red-200 hover:bg-red-500/25 cursor-pointer"
                          title="Hapus Section"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {showDeleteSection && (
                      <div className="rounded-lg border border-red-400/40 bg-red-500/10 p-2.5 space-y-2">
                        <input
                          type="text"
                          value={deleteSectionReason}
                          onChange={(e) => setDeleteSectionReason(e.target.value)}
                          placeholder="Alasan hapus section (wajib diisi)..."
                          className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-red-400/40 bg-[#081428] text-xs text-white"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowDeleteSection(false)}
                            className="px-2.5 py-1 rounded-lg text-[11px] text-slate-300 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={busyTemplateAction || !deleteSectionReason.trim()}
                            onClick={() => void handleDeleteSection()}
                            className="px-3 py-1 rounded-lg bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Konfirmasi Hapus Section
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Sub-Sections of Selected Section */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      Sub-Section ({tmplSection?.subSections.length || 0})
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAddSubSection((v) => !v)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-[#E7C675] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Sub-Section</span>
                    </button>
                  </div>

                  {showAddSubSection && (
                    <div className="rounded-xl border border-[#D4A853]/50 bg-[#0B1B36] p-3 space-y-2">
                      <div className="grid grid-cols-4 gap-2">
                        <input
                          type="number"
                          min={1}
                          value={newSubNo}
                          onChange={(e) => setNewSubNo(e.target.value)}
                          placeholder="No (auto)"
                          className="col-span-1 min-h-[36px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white"
                        />
                        <input
                          type="text"
                          value={newSubTitle}
                          onChange={(e) => setNewSubTitle(e.target.value)}
                          placeholder="Judul Sub-Section baru..."
                          className="col-span-3 min-h-[36px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white"
                        />
                      </div>
                      <input
                        type="text"
                        value={newSubInstruction}
                        onChange={(e) => setNewSubInstruction(e.target.value)}
                        placeholder="Instruksi / Remark Header (opsional)..."
                        className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <input
                          type="text"
                          value={newSubFirstQLabel}
                          onChange={(e) => setNewSubFirstQLabel(e.target.value)}
                          placeholder="Pertanyaan ke-1 (opsional)..."
                          className="sm:col-span-2 min-h-[36px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white"
                        />
                        <select
                          value={newSubFirstQType}
                          onChange={(e) => {
                            const nextType = e.target.value as ModQuestionType;
                            setNewSubFirstQType(nextType);
                            setNewSubFirstQRequired(nextType !== 'photo');
                          }}
                          className="min-h-[36px] px-2 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-[11px] text-white"
                        >
                          <option value="yes_no">Yes/No</option>
                          <option value="text">Teks</option>
                          <option value="photo">Foto</option>
                        </select>
                        <select
                          value={newSubFirstQRequired ? 'required' : 'optional'}
                          onChange={(e) =>
                            setNewSubFirstQRequired(e.target.value === 'required')
                          }
                          className="min-h-[36px] px-2 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-[11px] text-white"
                        >
                          <option value="required">Wajib</option>
                          <option value="optional">Opsional</option>
                        </select>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAddSubSection(false)}
                          className="px-2.5 py-1 rounded-lg text-xs text-slate-300 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={busyTemplateAction || !newSubTitle.trim()}
                          onClick={() => void handleCreateSubSection()}
                          className="min-h-[34px] px-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold cursor-pointer"
                        >
                          Simpan Sub-Section
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="max-h-[360px] overflow-y-auto space-y-1.5 pr-1">
                    {tmplSection?.subSections.length === 0 ? (
                      <p className="text-xs text-slate-400 rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-4 text-center">
                        Section ini belum memiliki Sub-Section. Klik Tambah Sub-Section di atas.
                      </p>
                    ) : (
                      tmplSection?.subSections.map((sub) => {
                        const isSelected = tmplSub?.id === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => {
                              setTmplSubId(sub.id);
                              setEditingTargetSubId(sub.id);
                            }}
                            className={`w-full px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-[#D4A853] bg-[#D4A853] text-[#081428]'
                                : 'border-[#1E3A63] bg-[#0B1B36] text-slate-200 hover:bg-[#132B52]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold truncate">
                                No. {sub.no} — {sub.title}
                              </span>
                              <span
                                className={`text-[10px] font-semibold shrink-0 tabular-nums ${
                                  isSelected ? 'text-[#081428]/80' : 'text-[#E7C675]'
                                }`}
                              >
                                {sub.questions.length} tanya
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Selected Sub-Section Details + All Questions Editor */}
              <div className="lg:col-span-7 rounded-2xl border border-[#254578] bg-[#0B1B36] p-4 sm:p-5 space-y-5">
                {tmplSub ? (
                  <>
                    {/* Sub-Section Metadata Editor */}
                    <div className="space-y-3 border-b border-[#1E3A63] pb-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#E7C675]">
                            Edit Sub-Section
                          </p>
                          <h3 className="font-display text-sm sm:text-base font-bold text-white">
                            No. {tmplSub.no} — {tmplSub.title}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowDeleteSubSection((v) => !v)}
                          className="min-h-[34px] px-3 py-1 rounded-lg border border-red-400/40 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus Sub</span>
                        </button>
                      </div>

                      {showDeleteSubSection && (
                        <div className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 space-y-2">
                          <input
                            type="text"
                            value={deleteSubSectionReason}
                            onChange={(e) => setDeleteSubSectionReason(e.target.value)}
                            placeholder="Alasan penghapusan Sub-Section (wajib diisi)..."
                            className="w-full min-h-[36px] px-3 py-1.5 rounded-lg border border-red-400/40 bg-[#081428] text-xs text-white"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setShowDeleteSubSection(false)}
                              className="px-3 py-1 rounded-lg text-xs text-slate-300 cursor-pointer"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              disabled={
                                busyTemplateAction || !deleteSubSectionReason.trim()
                              }
                              onClick={() => void handleDeleteSubSection()}
                              className="min-h-[34px] px-3 rounded-lg bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                            >
                              Konfirmasi Hapus Sub-Section
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-2 space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-300">
                            No
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={editSubNo}
                            onChange={(e) => setEditSubNo(e.target.value)}
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                          />
                        </div>
                        <div className="sm:col-span-5 space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-300">
                            Section Induk
                          </label>
                          <select
                            value={editSubSectionId}
                            onChange={(e) => setEditSubSectionId(e.target.value)}
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                          >
                            {sections.map((sec) => (
                              <option key={sec.id} value={sec.id}>
                                {sec.order}. {sec.title}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-5 space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-300">
                            Judul Sub-Section
                          </label>
                          <input
                            type="text"
                            value={editSubTitle}
                            onChange={(e) => setEditSubTitle(e.target.value)}
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-end gap-2.5">
                        <div className="flex-1 min-w-[220px] space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-300">
                            Instruksi / Remark Header
                          </label>
                          <input
                            type="text"
                            value={editSubInstruction}
                            onChange={(e) => setEditSubInstruction(e.target.value)}
                            placeholder="Instruksi singkat yang tampil di tabel laporan..."
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={busyTemplateAction || !editSubTitle.trim()}
                          onClick={() => void handleSaveSubSection()}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Simpan Sub-Section</span>
                        </button>
                      </div>
                    </div>

                    {/* All Questions List + Inline Editor + Add New Question */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-white">
                          Daftar Pertanyaan ({tmplSub.questions.length})
                        </p>
                      </div>

                      <div className="max-h-[340px] overflow-y-auto space-y-2 pr-1">
                        {tmplSub.questions.length === 0 ? (
                          <p className="text-xs text-slate-400 rounded-xl border border-[#1E3A63] bg-[#081428] p-4 text-center">
                            Belum ada pertanyaan di Sub-Section ini. Tambahkan pertanyaan di bawah.
                          </p>
                        ) : (
                          tmplSub.questions.map((q, qIdx) => {
                            const isEditingQ = editingQId === q.id;
                            const isDeletingQ = deletingQId === q.id;

                            return (
                              <div
                                key={q.id}
                                className="rounded-xl border border-[#1E3A63] bg-[#081428] p-3 space-y-2"
                              >
                                {isEditingQ ? (
                                  <div className="space-y-2">
                                    <input
                                      type="text"
                                      value={editQLabel}
                                      onChange={(e) => setEditQLabel(e.target.value)}
                                      placeholder="Teks pertanyaan..."
                                      className="w-full min-h-[36px] px-3 py-1.5 rounded-lg border border-[#D4A853]/60 bg-[#132B52] text-xs text-white"
                                    />
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <select
                                          value={editQType}
                                          onChange={(e) => {
                                            const nextT = e.target.value as ModQuestionType;
                                            setEditQType(nextT);
                                            if (nextT === 'photo') {
                                              setEditQPhotoMode(
                                                editQRequired
                                                  ? 'always_required'
                                                  : 'always_optional'
                                              );
                                            }
                                          }}
                                          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white"
                                        >
                                          <option value="yes_no">Yes / No + Remark</option>
                                          <option value="text">Teks / Isian</option>
                                          <option value="photo">Upload Foto</option>
                                        </select>
                                        {editQType === 'photo' ? (
                                          <>
                                            <select
                                              value={editQPhotoMode}
                                              onChange={(e) =>
                                                setEditQPhotoMode(
                                                  e.target.value as ModPhotoConditionMode
                                                )
                                              }
                                              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white"
                                            >
                                              {MOD_PHOTO_CONDITION_OPTIONS.map((opt) => (
                                                <option key={opt.value} value={opt.value}>
                                                  {opt.label}
                                                </option>
                                              ))}
                                            </select>
                                            {editQPhotoMode !== 'always_optional' &&
                                              editQPhotoMode !== 'always_required' && (
                                                <select
                                                  value={editQPhotoDependsOn}
                                                  onChange={(e) =>
                                                    setEditQPhotoDependsOn(e.target.value)
                                                  }
                                                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white max-w-[260px]"
                                                >
                                                  <option value="">
                                                    Acuan: Otomatis (Yes/No sebelumnya)
                                                  </option>
                                                  {tmplSub.questions
                                                    .filter(
                                                      (item) =>
                                                        item.type === 'yes_no' &&
                                                        item.id !== q.id
                                                    )
                                                    .map((item, yIdx) => (
                                                      <option key={item.id} value={item.id}>
                                                        Yes/No {yIdx + 1}:{' '}
                                                        {item.label.length > 42
                                                          ? `${item.label.slice(0, 40)}...`
                                                          : item.label}
                                                      </option>
                                                    ))}
                                                </select>
                                              )}
                                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
                                              <span>Maks MB:</span>
                                              <input
                                                type="number"
                                                min={1}
                                                max={50}
                                                value={editQMaxMb}
                                                onChange={(e) => setEditQMaxMb(e.target.value)}
                                                className="w-16 min-h-[34px] px-2 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white"
                                              />
                                            </label>
                                          </>
                                        ) : (
                                          <select
                                            value={editQRequired ? 'required' : 'optional'}
                                            onChange={(e) =>
                                              setEditQRequired(e.target.value === 'required')
                                            }
                                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white"
                                          >
                                            <option value="optional">Opsional</option>
                                            <option value="required">Wajib</option>
                                          </select>
                                        )}
                                      </div>
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setEditingQId(null)}
                                          className="min-h-[34px] px-2.5 rounded-lg border border-[#254578] text-slate-300 text-xs inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                          <span>Batal</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={busyTemplateAction || !editQLabel.trim()}
                                          onClick={() => void handleSaveQuestion(q.id)}
                                          className="min-h-[34px] px-3 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                          <span>Simpan</span>
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-start justify-between gap-2.5 text-xs">
                                    <div className="min-w-0 space-y-1">
                                      <p className="font-medium text-white leading-snug">
                                        <span className="text-[#E7C675] font-bold mr-1.5">
                                          {qIdx + 1}.
                                        </span>
                                        {q.label}
                                      </p>
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded bg-[#132B52] border border-[#254578] text-slate-300">
                                          {QUESTION_TYPE_LABELS[q.type]}
                                          {q.type === 'photo' ? ` · Maks ${q.maxSizeMb || 10} MB` : ''}
                                        </span>
                                        <button
                                          type="button"
                                          disabled={busyTemplateAction}
                                          onClick={() => void handleToggleQuestionRequired(q)}
                                          title={
                                            q.type === 'photo'
                                              ? 'Klik untuk cepat ubah Wajib / Opsional, atau klik Edit untuk aturan Ya/Tidak'
                                              : 'Klik untuk ubah Wajib / Opsional'
                                          }
                                          className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border cursor-pointer transition-colors disabled:opacity-50 ${
                                            q.type === 'photo' &&
                                            q.photoConditionMode &&
                                            q.photoConditionMode !== 'always_optional' &&
                                            q.photoConditionMode !== 'always_required'
                                              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200 hover:bg-sky-500/30'
                                              : q.required
                                                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30'
                                                : 'bg-slate-500/15 border-slate-400/35 text-slate-300 hover:bg-slate-500/25'
                                          }`}
                                        >
                                          {q.type === 'photo'
                                            ? getModPhotoConditionShortLabel(q)
                                            : q.required
                                              ? 'Wajib'
                                              : 'Opsional'}
                                        </button>
                                      </div>
                                    </div>

                                    <div className="inline-flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        title="Naikkan urutan"
                                        disabled={busyTemplateAction || qIdx === 0}
                                        onClick={() => void handleMoveQuestion(q.id, 'up')}
                                        className="p-1.5 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-35 text-white cursor-pointer"
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Turunkan urutan"
                                        disabled={
                                          busyTemplateAction ||
                                          qIdx === tmplSub.questions.length - 1
                                        }
                                        onClick={() => void handleMoveQuestion(q.id, 'down')}
                                        className="p-1.5 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-35 text-white cursor-pointer"
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Edit pertanyaan"
                                        onClick={() => {
                                          setEditingQId(q.id);
                                          setEditQLabel(q.label);
                                          setEditQType(q.type);
                                          setEditQMaxMb(String(q.maxSizeMb || 10));
                                          setEditQRequired(Boolean(q.required));
                                          setEditQPhotoMode(
                                            normalizeModPhotoConditionMode(
                                              q.photoConditionMode,
                                              q.required
                                            )
                                          );
                                          setEditQPhotoDependsOn(
                                            q.photoDependsOnQuestionId || ''
                                          );
                                          setDeletingQId(null);
                                        }}
                                        className="p-1.5 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-[#E7C675] cursor-pointer"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Hapus pertanyaan"
                                        onClick={() => {
                                          setDeletingQId(isDeletingQ ? null : q.id);
                                          setDeleteQReason('');
                                        }}
                                        className="p-1.5 rounded-lg border border-red-400/40 bg-red-500/15 hover:bg-red-500/25 text-red-200 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                )}

                                {isDeletingQ && (
                                  <div className="pt-2 border-t border-red-400/30 flex flex-wrap items-center gap-2">
                                    <input
                                      type="text"
                                      value={deleteQReason}
                                      onChange={(e) => setDeleteQReason(e.target.value)}
                                      placeholder="Alasan hapus (opsional)..."
                                      className="flex-1 min-w-[160px] min-h-[32px] px-2.5 py-1 rounded-lg border border-red-400/40 bg-[#0B1B36] text-xs text-white"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setDeletingQId(null)}
                                      className="px-2.5 py-1 rounded-lg text-[11px] text-slate-300 cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyTemplateAction}
                                      onClick={() => void handleDeleteQuestion(q.id)}
                                      className="min-h-[32px] px-3 rounded-lg bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                                    >
                                      Hapus
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Add New Question Form */}
                      <div className="rounded-xl border border-[#254578] bg-[#081428] p-3 space-y-2.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#E7C675]">
                          Tambah Pertanyaan Baru
                        </p>
                        <input
                          type="text"
                          value={newQLabel}
                          onChange={(e) => setNewQLabel(e.target.value)}
                          placeholder="Tulis pertanyaan inspeksi baru..."
                          className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={newQType}
                              onChange={(e) => {
                                const nextType = e.target.value as ModQuestionType;
                                setNewQType(nextType);
                                setNewQRequired(nextType !== 'photo');
                                if (nextType === 'photo') {
                                  setNewQPhotoMode('always_optional');
                                  setNewQPhotoDependsOn('');
                                }
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                            >
                              <option value="yes_no">Yes / No + Remark</option>
                              <option value="text">Teks / Isian</option>
                              <option value="photo">Upload Foto</option>
                            </select>
                            {newQType === 'photo' ? (
                              <>
                                <select
                                  value={newQPhotoMode}
                                  onChange={(e) =>
                                    setNewQPhotoMode(
                                      e.target.value as ModPhotoConditionMode
                                    )
                                  }
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                                >
                                  {MOD_PHOTO_CONDITION_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                                {newQPhotoMode !== 'always_optional' &&
                                  newQPhotoMode !== 'always_required' && (
                                    <select
                                      value={newQPhotoDependsOn}
                                      onChange={(e) =>
                                        setNewQPhotoDependsOn(e.target.value)
                                      }
                                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white max-w-[260px]"
                                    >
                                      <option value="">
                                        Acuan: Otomatis (Yes/No sebelumnya)
                                      </option>
                                      {tmplSub.questions
                                        .filter((item) => item.type === 'yes_no')
                                        .map((item, yIdx) => (
                                          <option key={item.id} value={item.id}>
                                            Yes/No {yIdx + 1}:{' '}
                                            {item.label.length > 42
                                              ? `${item.label.slice(0, 40)}...`
                                              : item.label}
                                          </option>
                                        ))}
                                    </select>
                                  )}
                                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                                  <span>Maks MB:</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={newQMaxMb}
                                    onChange={(e) => setNewQMaxMb(e.target.value)}
                                    className="w-16 min-h-[36px] px-2 py-1 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                                  />
                                </label>
                              </>
                            ) : (
                              <select
                                value={newQRequired ? 'required' : 'optional'}
                                onChange={(e) =>
                                  setNewQRequired(e.target.value === 'required')
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                              >
                                <option value="optional">Opsional</option>
                                <option value="required">Wajib</option>
                              </select>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={busyTemplateAction || !newQLabel.trim()}
                            onClick={() => void handleCreateQuestion()}
                            className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambah Pertanyaan</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    Pilih Sub-Section di sebelah kiri untuk melihat dan mengubah pertanyaannya.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Section 3: Target Verifikasi Kamera Belakang & Jam Aktif */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-5">
            <div className="border-b border-[#1E3A63] pb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-white">
                3. Target Verifikasi &amp; Jam Aktif Sub-Section ({totalSubSections} Sub-Section)
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Sub-section Picker */}
              <div className="lg:col-span-5 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={settingsSectionFilter}
                    onChange={(e) => setSettingsSectionFilter(e.target.value)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                  >
                    <option value="all">Semua {sections.length} Section</option>
                    {sections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.order}. {sec.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={settingsSearch}
                    onChange={(e) => setSettingsSearch(e.target.value)}
                    placeholder="Cari nomor atau area..."
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
                  />
                </div>

                <div className="max-h-[460px] overflow-y-auto space-y-1.5 pr-1">
                  {filteredSettingsSubs.map(({ secTitle, sub }) => {
                    const t = snapshot.targets?.[sub.id];
                    const selected = editingTargetSubId === sub.id;
                    const dayOffset = normalizeModDayOffset(
                      t?.activeDayOffset ?? sub.defaultActiveDayOffset
                    );
                    const hoursText =
                      dayOffset === 1 || t?.activeStartTime || t?.activeEndTime
                        ? formatModActiveHoursLabel(
                            t?.activeStartTime,
                            t?.activeEndTime,
                            dayOffset
                          )
                        : '';
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setEditingTargetSubId(sub.id)}
                        className={`w-full px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#D4A853] bg-[#D4A853] text-[#081428]'
                            : 'border-[#1E3A63] bg-[#0B1B36] text-slate-200 hover:bg-[#132B52]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold truncate">
                            No. {sub.no} — {sub.title}
                          </span>
                          <span
                            className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded shrink-0 ${
                              selected
                                ? 'bg-[#081428]/15 text-[#081428]'
                                : 'bg-[#132B52] text-[#E7C675]'
                            }`}
                          >
                            {(t?.verificationType || sub.defaultVerificationType) === 'none'
                              ? 'OFF'
                              : t?.verificationType || sub.defaultVerificationType}
                          </span>
                        </div>
                        <p
                          className={`text-[11px] truncate mt-0.5 ${
                            selected ? 'text-[#081428]/80' : 'text-slate-400'
                          }`}
                        >
                          {secTitle} ·{' '}
                          {(t?.verificationType || sub.defaultVerificationType) === 'none'
                            ? 'Tanpa Verifikasi'
                            : t?.targetLabel || sub.defaultTargetLabel}
                          {hoursText ? ` · 🕒 ${hoursText}` : ''}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Target Configuration Editor */}
              <div className="lg:col-span-7 rounded-2xl border border-[#254578] bg-[#0B1B36] p-4 sm:p-5 space-y-4">
                <div className="border-b border-[#1E3A63] pb-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#E7C675]">
                    Konfigurasi Target Verifikasi &amp; Jam Aktif
                  </p>
                  <h3 className="font-display text-base font-bold text-white mt-0.5">
                    No. {editingSubTpl?.no} — {editingSubTpl?.title}
                  </h3>
                </div>

                {/* Active Time Window Config (applies to every verification mode) */}
                <div className="rounded-xl border border-[#254578] bg-[#081428] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#E7C675]">
                      <Clock className="w-4 h-4" />
                      <span>Jadwal Hari &amp; Jam Aktif Checklist (WITA)</span>
                    </div>
                    {(editActiveDayOffset === 1 || editActiveStartTime || editActiveEndTime) && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditActiveDayOffset(0);
                          setEditActiveStartTime('');
                          setEditActiveEndTime('');
                        }}
                        className="text-[11px] text-slate-300 hover:text-white underline cursor-pointer"
                      >
                        Reset (Hari H · 24 Jam)
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-slate-300">
                      Hari Pelaksanaan Checklist
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditActiveDayOffset(0)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold text-left cursor-pointer transition-colors ${
                          editActiveDayOffset === 0
                            ? 'border-[#D4A853] bg-[#D4A853] text-[#081428]'
                            : 'border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768]'
                        }`}
                      >
                        Hari Report (Hari H)
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditActiveDayOffset(1)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold text-left cursor-pointer transition-colors ${
                          editActiveDayOffset === 1
                            ? 'border-[#D4A853] bg-[#D4A853] text-[#081428]'
                            : 'border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768]'
                        }`}
                      >
                        Hari Berikutnya (H+1 / Next Day)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-300">
                        Jam Mulai Aktif (WITA)
                      </label>
                      <input
                        type="time"
                        value={editActiveStartTime}
                        onChange={(e) => setEditActiveStartTime(e.target.value)}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-mono text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-300">
                        Jam Selesai Aktif (WITA)
                      </label>
                      <input
                        type="time"
                        value={editActiveEndTime}
                        onChange={(e) => setEditActiveEndTime(e.target.value)}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-mono text-white"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Pilih <span className="text-slate-200 font-semibold">Hari Berikutnya (H+1 / Next Day)</span> untuk checklist yang dikerjakan keesokan harinya setelah closing (mis. Section 18 Handover to next MOD mengisi occupancy fix), sambil tetap masuk ke dalam <span className="text-slate-200 font-semibold">1 MOD Report</span> tanggal sebelumnya. Kosongkan jam agar aktif 24 jam di hari target.
                  </p>
                </div>

                {/* Method Selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {(
                    [
                      ['photo', 'Scan Objek Area', ImageIcon],
                      ['code', 'Kode / Nomor Unik', Check],
                      ['qr', 'QR Code Acak', QrCode],
                      ['none', 'Tidak Perlu Verifikasi', ShieldOff],
                    ] as const
                  ).map(([val, label, Icon]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setEditVerifType(val)}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        editVerifType === val
                          ? 'border-[#D4A853] bg-[#D4A853] text-[#081428]'
                          : 'border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                {editVerifType === 'none' ? (
                  <div className="rounded-xl border border-[#254578] bg-[#081428] p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-[#E7C675] text-xs font-bold">
                      <ShieldOff className="w-4 h-4 shrink-0" />
                      <span>Verifikasi Dimatikan (Tidak Perlu Verifikasi)</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Selfie dan pemindaian kamera dinonaktifkan untuk sub-section ini. Staff tetap mengikuti jam aktif di atas lalu langsung mengisi pertanyaan checklist.
                    </p>
                  </div>
                ) : (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-300">
                      Nama Objek / Titik Lokasi Target
                    </label>
                    <input
                      type="text"
                      value={editTargetLabel}
                      onChange={(e) => setEditTargetLabel(e.target.value)}
                      placeholder="Mis. Thermohygrometer Room Control / QR Lobby 1F"
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-300">
                      Instruksi / Ciri Khusus yang Muncul di Panduan Staff
                    </label>
                    <textarea
                      rows={3}
                      value={editTargetDesc}
                      onChange={(e) => setEditTargetDesc(e.target.value)}
                      placeholder="Jelaskan objek fisik apa yang harus difoto / di-scan oleh staff MOD..."
                      className="w-full px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                    />
                  </div>

                  {editVerifType === 'code' && (
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-300">
                        Kode / Nomor Area yang Wajib Terlihat di Foto Kamera Belakang
                      </label>
                      <input
                        type="text"
                        value={editExpectedCode}
                        onChange={(e) => setEditExpectedCode(e.target.value)}
                        placeholder="Mis. ROOM 625, 24V-28V, LT-3, dll."
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-mono text-[#E7C675]"
                      />
                    </div>
                  )}

                  {editVerifType !== 'qr' ? (
                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-300">
                          Foto Contoh Acuan untuk Staff (Opsional)
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleConnectDriveManual()}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#081428] hover:bg-[#132B52] text-slate-300 text-[11px] font-medium cursor-pointer"
                          >
                            {getInMemoryDriveAccessToken() ? 'Drive Terhubung' : 'Hubungkan Drive (Opsional)'}
                          </button>
                          <label className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                            {uploadingRefPhoto ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E7C675]" />
                            ) : (
                              <Upload className="w-3.5 h-3.5 text-[#E7C675]" />
                            )}
                            <span>
                              {uploadingRefPhoto
                                ? 'Memproses...'
                                : 'Upload Foto Contoh'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={uploadingRefPhoto}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) void handleUploadTargetRefPhoto(file);
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>

                      {refPhotoError && (
                        <p className="text-xs text-red-300 bg-red-500/10 border border-red-400/30 rounded-lg px-3 py-2">
                          {refPhotoError}
                        </p>
                      )}

                      {refPhotoNotice && (
                        <p className="text-xs text-emerald-200 bg-emerald-500/10 border border-emerald-400/30 rounded-lg px-3 py-2">
                          {refPhotoNotice}
                        </p>
                      )}

                      {!clearRefImage && editRefUrl && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#1E3A63] bg-[#081428] p-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={editRefUrl}
                              alt="Foto contoh target"
                              className="w-16 h-12 object-cover rounded-lg border border-[#254578]"
                            />
                            <span className="text-xs text-slate-200 truncate">
                              {editRefName || 'Foto Contoh Acuan'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setClearRefImage(true);
                              setEditRefUrl('');
                              setEditRefId('');
                              setEditRefName('');
                              setRefPhotoNotice(null);
                            }}
                            className="text-xs text-red-300 hover:text-red-200 font-semibold cursor-pointer"
                          >
                            Hapus Foto
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* ADMIN QR GENERATOR PANEL */
                    <div className="rounded-xl border border-[#254578] bg-[#081428] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-white">
                          QR Code Lokasi (1 Token Aktif)
                        </p>
                        <button
                          type="button"
                          disabled={regeneratingQr}
                          onClick={() => void handleRegenerateQr()}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {regeneratingQr ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>Generate QR Acak Baru</span>
                        </button>
                      </div>

                      {qrPreviewDataUrl && editingTarget?.qrToken ? (
                        <div className="flex flex-wrap items-center gap-4 pt-1">
                          <img
                            src={qrPreviewDataUrl}
                            alt={`QR ${editingTarget.qrToken}`}
                            className="w-32 h-32 rounded-xl bg-white p-1.5 border border-[#254578]"
                          />
                          <div className="space-y-2 min-w-0">
                            <p className="text-xs font-mono font-bold text-[#E7C675] break-all">
                              {editingTarget.qrToken}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Versi QR: v{editingTarget.qrVersion}
                            </p>
                            <a
                              href={qrPreviewDataUrl}
                              download={`QR-MOD-No${editingSubTpl?.no}-${editingTarget.qrToken}.png`}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-white text-xs font-semibold"
                            >
                              <Download className="w-3.5 h-3.5 text-[#E7C675]" />
                              <span>Unduh Label QR (PNG)</span>
                            </a>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-amber-200">
                          Klik &quot;Generate QR Acak Baru&quot; atau simpan pengaturan untuk membuat QR token unik.
                        </p>
                      )}
                    </div>
                  )}
                </div>
                )}

                <div className="pt-2 border-t border-[#1E3A63] flex justify-end">
                  <button
                    type="button"
                    disabled={savingTarget}
                    onClick={() => void handleSaveTarget()}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    {savingTarget ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>
                      {savingTarget ? 'Menyimpan...' : 'Simpan Target Sub-Section'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Section 4: Dedicated MOD Spreadsheet Storage */}
          <SpreadsheetSyncPanel
            mode="mod"
            sectionNumber="4"
            config={snapshot.sheetsSync}
            enabled={sheetsEnabled}
            webAppUrl={sheetsUrl}
            secretInput={sheetsSecretInput}
            clearSecret={sheetsClearSecret}
            onEnabledChange={setSheetsEnabled}
            onWebAppUrlChange={setSheetsUrl}
            onSecretInputChange={setSheetsSecretInput}
            onClearSecretChange={setSheetsClearSecret}
            onSaveConfig={handleSaveSheetsConfig}
            onTestConnection={handleTestSheets}
            onSyncNow={handleSyncSheets}
            onPullFromSheets={handlePullSheets}
            savingConfig={savingSheets}
            testingConnection={testingSheets}
            syncingNow={syncingSheets}
            pullingNow={pullingSheets}
          />
        </div>
      )}

      {/* 2-Stage Camera Verification Modal */}
      <ModVerificationModal
        open={Boolean(verifyModalSub)}
        subSection={verifyModalSub}
        target={
          verifyModalSub ? snapshot?.targets?.[verifyModalSub.id] ?? null : null
        }
        reportDate={effectiveReportDate}
        skipFaceStage={
          verifyModalSub
            ? isSectionFaceVerified(verifyModalSub.sectionId)
            : false
        }
        onSectionFaceVerified={(secId) => {
          const memKey = `${effectiveReportDate}__${secId}`;
          setFaceVerifiedSections((prev) => ({
            ...prev,
            [memKey]: new Date().toISOString(),
          }));
        }}
        onClose={() => setVerifyModalSub(null)}
        onVerified={(result) => {
          if (!verifyModalSub) return;
          const subId = verifyModalSub.id;
          setVerifiedSessions((prev) => ({
            ...prev,
            [subId]: {
              verificationToken: result.verificationToken,
              verifiedAt: result.verifiedAt,
              detectedSummary: result.detectedSummary,
              method: result.method,
            },
          }));
          setVerifyModalSub(null);
          setNoticeMsg(
            `Verifikasi No. ${verifyModalSub.no} berhasil (${result.detectedSummary}).`
          );
        }}
      />
    </div>
  );
};
