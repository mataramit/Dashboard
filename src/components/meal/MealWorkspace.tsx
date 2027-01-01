import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  FileSpreadsheet,
  History,
  Loader2,
  Lock,
  MessageSquarePlus,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Rocket,
  Save,
  Search,
  Settings,
  Star,
  Trash2,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { ReportDatePicker } from '../common/ReportDatePicker';
import { useAppLocale } from '../../i18n/LocaleContext';
import { validateWitaDateRange } from '../../utils/witaDateRange';
import type { AuthUserSession } from '../../services/authClient';
import {
  closeMealFeedbackCampaign,
  createMealFeedbackQuestion,
  deleteMealAttendance,
  deleteMealFeedbackQuestion,
  deployMealFeedbackCampaign,
  fetchMealState,
  MealScanError,
  pullMealSheets,
  regenerateMealQr,
  saveMealSections,
  saveMealSheetsConfig,
  submitMealFeedback,
  submitMealQrScan,
  syncMealSheetsNow,
  testMealSheetsConnection,
  updateMealAttendance,
  updateMealFeedbackQuestion,
  type MealAttendanceRecord,
  type MealFeedbackQuestion,
  type MealFeedbackQuestionType,
  type MealHistoryCategory,
  type MealRoleSnapshot,
  type MealSection,
} from '../../services/mealClient';
import {
  getWitaDateString,
  getWitaMonthStartDateString,
  isWithinWitaDateRange,
} from '../../services/foClient';
import type { SupportedLocale } from '../../types/fleet';
import type { ReportExportPayload } from '../../utils/reportExporter';
import { FeatureManualButton } from '../FeatureManualButton';
import { ReportExportActions } from '../reports/ReportExportActions';
import { MealFeedbackCharts } from './MealFeedbackCharts';
import { MealQrScanner } from './MealQrScanner';

export type MealSubTab =
  | 'scan'
  | 'feedback'
  | 'canteen'
  | 'manage'
  | 'reports'
  | 'settings'
  | 'history';

interface MealWorkspaceProps {
  user: AuthUserSession | null;
  locale?: SupportedLocale;
  requestedSubTab?: { tab: MealSubTab; nonce: number } | null;
}

type MealReportViewMode = 'attendance' | 'feedback';
type MealAttendanceFilterMode = 'date_range' | 'per_staff';

const HISTORY_CATEGORY_LABEL: Record<MealHistoryCategory, string> = {
  meal_scan: 'Scan QR',
  attendance_edit: 'Edit HR',
  attendance_delete: 'Hapus HR',
  qr_regenerate: 'Perbarui QR',
  section_update: 'Section Makan',
  feedback_question_update: 'Pertanyaan Feedback',
  feedback_deploy: 'Deploy Feedback',
  feedback_submit: 'Isi Feedback',
  sheets_sync: 'Spreadsheet Sync',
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

export const MealWorkspace: React.FC<MealWorkspaceProps> = ({
  user,
  locale = 'id',
  requestedSubTab = null,
}) => {
  const { locale: appLocale } = useAppLocale();
  const activeLocale = appLocale || locale;
  const perms = user?.permissions ?? [];
  const canHr = perms.includes('meal-hr');
  const canCanteen = perms.includes('meal-canteen');
  const canStaff = perms.includes('meal');
  const isCanteenOnly = canCanteen && !canStaff && !canHr;

  const [state, setState] = useState<MealRoleSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<MealSubTab>(() => {
    if (isCanteenOnly) return 'canteen';
    if (canStaff) return 'scan';
    if (canHr) return 'canteen';
    return 'canteen';
  });

  // Scan state
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [scanningSubmit, setScanningSubmit] = useState(false);
  const [lastScannedAttendance, setLastScannedAttendance] =
    useState<MealAttendanceRecord | null>(null);

  // Staff feedback form state
  const [feedbackRatings, setFeedbackRatings] = useState<Record<string, number>>({});
  const [feedbackYesNo, setFeedbackYesNo] = useState<Record<string, 'ya' | 'tidak'>>({});
  const [feedbackText, setFeedbackText] = useState<Record<string, string>>({});
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  // Ibu Kantin live board filters
  const [canteenSectionFilter, setCanteenSectionFilter] = useState<string>('all');
  const [canteenSearch, setCanteenSearch] = useState('');

  // HR Attendance edit / delete state (mandatory reason)
  const [manageSearch, setManageSearch] = useState('');
  const [manageDateFilter, setManageDateFilter] = useState('');
  const [editingRecord, setEditingRecord] = useState<MealAttendanceRecord | null>(null);
  const [editStaffName, setEditStaffName] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editSectionId, setEditSectionId] = useState('');
  const [editMealDate, setEditMealDate] = useState('');
  const [editMealTime, setEditMealTime] = useState('');
  const [editReason, setEditReason] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deletingRecord, setDeletingRecord] = useState<MealAttendanceRecord | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [savingDelete, setSavingDelete] = useState(false);

  // HR QR & Settings state
  const [qrImageDataUrl, setQrImageDataUrl] = useState<string>('');
  const [regeneratingQr, setRegeneratingQr] = useState(false);
  const [printQrPosterOnly, setPrintQrPosterOnly] = useState(false);

  const [draftSections, setDraftSections] = useState<MealSection[]>([]);
  const [savingSections, setSavingSections] = useState(false);

  // HR Feedback Builder & Deploy state
  const [newQuestionPrompt, setNewQuestionPrompt] = useState('');
  const [newQuestionType, setNewQuestionType] =
    useState<MealFeedbackQuestionType>('rating');
  const [newQuestionRequired, setNewQuestionRequired] = useState(true);
  const [addingQuestion, setAddingQuestion] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<MealFeedbackQuestion | null>(null);
  const [editQuestionPrompt, setEditQuestionPrompt] = useState('');
  const [editQuestionType, setEditQuestionType] =
    useState<MealFeedbackQuestionType>('rating');
  const [campaignTitleInput, setCampaignTitleInput] = useState('');
  const [deployingCampaign, setDeployingCampaign] = useState(false);

  // HR Google Spreadsheet Sync state
  const [sheetsEnabled, setSheetsEnabled] = useState(false);
  const [sheetsWebAppUrl, setSheetsWebAppUrl] = useState('');
  const [sheetsSecretInput, setSheetsSecretInput] = useState('');
  const [sheetsClearSecret, setSheetsClearSecret] = useState(false);
  const [savingSheetsConfig, setSavingSheetsConfig] = useState(false);
  const [testingSheets, setTestingSheets] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [pullingSheets, setPullingSheets] = useState(false);

  // HR Reports state
  const [reportViewMode, setReportViewMode] =
    useState<MealReportViewMode>('attendance');
  const [attendanceFilterMode, setAttendanceFilterMode] =
    useState<MealAttendanceFilterMode>('date_range');
  const [reportStartDate, setReportStartDate] = useState<string>(() =>
    getWitaMonthStartDateString()
  );
  const [reportEndDate, setReportEndDate] = useState<string>(() =>
    getWitaDateString()
  );
  const [reportSortBy, setReportSortBy] = useState<
    'newest' | 'oldest' | 'name_asc' | 'dept_asc'
  >('newest');
  const [reportSectionFilter, setReportSectionFilter] = useState<string>('all');
  const [reportDepartmentFilter, setReportDepartmentFilter] = useState<string>('all');
  const [reportStaffSearch, setReportStaffSearch] = useState<string>('');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('');

  // History filter
  const [historyFilter, setHistoryFilter] = useState<MealHistoryCategory | 'all'>('all');

  const visibleSubTabs = useMemo(() => {
    const tabs: Array<{ id: MealSubTab; label: string; icon: typeof QrCode }> = [];
    if (isCanteenOnly) {
      tabs.push({ id: 'canteen', label: 'Absen Hari Ini', icon: Utensils });
      return tabs;
    }
    if (canStaff || canHr) {
      tabs.push({ id: 'scan', label: 'Scan QR Makan', icon: QrCode });
      tabs.push({ id: 'feedback', label: 'Feedback Kantin', icon: MessageSquarePlus });
    }
    if (canCanteen || canHr) {
      tabs.push({ id: 'canteen', label: 'Monitor Kantin', icon: Utensils });
    }
    if (canHr) {
      tabs.push({ id: 'manage', label: 'Edit / Hapus Data', icon: Edit3 });
      tabs.push({ id: 'reports', label: 'Laporan & Grafik', icon: FileSpreadsheet });
      tabs.push({ id: 'settings', label: 'Pengaturan HR', icon: Settings });
      tabs.push({ id: 'history', label: 'History', icon: History });
    }
    return tabs;
  }, [canCanteen, canHr, canStaff, isCanteenOnly]);

  useEffect(() => {
    if (!visibleSubTabs.some((t) => t.id === subTab) && visibleSubTabs.length > 0) {
      setSubTab(visibleSubTabs[0].id);
    }
  }, [subTab, visibleSubTabs]);

  useEffect(() => {
    if (!requestedSubTab?.tab) return;
    if (visibleSubTabs.some((t) => t.id === requestedSubTab.tab)) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab, visibleSubTabs]);

  const loadState = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const snap = await fetchMealState();
      setState(snap);
      setDraftSections(snap.sections);
      if (!silent) {
        setSheetsEnabled(Boolean(snap.sheetsSync?.enabled));
        setSheetsWebAppUrl(snap.sheetsSync?.scriptUrl ?? '');
        setSheetsSecretInput('');
        setSheetsClearSecret(false);
      }
      setSelectedSectionId((prev) => {
        if (prev && snap.sections.some((s) => s.id === prev && s.isActive)) {
          return prev;
        }
        return snap.activeSectionId || snap.sections[0]?.id || '';
      });
      if (snap.campaigns.length > 0) {
        setSelectedCampaignId((prev) =>
          prev && snap.campaigns.some((c) => c.id === prev)
            ? prev
            : snap.campaigns[0].id
        );
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat menu Meal.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  // Auto-refresh live board every 45s when Ibu Kantin monitor is active & visible
  useEffect(() => {
    if (subTab !== 'canteen') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadState(true);
      }
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [loadState, subTab]);

  // Generate QR data URL for HR settings view
  useEffect(() => {
    const token = state?.qrConfig?.token;
    if (!token) {
      setQrImageDataUrl('');
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(token, {
      width: 320,
      margin: 2,
      color: { dark: '#081428', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrImageDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrImageDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [state?.qrConfig?.token]);

  const feedbackGateActive = Boolean(
    state?.activeCampaign &&
      state.activeCampaign.questions.length > 0 &&
      !state.hasSubmittedActiveCampaign
  );

  const handleQrDetected = useCallback(
    async (qrCode: string) => {
      setError(null);
      setSuccessMsg(null);
      setScanningSubmit(true);
      try {
        const res = await submitMealQrScan({
          qrCode,
          sectionId: selectedSectionId || undefined,
        });
        setState(res.state);
        setLastScannedAttendance(res.attendance);
        setSuccessMsg(
          `Berhasil absen makan! ${res.attendance.staffName} (${res.attendance.department}) · Sesi ${res.attendance.sectionName} · ${res.attendance.mealDate} ${res.attendance.mealTime} WITA.`
        );
      } catch (err) {
        if (err instanceof MealScanError && err.code === 'FEEDBACK_REQUIRED') {
          void loadState(true);
        }
        setError(
          err instanceof Error ? err.message : 'Gagal mencatat absensi makan.'
        );
      } finally {
        setScanningSubmit(false);
      }
    },
    [loadState, selectedSectionId]
  );

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state?.activeCampaign) return;
    setError(null);
    setSuccessMsg(null);

    const answers = state.activeCampaign.questions.map((q) => {
      if (q.type === 'rating') {
        return {
          questionId: q.id,
          ratingValue: feedbackRatings[q.id],
        };
      }
      if (q.type === 'yes_no') {
        return {
          questionId: q.id,
          yesNoValue: feedbackYesNo[q.id],
        };
      }
      return {
        questionId: q.id,
        textValue: feedbackText[q.id] || '',
      };
    });

    setSubmittingFeedback(true);
    try {
      const nextState = await submitMealFeedback({
        campaignId: state.activeCampaign.id,
        answers,
      });
      setState(nextState);
      setFeedbackRatings({});
      setFeedbackYesNo({});
      setFeedbackText({});
      setSuccessMsg(
        'Terima kasih! Feedback kantin tersimpan. Anda sekarang bisa langsung scan QR absen makan.'
      );
      if (subTab === 'feedback') {
        setSubTab('scan');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengirim feedback kantin.'
      );
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleRegenerateQr = async () => {
    setError(null);
    setSuccessMsg(null);
    setRegeneratingQr(true);
    try {
      const nextState = await regenerateMealQr();
      setState(nextState);
      setSuccessMsg(
        `QR Code kantin diperbarui (v${nextState.qrConfig?.version}). QR Code sebelumnya otomatis tidak berlaku.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui QR Code.');
    } finally {
      setRegeneratingQr(false);
    }
  };

  const handlePrintQrPoster = () => {
    setPrintQrPosterOnly(true);
    setTimeout(() => {
      window.print();
      setTimeout(() => setPrintQrPosterOnly(false), 400);
    }, 80);
  };

  const handleSaveSections = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSavingSections(true);
    try {
      const nextState = await saveMealSections(draftSections);
      setState(nextState);
      setDraftSections(nextState.sections);
      setSuccessMsg('Pengaturan section waktu makan berhasil disimpan.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan pengaturan section makan.'
      );
    } finally {
      setSavingSections(false);
    }
  };

  const handleAddDraftSection = () => {
    setDraftSections((prev) => [
      ...prev,
      {
        id: `sec-new-${Date.now()}`,
        name: '',
        startTime: '11:00',
        endTime: '15:00',
        isActive: true,
        sortOrder: prev.length + 1,
      },
    ]);
  };

  const openEditModal = (rec: MealAttendanceRecord) => {
    setEditingRecord(rec);
    setEditStaffName(rec.staffName);
    setEditDepartment(rec.department);
    setEditSectionId(rec.sectionId);
    setEditMealDate(rec.mealDate);
    setEditMealTime(rec.mealTime);
    setEditReason('');
    setError(null);
  };

  const handleConfirmEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    if (editReason.trim().length < 3) {
      setError('Alasan (reason) perubahan wajib diisi minimal 3 karakter.');
      return;
    }
    setSavingEdit(true);
    setError(null);
    try {
      const nextState = await updateMealAttendance(editingRecord.id, {
        staffName: editStaffName.trim(),
        department: editDepartment.trim(),
        sectionId: editSectionId,
        mealDate: editMealDate,
        mealTime: editMealTime,
        reason: editReason.trim(),
      });
      setState(nextState);
      setEditingRecord(null);
      setSuccessMsg('Data absensi makan berhasil diubah dan tercatat di History.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengubah data absensi makan.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletingRecord) return;
    if (deleteReason.trim().length < 3) {
      setError('Alasan (reason) penghapusan wajib diisi minimal 3 karakter.');
      return;
    }
    setSavingDelete(true);
    setError(null);
    try {
      const nextState = await deleteMealAttendance(
        deletingRecord.id,
        deleteReason.trim()
      );
      setState(nextState);
      setDeletingRecord(null);
      setDeleteReason('');
      setSuccessMsg('Data absensi makan berhasil dihapus dan tercatat di History.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghapus data absensi makan.'
      );
    } finally {
      setSavingDelete(false);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newQuestionPrompt.trim().length < 3) {
      setError('Teks pertanyaan minimal 3 karakter.');
      return;
    }
    setAddingQuestion(true);
    setError(null);
    try {
      const nextState = await createMealFeedbackQuestion({
        prompt: newQuestionPrompt.trim(),
        type: newQuestionType,
        required: newQuestionRequired,
      });
      setState(nextState);
      setNewQuestionPrompt('');
      setSuccessMsg('Pertanyaan feedback berhasil ditambahkan.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menambah pertanyaan.'
      );
    } finally {
      setAddingQuestion(false);
    }
  };

  const handleSaveQuestionEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuestion) return;
    setError(null);
    try {
      const nextState = await updateMealFeedbackQuestion(editingQuestion.id, {
        prompt: editQuestionPrompt.trim(),
        type: editQuestionType,
      });
      setState(nextState);
      setEditingQuestion(null);
      setSuccessMsg('Pertanyaan feedback diperbarui.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengubah pertanyaan.'
      );
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    setError(null);
    try {
      const nextState = await deleteMealFeedbackQuestion(id);
      setState(nextState);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghapus pertanyaan.'
      );
    }
  };

  const handleDeployCampaign = async () => {
    setDeployingCampaign(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const nextState = await deployMealFeedbackCampaign(
        campaignTitleInput.trim() || undefined
      );
      setState(nextState);
      setCampaignTitleInput('');
      setSelectedCampaignId(nextState.campaigns[0]?.id || '');
      setSuccessMsg(
        'Survei Feedback Kantin berhasil di-deploy! Karyawan wajib mengisi 1x sebelum absen makan.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal men-deploy survei feedback.'
      );
    } finally {
      setDeployingCampaign(false);
    }
  };

  const handleCloseCampaign = async (id: string) => {
    setError(null);
    try {
      const nextState = await closeMealFeedbackCampaign(id);
      setState(nextState);
      setSuccessMsg('Periode survei feedback ditutup.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menutup survei.');
    }
  };

  const handleSaveMealSheetsConfig = async () => {
    setSavingSheetsConfig(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const nextState = await saveMealSheetsConfig({
        enabled: sheetsEnabled,
        scriptUrl: sheetsWebAppUrl.trim(),
        ...(sheetsSecretInput.trim()
          ? { scriptSecret: sheetsSecretInput.trim() }
          : {}),
        ...(sheetsClearSecret ? { clearSecret: true } : {}),
      });
      setState(nextState);
      setSheetsEnabled(Boolean(nextState.sheetsSync?.enabled));
      setSheetsWebAppUrl(nextState.sheetsSync?.scriptUrl ?? '');
      setSheetsSecretInput('');
      setSheetsClearSecret(false);
      setSuccessMsg('Konfigurasi Google Spreadsheet Meal berhasil disimpan.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan konfigurasi Google Spreadsheet Meal.'
      );
    } finally {
      setSavingSheetsConfig(false);
    }
  };

  const handleTestMealSheets = async () => {
    setTestingSheets(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await testMealSheetsConnection();
      if (res.state) {
        setState(res.state);
      }
      setSuccessMsg(
        res.message ||
          `Terhubung ke Google Spreadsheet "${res.spreadsheetName || 'Meal'}".`
      );
    } catch (err) {
      await loadState(true);
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menguji koneksi Spreadsheet Meal.'
      );
    } finally {
      setTestingSheets(false);
    }
  };

  const handleSyncMealSheetsNow = async () => {
    setSyncingSheets(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await syncMealSheetsNow();
      if (res.state) {
        setState(res.state);
      }
      setSuccessMsg(
        res.message ||
          `Data Meal & Kantin berhasil disinkronkan ke "${res.spreadsheetName || 'Spreadsheet Meal'}".`
      );
    } catch (err) {
      await loadState(true);
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyinkronkan data Meal ke Spreadsheet.'
      );
    } finally {
      setSyncingSheets(false);
    }
  };

  const handlePullMealSheets = async () => {
    setPullingSheets(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await pullMealSheets();
      if (res.state) {
        setState(res.state);
        setDraftSections(res.state.sections);
      }
      setSuccessMsg(
        res.message ||
          `Data Meal berhasil dipulihkan dari "${res.spreadsheetName || 'Spreadsheet Meal'}".`
      );
    } catch (err) {
      await loadState(true);
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memulihkan data Meal dari Spreadsheet.'
      );
    } finally {
      setPullingSheets(false);
    }
  };

  // Filtered today attendances for Ibu Kantin (always sorted newest-first)
  const filteredTodayAttendances = useMemo(() => {
    const list = state?.todayAttendances ?? [];
    const q = canteenSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (
        canteenSectionFilter !== 'all' &&
        item.sectionId !== canteenSectionFilter
      ) {
        return false;
      }
      if (q) {
        return (
          item.staffName.toLowerCase().includes(q) ||
          item.department.toLowerCase().includes(q) ||
          item.sectionName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [canteenSearch, canteenSectionFilter, state?.todayAttendances]);

  // Filtered HR manage list
  const filteredManageAttendances = useMemo(() => {
    const list = state?.attendances ?? [];
    const q = manageSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (manageDateFilter && item.mealDate !== manageDateFilter) return false;
      if (q) {
        return (
          item.staffName.toLowerCase().includes(q) ||
          item.department.toLowerCase().includes(q) ||
          item.sectionName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [manageDateFilter, manageSearch, state?.attendances]);

  // Distinct staff & departments for HR report filters
  const reportDepartments = useMemo(() => {
    const set = new Set<string>();
    for (const a of state?.attendances ?? []) {
      if (a.department && a.department !== '-') set.add(a.department);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [state?.attendances]);

  const reportStaffOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of state?.attendances ?? []) {
      if (!map.has(a.staffName)) {
        map.set(a.staffName, a.department);
      }
    }
    return Array.from(map.entries())
      .map(([name, dept]) => ({ name, dept }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [state?.attendances]);

  const mealDatesWithData = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of state?.attendances ?? []) {
      if (item.mealDate) map[item.mealDate] = (map[item.mealDate] ?? 0) + 1;
    }
    return map;
  }, [state?.attendances]);

  const filteredReportAttendances = useMemo(() => {
    const list = state?.attendances ?? [];
    return list.filter((item) => {
      if (!isWithinWitaDateRange(item.scannedAt, reportStartDate, reportEndDate)) {
        // Fallback check using item.mealDate directly if HR manually edited date
        if (
          (reportStartDate && item.mealDate < reportStartDate) ||
          (reportEndDate && item.mealDate > reportEndDate)
        ) {
          return false;
        }
      }
      if (reportSectionFilter !== 'all' && item.sectionId !== reportSectionFilter) {
        return false;
      }
      if (
        reportDepartmentFilter !== 'all' &&
        item.department !== reportDepartmentFilter
      ) {
        return false;
      }
      if (attendanceFilterMode === 'per_staff' && reportStaffSearch.trim()) {
        const q = reportStaffSearch.trim().toLowerCase();
        if (!item.staffName.toLowerCase().includes(q)) return false;
      }
      return true;
    }).slice().sort((a, b) => {
      if (reportSortBy === 'oldest') return (a.scannedAt || '').localeCompare(b.scannedAt || '');
      if (reportSortBy === 'name_asc') return a.staffName.localeCompare(b.staffName, 'id');
      if (reportSortBy === 'dept_asc') return a.department.localeCompare(b.department, 'id');
      return (b.scannedAt || '').localeCompare(a.scannedAt || '');
    });
  }, [
    attendanceFilterMode,
    reportDepartmentFilter,
    reportEndDate,
    reportSectionFilter,
    reportSortBy,
    reportStaffSearch,
    reportStartDate,
    state?.attendances,
  ]);

  const reportSectionBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of filteredReportAttendances) {
      counts.set(item.sectionName, (counts.get(item.sectionName) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [filteredReportAttendances]);

  const buildAttendanceExportPayload = useCallback((): ReportExportPayload => {
    const modeLabel =
      attendanceFilterMode === 'per_staff'
        ? `Rekap Per Staff${reportStaffSearch ? `: ${reportStaffSearch}` : ''}`
        : 'Rekap Absensi Meal Per Tanggal';

    return {
      title: `Laporan Absensi Makan Karyawan`,
      subtitle: modeLabel,
      fileBaseName: `Laporan_Absensi_Meal_${reportStartDate || 'awal'}_to_${reportEndDate || 'akhir'}`,
      metaLines: [
        `Periode: ${reportStartDate || 'Awal'} s/d ${reportEndDate || 'Sekarang'} (WITA)`,
        `Total Makan: ${filteredReportAttendances.length} porsi`,
        reportDepartmentFilter !== 'all'
          ? `Departemen: ${reportDepartmentFilter}`
          : '',
      ].filter(Boolean),
      summaryMetrics: [
        { label: 'Total Makan', value: `${filteredReportAttendances.length}` },
        ...reportSectionBreakdown
          .slice(0, 3)
          .map(([secName, count]) => ({
            label: `Sesi ${secName}`,
            value: `${count}`,
          })),
      ],
      sheets: [
        {
          name: 'Absensi Meal',
          columns: [
            'No',
            'Tanggal',
            'Jam Scan (WITA)',
            'Nama Karyawan',
            'Departemen',
            'Sesi',
            'Keterangan HR',
          ],
          rows: filteredReportAttendances.map((item, idx) => [
            idx + 1,
            item.mealDate,
            item.mealTime,
            item.staffName,
            item.department,
            item.sectionName,
            item.editReason ? `Edit HR: ${item.editReason}` : `QR v${item.qrVersion}`,
          ]),
        },
        {
          name: 'Ringkasan Sesi',
          columns: ['Sesi Makan', 'Jumlah Porsi'],
          rows: reportSectionBreakdown.map(([secName, count]) => [
            secName,
            count,
          ]),
        },
      ],
    };
  }, [
    attendanceFilterMode,
    filteredReportAttendances,
    reportDepartmentFilter,
    reportEndDate,
    reportSectionBreakdown,
    reportStaffSearch,
    reportStartDate,
  ]);

  const selectedAnalytics = useMemo(() => {
    if (!state?.allCampaignAnalytics?.length) return state?.analytics ?? null;
    return (
      state.allCampaignAnalytics.find(
        (c) => c.campaignId === selectedCampaignId
      ) ?? state.allCampaignAnalytics[0]
    );
  }, [selectedCampaignId, state?.allCampaignAnalytics, state?.analytics]);

  const filteredHistory = useMemo(() => {
    const list = state?.history ?? [];
    if (historyFilter === 'all') return list;
    return list.filter((h) => h.category === historyFilter);
  }, [historyFilter, state?.history]);

  const renderFeedbackForm = () => {
    const camp = state?.activeCampaign;
    if (!camp) {
      return (
        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-6 text-center space-y-2">
          <MessageSquarePlus className="w-8 h-8 text-[#E7C675] mx-auto" />
          <h2 className="font-display text-base font-bold text-white">
            Belum Ada Survei Feedback Aktif
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
            Saat HR men-deploy survei feedback kantin, formulir akan tampil di sini dan wajib diisi sebelum melakukan absensi makan.
          </p>
        </div>
      );
    }

    if (state?.hasSubmittedActiveCampaign) {
      return (
        <div className="bg-[#0E2242] border border-emerald-400/35 rounded-2xl p-6 text-center space-y-3">
          <CheckCircle2 className="w-9 h-9 text-emerald-300 mx-auto" />
          <h2 className="font-display text-base sm:text-lg font-bold text-white">
            Feedback Sudah Terkirim
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
            Anda sudah mengisi survei <strong>{camp.title}</strong> (1 kali per karyawan). Anda dapat langsung scan QR Code saat makan.
          </p>
        </div>
      );
    }

    return (
      <form
        onSubmit={(e) => void handleFeedbackSubmit(e)}
        className="bg-[#0E2242] border border-[#D4A853]/50 rounded-2xl p-4 sm:p-6 space-y-5"
      >
        <div className="border-b border-[#1E3A63] pb-3 space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E7C675]">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Wajib Diisi Sebelum Scan QR Absensi Makan (1x per Karyawan)</span>
          </div>
          <h2 className="font-display text-lg font-bold text-white">{camp.title}</h2>
          <p className="text-xs text-slate-300">
            Responden: <strong className="text-white">{user?.name || 'Karyawan'}</strong> · Dept.{' '}
            {user?.department || '-'}
          </p>
        </div>

        <div className="space-y-4">
          {camp.questions.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-xl border border-[#254578] bg-[#132B52] p-4 space-y-2.5"
            >
              <p className="text-xs sm:text-sm font-semibold text-white">
                {idx + 1}. {q.prompt}
                {q.required && <span className="text-red-300 ml-1">*</span>}
              </p>

              {q.type === 'rating' && (
                <div className="flex flex-wrap items-center gap-2">
                  {[1, 2, 3, 4, 5].map((val) => {
                    const active = feedbackRatings[q.id] === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          setFeedbackRatings((prev) => ({ ...prev, [q.id]: val }))
                        }
                        className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                            : 'bg-[#0B1B36] border-[#254578] text-slate-200 hover:bg-[#193768]'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            active ? 'fill-[#081428] text-[#081428]' : 'text-[#D4A853]'
                          }`}
                        />
                        <span className="tabular-nums">{val}</span>
                      </button>
                    );
                  })}
                  <span className="text-[11px] text-slate-300 ml-1">
                    (1 = Kurang Sekali · 5 = Sangat Baik)
                  </span>
                </div>
              )}

              {q.type === 'yes_no' && (
                <div className="flex items-center gap-2">
                  {(['ya', 'tidak'] as const).map((opt) => {
                    const active = feedbackYesNo[q.id] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setFeedbackYesNo((prev) => ({ ...prev, [q.id]: opt }))
                        }
                        className={`min-h-[40px] px-4 py-2 rounded-xl border text-xs font-bold uppercase transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                            : 'bg-[#0B1B36] border-[#254578] text-slate-200 hover:bg-[#193768]'
                        }`}
                      >
                        {opt === 'ya' ? 'Ya' : 'Tidak'}
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === 'text' && (
                <textarea
                  rows={2}
                  value={feedbackText[q.id] || ''}
                  onChange={(e) =>
                    setFeedbackText((prev) => ({ ...prev, [q.id]: e.target.value }))
                  }
                  placeholder="Tulis komentar atau saran untuk kantin..."
                  className="w-full px-3 py-2 rounded-xl border border-[#254578] bg-[#071122] text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                />
              )}
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submittingFeedback}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            {submittingFeedback ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ClipboardCheck className="w-4 h-4" />
            )}
            <span>Kirim Feedback &amp; Lanjut Absen</span>
          </button>
        </div>
      </form>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Card (hidden in print) */}
      <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
              <Utensils className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                {isCanteenOnly ? 'Absensi Kantin Hari Ini' : 'Meal & Absensi Kantin'}
              </h1>
              <p className="text-xs text-slate-300 truncate">
                Login: <strong className="text-white">{user?.name || 'Staf'}</strong>
                {user?.department ? ` · Dept. ${user.department}` : ''}
                {state?.todayDate ? ` · ${state.todayDate} WITA` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <FeatureManualButton feature="meal" locale={locale} />
            <button
              type="button"
              onClick={() => void loadState()}
              disabled={loading}
              aria-label="Muat ulang data Meal"
              className="min-h-[40px] min-w-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768] inline-flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        {visibleSubTabs.length > 1 && (
          <div
            role="tablist"
            aria-label="Sub-menu Meal"
            className="flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            {visibleSubTabs.map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSubTab(tab.id);
                    setError(null);
                    setSuccessMsg(null);
                  }}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border cursor-pointer ${
                    active
                      ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                      : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="print:hidden rounded-2xl border border-red-400/35 bg-red-500/15 p-4 text-xs sm:text-sm text-red-200 flex items-center gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="print:hidden rounded-2xl border border-emerald-400/35 bg-emerald-500/15 p-4 text-xs sm:text-sm text-emerald-200 flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {loading && !state ? (
        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-8 flex items-center justify-center gap-2 text-sm text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin text-[#E7C675]" />
          <span>Memuat data absensi makan...</span>
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* TAB: SCAN QR MAKAN (Karyawan & HR)                                  */}
      {/* =================================================================== */}
      {state && subTab === 'scan' && (
        <div className="space-y-5">
          {lastScannedAttendance && (
            <div className="rounded-2xl border border-emerald-400/45 bg-emerald-500/15 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-300 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <h2 className="font-display text-base font-bold text-white">
                    Berhasil Absen Makan
                  </h2>
                  <p className="text-xs sm:text-sm text-emerald-100">
                    <strong>{lastScannedAttendance.staffName}</strong> ({lastScannedAttendance.department}) · Sesi{' '}
                    <strong>{lastScannedAttendance.sectionName}</strong>
                  </p>
                  <p className="text-xs text-emerald-200 tabular-nums">
                    Tanggal: {lastScannedAttendance.mealDate} · Jam Scan: {lastScannedAttendance.mealTime} WITA
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLastScannedAttendance(null)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-emerald-400/40 bg-[#081428]/50 text-xs text-emerald-200 hover:text-white self-start sm:self-center cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {feedbackGateActive ? (
            renderFeedbackForm()
          ) : (
            <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1E3A63] pb-3">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-white">
                    Scan QR Code Absensi Makan
                  </h2>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Nama: <strong className="text-white">{user?.name}</strong> · Departemen:{' '}
                    <strong className="text-white">{user?.department || '-'}</strong>
                  </p>
                </div>

                {/* Section selector */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {state.sections
                    .filter((s) => s.isActive)
                    .map((sec) => {
                      const active = selectedSectionId === sec.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => setSelectedSectionId(sec.id)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                              : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                          }`}
                        >
                          {sec.name} ({sec.startTime}–{sec.endTime})
                        </button>
                      );
                    })}
                </div>
              </div>

              <MealQrScanner
                disabled={feedbackGateActive}
                isSubmitting={scanningSubmit}
                onDetected={handleQrDetected}
              />
            </section>
          )}

          {/* Own Meal History */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-white">
              Riwayat Makan Saya ({state.myAttendances.length})
            </h2>
            {state.myAttendances.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                Belum ada catatan scan absensi makan untuk akun ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#071122] text-slate-300 border-b border-[#1E3A63]">
                      <th className="py-2.5 px-3 font-semibold">Tanggal</th>
                      <th className="py-2.5 px-3 font-semibold">Jam Scan (WITA)</th>
                      <th className="py-2.5 px-3 font-semibold">Sesi</th>
                      <th className="py-2.5 px-3 font-semibold">Departemen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E3A63]">
                    {state.myAttendances.slice(0, 20).map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 px-3 tabular-nums text-slate-200">
                          {item.mealDate}
                        </td>
                        <td className="py-2 px-3 tabular-nums font-semibold text-[#E7C675]">
                          {item.mealTime}
                        </td>
                        <td className="py-2 px-3 text-white font-medium">
                          {item.sectionName}
                        </td>
                        <td className="py-2 px-3 text-slate-300">
                          {item.department}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB: FEEDBACK KANTIN (Karyawan)                                     */}
      {/* =================================================================== */}
      {state && subTab === 'feedback' && renderFeedbackForm()}

      {/* =================================================================== */}
      {/* TAB: MONITOR IBU KANTIN (Absen Hari Ini, Sorted Newest First)       */}
      {/* =================================================================== */}
      {state && subTab === 'canteen' && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1E3A63] pb-3">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-white">
                Daftar Karyawan Sudah Absen Makan Hari Ini ({state.todayDate})
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Diurutkan otomatis dari scan terbaru di paling atas beserta jam submit WITA. Total hari ini:{' '}
                <strong className="text-[#E7C675] tabular-nums">
                  {state.todayAttendances.length}
                </strong>{' '}
                porsi
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={canteenSearch}
                  onChange={(e) => setCanteenSearch(e.target.value)}
                  placeholder="Cari nama / departemen..."
                  className="min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
            </div>
          </div>

          {/* Section filter & count strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCanteenSectionFilter('all')}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                canteenSectionFilter === 'all'
                  ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
              }`}
            >
              Semua ({state.todayAttendances.length})
            </button>
            {state.sections.map((sec) => {
              const count = state.todayAttendances.filter(
                (a) => a.sectionId === sec.id
              ).length;
              const active = canteenSectionFilter === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setCanteenSectionFilter(sec.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors tabular-nums cursor-pointer ${
                    active
                      ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                      : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                  }`}
                >
                  {sec.name} ({count})
                </button>
              );
            })}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#071122] text-slate-300 border-b border-[#1E3A63]">
                  <th className="py-2.5 px-3 font-semibold">Jam Submit (WITA)</th>
                  <th className="py-2.5 px-3 font-semibold">Nama Karyawan</th>
                  <th className="py-2.5 px-3 font-semibold">Departemen</th>
                  <th className="py-2.5 px-3 font-semibold">Sesi Makan</th>
                  <th className="py-2.5 px-3 font-semibold">Tanggal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63]">
                {filteredTodayAttendances.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-3 text-center text-slate-400">
                      Belum ada karyawan yang scan absen makan hari ini untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredTodayAttendances.map((item, idx) => (
                    <tr
                      key={item.id}
                      className={idx === 0 ? 'bg-[#132B52]/70' : ''}
                    >
                      <td className="py-2.5 px-3 tabular-nums font-bold text-[#E7C675] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>{item.mealTime}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-white">
                        {item.staffName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-200">
                        {item.department}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-emerald-300">
                        {item.sectionName}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-300">
                        {item.mealDate}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* TAB: KELOLA / EDIT / HAPUS DATA ABSENSI (HR + Mandatory Reason)     */}
      {/* =================================================================== */}
      {state && subTab === 'manage' && canHr && (
        <div className="space-y-5">
          {/* Edit Form Card */}
          {editingRecord && (
            <form
              onSubmit={(e) => void handleConfirmEdit(e)}
              className="bg-[#0E2242] border border-[#D4A853]/60 rounded-2xl p-4 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#1E3A63] pb-3">
                <h2 className="font-display text-base font-bold text-white">
                  Edit Data Absensi: {editingRecord.staffName}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="min-h-[34px] min-w-[34px] rounded-lg border border-[#254578] bg-[#132B52] text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Nama Staf
                  </label>
                  <input
                    type="text"
                    value={editStaffName}
                    onChange={(e) => setEditStaffName(e.target.value)}
                    required
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Departemen
                  </label>
                  <input
                    type="text"
                    value={editDepartment}
                    onChange={(e) => setEditDepartment(e.target.value)}
                    required
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Sesi Makan
                  </label>
                  <select
                    value={editSectionId}
                    onChange={(e) => setEditSectionId(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white"
                  >
                    {state.sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Tanggal (YYYY-MM-DD)
                  </label>
                  <input
                    type="date"
                    value={editMealDate}
                    onChange={(e) => setEditMealDate(e.target.value)}
                    required
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Jam (HH:mm:ss)
                  </label>
                  <input
                    type="text"
                    value={editMealTime}
                    onChange={(e) => setEditMealTime(e.target.value)}
                    required
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#E7C675]">
                  Alasan Perubahan (Reason) * Wajib Diisi
                </label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  required
                  minLength={3}
                  placeholder="Contoh: Salah pilih sesi Siang padahal shift Sore"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#071122] text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {savingEdit ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </form>
          )}

          {/* Delete Reason Card */}
          {deletingRecord && (
            <form
              onSubmit={(e) => void handleConfirmDelete(e)}
              className="bg-[#0E2242] border border-red-400/50 rounded-2xl p-4 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#1E3A63] pb-3">
                <h2 className="font-display text-base font-bold text-red-200">
                  Hapus Absensi Makan: {deletingRecord.staffName} ({deletingRecord.sectionName} · {deletingRecord.mealDate} {deletingRecord.mealTime})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setDeletingRecord(null);
                    setDeleteReason('');
                  }}
                  className="min-h-[34px] min-w-[34px] rounded-lg border border-[#254578] bg-[#132B52] text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-red-200">
                  Alasan Penghapusan (Reason) * Wajib Diisi
                </label>
                <input
                  type="text"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  required
                  minLength={3}
                  placeholder="Contoh: Scan ganda saat percobaan QR oleh staf"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-red-400/40 bg-[#071122] text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-red-400"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDeletingRecord(null);
                    setDeleteReason('');
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingDelete}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {savingDelete ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>Hapus Permanen + Catat Reason</span>
                </button>
              </div>
            </form>
          )}

          {/* Attendance Management Table */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-white">
                  Kelola Data Absensi Makan HR ({filteredManageAttendances.length})
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Setiap edit atau penghapusan oleh HR mewajibkan pengisian alasan (reason) dan langsung terekam di History.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ReportDatePicker
                  ariaLabel="Filter Tanggal Absensi Makan"
                  value={manageDateFilter}
                  dataDates={mealDatesWithData}
                  compact
                  clearable
                  placeholder="Semua tanggal"
                  onChange={setManageDateFilter}
                  className="min-w-[160px]"
                />
                <input
                  type="text"
                  value={manageSearch}
                  onChange={(e) => setManageSearch(e.target.value)}
                  placeholder="Cari staf / departemen..."
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#071122] text-slate-300 border-b border-[#1E3A63]">
                    <th className="py-2.5 px-3 font-semibold">Tanggal</th>
                    <th className="py-2.5 px-3 font-semibold">Jam (WITA)</th>
                    <th className="py-2.5 px-3 font-semibold">Nama Staf</th>
                    <th className="py-2.5 px-3 font-semibold">Departemen</th>
                    <th className="py-2.5 px-3 font-semibold">Sesi</th>
                    <th className="py-2.5 px-3 font-semibold">Catatan Edit HR</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi HR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E3A63]">
                  {filteredManageAttendances.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 px-3 text-center text-slate-400">
                        Belum ada data absensi makan sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredManageAttendances.slice(0, 150).map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 px-3 tabular-nums text-slate-200 whitespace-nowrap">
                          {item.mealDate}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums font-semibold text-[#E7C675] whitespace-nowrap">
                          {item.mealTime}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-white">
                          {item.staffName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">
                          {item.department}
                        </td>
                        <td className="py-2.5 px-3 text-slate-200">
                          {item.sectionName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 max-w-[200px]">
                          {item.editReason ? (
                            <span className="text-amber-200">
                              {item.editReason} (oleh {item.editedBy})
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeletingRecord(item);
                              setDeleteReason('');
                              setError(null);
                            }}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg border border-red-400/35 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Hapus</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB: LAPORAN ABSENSI & FEEDBACK + GRAFIK (HR)                       */}
      {/* =================================================================== */}
      {state && subTab === 'reports' && canHr && (
        <div className="space-y-5">
          {/* Report Mode Switcher */}
          <div className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setReportViewMode('attendance')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                reportViewMode === 'attendance'
                  ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
              }`}
            >
              <Calendar className="w-4 h-4" />
              <span>Laporan Absensi Meal (Per Tanggal / Per Staff)</span>
            </button>
            <button
              type="button"
              onClick={() => setReportViewMode('feedback')}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                reportViewMode === 'feedback'
                  ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Laporan Feedback Kantin, Grafik &amp; Keputusan</span>
            </button>
          </div>

          {reportViewMode === 'attendance' ? (
            <div className="space-y-5">
              {/* Attendance Filter Controls */}
              <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAttendanceFilterMode('date_range')}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                        attendanceFilterMode === 'date_range'
                          ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                          : 'bg-[#132B52] border-[#254578] text-slate-200'
                      }`}
                    >
                      Rekap Per Tanggal
                    </button>
                    <button
                      type="button"
                      onClick={() => setAttendanceFilterMode('per_staff')}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                        attendanceFilterMode === 'per_staff'
                          ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                          : 'bg-[#132B52] border-[#254578] text-slate-200'
                      }`}
                    >
                      Rekap Per Staff
                    </button>
                  </div>

                  <ReportExportActions buildExportPayload={buildAttendanceExportPayload} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-300">
                      Dari Tanggal
                    </label>
                    <ReportDatePicker
                      ariaLabel="Dari Tanggal Laporan Meal"
                      value={reportStartDate}
                      dataDates={mealDatesWithData}
                      compact
                      clearable
                      placeholder="Semua awal"
                      onChange={setReportStartDate}
                      className="w-full"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-300">
                      Sampai Tanggal
                    </label>
                    <ReportDatePicker
                      ariaLabel="Sampai Tanggal Laporan Meal"
                      value={reportEndDate}
                      dataDates={mealDatesWithData}
                      compact
                      clearable
                      placeholder="Semua akhir"
                      onChange={setReportEndDate}
                      className="w-full"
                    />
                  </div>
                  {(() => {
                    const chk = validateWitaDateRange(reportStartDate, reportEndDate, activeLocale);
                    return !chk.valid && chk.error ? (
                      <div className="sm:col-span-2 lg:col-span-5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-[11px] text-rose-100">
                        {chk.error}
                      </div>
                    ) : null;
                  })()}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-300">
                      Section Makan
                    </label>
                    <select
                      value={reportSectionFilter}
                      onChange={(e) => setReportSectionFilter(e.target.value)}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white"
                    >
                      <option value="all">Semua Section</option>
                      {state.sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-300">
                      Departemen
                    </label>
                    <select
                      value={reportDepartmentFilter}
                      onChange={(e) => setReportDepartmentFilter(e.target.value)}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white"
                    >
                      <option value="all">Semua Departemen</option>
                      {reportDepartments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-300">
                      Urutkan (Sort By)
                    </label>
                    <select
                      value={reportSortBy}
                      onChange={(e) =>
                        setReportSortBy(
                          e.target.value as 'newest' | 'oldest' | 'name_asc' | 'dept_asc'
                        )
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white"
                    >
                      <option value="newest">Terbaru</option>
                      <option value="oldest">Terlama</option>
                      <option value="name_asc">Nama Staff (A–Z)</option>
                      <option value="dept_asc">Departemen (A–Z)</option>
                    </select>
                  </div>
                  {attendanceFilterMode === 'per_staff' && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-300">
                        Pilih / Cari Staff
                      </label>
                      <input
                        list="meal-report-staff-list"
                        type="text"
                        value={reportStaffSearch}
                        onChange={(e) => setReportStaffSearch(e.target.value)}
                        placeholder="Ketik nama staff..."
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-500"
                      />
                      <datalist id="meal-report-staff-list">
                        {reportStaffOptions.map((st) => (
                          <option key={st.name} value={st.name}>
                            {st.name} ({st.dept})
                          </option>
                        ))}
                      </datalist>
                    </div>
                  )}
                </div>
              </section>

              {/* Printable Attendance Sheet */}
              <div className="bg-[#0E2242] print:bg-white border border-[#1E3A63] print:border-slate-300 rounded-2xl p-4 sm:p-6 space-y-4 print:text-slate-900">
                <div className="border-b border-[#1E3A63] print:border-slate-300 pb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#E7C675] print:text-slate-700">
                      Aston Inn Mataram · Laporan Absensi Makan Karyawan
                    </p>
                    <h2 className="font-display text-lg font-bold text-white print:text-slate-900 mt-0.5">
                      {attendanceFilterMode === 'per_staff'
                        ? `Rekap Per Staff${reportStaffSearch ? `: ${reportStaffSearch}` : ''}`
                        : 'Rekap Absensi Meal Per Tanggal'}
                    </h2>
                    <p className="text-xs text-slate-300 print:text-slate-600 tabular-nums mt-0.5">
                      Periode: {reportStartDate || 'Awal'} s/d {reportEndDate || 'Sekarang'} · Total:{' '}
                      <strong>{filteredReportAttendances.length}</strong> porsi
                    </p>
                  </div>
                </div>

                {/* Section KPI summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-[#254578] print:border-slate-300 bg-[#132B52] print:bg-slate-50 p-3">
                    <p className="text-[11px] text-slate-400 print:text-slate-600">
                      Total Makan
                    </p>
                    <p className="text-base sm:text-lg font-bold text-[#E7C675] print:text-slate-900 tabular-nums mt-0.5">
                      {filteredReportAttendances.length}
                    </p>
                  </div>
                  {reportSectionBreakdown.map(([secName, count]) => (
                    <div
                      key={secName}
                      className="rounded-xl border border-[#254578] print:border-slate-300 bg-[#132B52] print:bg-slate-50 p-3"
                    >
                      <p className="text-[11px] text-slate-400 print:text-slate-600">
                        Sesi {secName}
                      </p>
                      <p className="text-base sm:text-lg font-bold text-white print:text-slate-900 tabular-nums mt-0.5">
                        {count}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="overflow-x-auto print:overflow-visible">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#071122] print:bg-slate-100 text-slate-300 print:text-slate-800 border-b border-[#1E3A63] print:border-slate-300">
                        <th className="py-2.5 px-3 font-semibold">No</th>
                        <th className="py-2.5 px-3 font-semibold">Tanggal</th>
                        <th className="py-2.5 px-3 font-semibold">Jam Scan (WITA)</th>
                        <th className="py-2.5 px-3 font-semibold">Nama Karyawan</th>
                        <th className="py-2.5 px-3 font-semibold">Departemen</th>
                        <th className="py-2.5 px-3 font-semibold">Sesi</th>
                        <th className="py-2.5 px-3 font-semibold">Keterangan HR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E3A63] print:divide-slate-200">
                      {filteredReportAttendances.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="py-6 px-3 text-center text-slate-400 print:text-slate-500"
                          >
                            Tidak ada data absensi makan pada rentang filter tersebut.
                          </td>
                        </tr>
                      ) : (
                        filteredReportAttendances.map((item, idx) => (
                          <tr key={item.id}>
                            <td className="py-2 px-3 tabular-nums text-slate-300 print:text-slate-700">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3 tabular-nums whitespace-nowrap text-slate-200 print:text-slate-900">
                              {item.mealDate}
                            </td>
                            <td className="py-2 px-3 tabular-nums font-semibold text-[#E7C675] print:text-slate-900 whitespace-nowrap">
                              {item.mealTime}
                            </td>
                            <td className="py-2 px-3 font-medium text-white print:text-slate-900">
                              {item.staffName}
                            </td>
                            <td className="py-2 px-3 text-slate-200 print:text-slate-800">
                              {item.department}
                            </td>
                            <td className="py-2 px-3 text-slate-200 print:text-slate-800">
                              {item.sectionName}
                            </td>
                            <td className="py-2 px-3 text-slate-300 print:text-slate-600">
                              {item.editReason
                                ? `Edit HR: ${item.editReason}`
                                : `QR v${item.qrVersion}`}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <MealFeedbackCharts
              analytics={selectedAnalytics}
              allCampaignAnalytics={state.allCampaignAnalytics}
              submissions={state.submissions}
              selectedCampaignId={selectedCampaignId}
              onSelectCampaign={setSelectedCampaignId}
            />
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB: PENGATURAN HR (QR Code, Sections, Pertanyaan & Deploy Feedback)*/}
      {/* =================================================================== */}
      {state && subTab === 'settings' && canHr && (
        <div className="space-y-6">
          {/* 1. QR Code Kantin Tunggal */}
          <section className="bg-[#0E2242] print:bg-white border border-[#1E3A63] print:border-slate-300 rounded-2xl p-4 sm:p-6 space-y-4 print:text-slate-900">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-base sm:text-lg font-bold text-white print:text-slate-900">
                  1. QR Code Absensi Kantin (Hanya 1 QR Valid)
                </h2>
                <p className="text-xs text-slate-300 print:text-slate-600 max-w-xl">
                  Cetak &amp; tempel QR Code ini di meja kantin. Jika Anda menekan <strong>Perbarui QR Code</strong>, kode lama otomatis tidak berlaku lagi dan hanya QR terbaru ini yang valid saat dipindai karyawan.
                </p>
                {state.qrConfig && (
                  <p className="text-xs text-slate-300 print:text-slate-700 pt-1">
                    Versi Aktif: <strong className="text-[#E7C675] print:text-slate-900">v{state.qrConfig.version}</strong>
                    <span aria-hidden="true"> · </span>
                    Diperbarui: <span className="tabular-nums">{formatDateTimeWita(state.qrConfig.updatedAt)} WITA</span> oleh{' '}
                    {state.qrConfig.updatedBy}
                  </p>
                )}
              </div>

              <div className="print:hidden flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleRegenerateQr()}
                  disabled={regeneratingQr}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {regeneratingQr ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  <span>Perbarui QR Code</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintQrPoster}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-[#E7C675]" />
                  <span>Cetak Poster QR</span>
                </button>
              </div>
            </div>

            {state.qrConfig && (
              <div className="rounded-2xl border border-[#254578] print:border-slate-400 bg-white p-6 flex flex-col items-center justify-center gap-3 text-slate-900 max-w-sm mx-auto">
                <p className="font-display text-sm font-bold tracking-tight text-[#081428]">
                  ASTON INN MATARAM · ABSEN MAKAN KANTIN
                </p>
                {qrImageDataUrl ? (
                  <img
                    src={qrImageDataUrl}
                    alt="QR Code Absensi Kantin Aston Inn Mataram"
                    className="w-56 h-56 object-contain"
                  />
                ) : (
                  <div className="w-56 h-56 flex items-center justify-center bg-slate-100 rounded-xl">
                    <Loader2 className="w-6 h-6 animate-spin text-slate-500" />
                  </div>
                )}
                <p className="font-mono text-xs font-semibold text-slate-700">
                  {state.qrConfig.token} · v{state.qrConfig.version}
                </p>
                <p className="text-[11px] text-slate-500 text-center">
                  Login ke Dashboard -&gt; Menu Meal -&gt; Scan QR untuk mencatat makan
                </p>
              </div>
            )}
          </section>

          {/* 2. Pengaturan Section Waktu Makan (Siang, Sore, Malam) */}
          <form
            onSubmit={(e) => void handleSaveSections(e)}
            className={`${printQrPosterOnly ? 'print:hidden' : ''} bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A63] pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  2. Pengaturan Section Waktu Makan (Siang, Sore, Malam)
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Atur nama section dan rentang jam aktif (WITA). Saat karyawan membuka menu Meal, sesi terpilih otomatis sesuai jam berjalan.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddDraftSection}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-[#E7C675] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Section</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {draftSections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="grid grid-cols-1 sm:grid-cols-[1fr_130px_130px_110px_auto] gap-2.5 items-center rounded-xl border border-[#254578] bg-[#132B52] p-3"
                >
                  <input
                    type="text"
                    value={sec.name}
                    onChange={(e) =>
                      setDraftSections((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, name: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Nama Section (misal: Siang)"
                    required
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#071122] text-xs text-white"
                  />
                  <input
                    type="time"
                    value={sec.startTime}
                    onChange={(e) =>
                      setDraftSections((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, startTime: e.target.value } : item
                        )
                      )
                    }
                    required
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#071122] text-xs text-white tabular-nums"
                  />
                  <input
                    type="time"
                    value={sec.endTime}
                    onChange={(e) =>
                      setDraftSections((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, endTime: e.target.value } : item
                        )
                      )
                    }
                    required
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#071122] text-xs text-white tabular-nums"
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sec.isActive}
                      onChange={(e) =>
                        setDraftSections((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, isActive: e.target.checked } : item
                          )
                        )
                      }
                      className="w-4 h-4 accent-[#D4A853]"
                    />
                    <span>Aktif</span>
                  </label>
                  <button
                    type="button"
                    disabled={draftSections.length <= 1}
                    onClick={() =>
                      setDraftSections((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Hapus section"
                    className="min-h-[36px] min-w-[36px] rounded-lg border border-red-400/35 bg-red-500/15 text-red-200 disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSections}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {savingSections ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Simpan Section Makan</span>
              </button>
            </div>
          </form>

          {/* 3. Pertanyaan & Deploy Feedback Kantin */}
          <section
            className={`${printQrPosterOnly ? 'print:hidden' : ''} bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-5`}
          >
            <div className="border-b border-[#1E3A63] pb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  3. Pertanyaan &amp; Deploy Survei Feedback Kantin
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Semua pertanyaan diatur oleh HR. Saat survei di-deploy, seluruh karyawan wajib mengisi feedback (1x per deploy) sebelum bisa melakukan scan absen makan.
                </p>
              </div>
              {state.activeCampaign ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-emerald-300">
                    Sedang Aktif: {state.activeCampaign.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCloseCampaign(state.activeCampaign!.id)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-400/40 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-xs font-semibold cursor-pointer"
                  >
                    Tutup Survei Aktif
                  </button>
                </div>
              ) : null}
            </div>

            {/* Add Question Form */}
            <form
              onSubmit={(e) => void handleAddQuestion(e)}
              className="rounded-xl border border-[#254578] bg-[#132B52] p-4 space-y-3"
            >
              <p className="text-xs font-bold text-[#E7C675]">
                Tambah Pertanyaan Feedback Baru
              </p>
              <div className="grid grid-cols-1 md:grid-cols-[1fr_200px_auto] gap-3 items-center">
                <input
                  type="text"
                  value={newQuestionPrompt}
                  onChange={(e) => setNewQuestionPrompt(e.target.value)}
                  placeholder="Contoh: Bagaimana rasa dan kebersihan makanan kantin minggu ini?"
                  required
                  minLength={3}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#071122] text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                />
                <select
                  value={newQuestionType}
                  onChange={(e) =>
                    setNewQuestionType(e.target.value as MealFeedbackQuestionType)
                  }
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white"
                >
                  <option value="rating">Skala Bintang (1–5 Poin)</option>
                  <option value="yes_no">Pilihan Ya / Tidak</option>
                  <option value="text">Isian Teks / Saran</option>
                </select>
                <button
                  type="submit"
                  disabled={addingQuestion}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {addingQuestion ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span>Tambah Pertanyaan</span>
                </button>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newQuestionRequired}
                  onChange={(e) => setNewQuestionRequired(e.target.checked)}
                  className="w-4 h-4 accent-[#D4A853]"
                />
                <span>Wajib diisi karyawan</span>
              </label>
            </form>

            {/* Questions List */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-300">
                Daftar Pertanyaan Tersimpan ({state.feedbackQuestions.length})
              </p>
              {state.feedbackQuestions.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">
                  Belum ada pertanyaan. Klik tombol <strong>Tambah Pertanyaan</strong> di atas untuk membuat pertanyaan survei kantin.
                </p>
              ) : (
                state.feedbackQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    {editingQuestion?.id === q.id ? (
                      <form
                        onSubmit={(e) => void handleSaveQuestionEdit(e)}
                        className="flex-1 flex flex-col sm:flex-row gap-2"
                      >
                        <input
                          type="text"
                          value={editQuestionPrompt}
                          onChange={(e) => setEditQuestionPrompt(e.target.value)}
                          className="flex-1 min-h-[36px] px-3 py-1 rounded-lg border border-[#254578] bg-[#071122] text-xs text-white"
                        />
                        <select
                          value={editQuestionType}
                          onChange={(e) =>
                            setEditQuestionType(
                              e.target.value as MealFeedbackQuestionType
                            )
                          }
                          className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#071122] text-xs text-white"
                        >
                          <option value="rating">Skala 1–5</option>
                          <option value="yes_no">Ya / Tidak</option>
                          <option value="text">Teks</option>
                        </select>
                        <button
                          type="submit"
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-[#D4A853] text-[#081428] text-xs font-bold cursor-pointer"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingQuestion(null)}
                          className="min-h-[36px] px-3 py-1 rounded-lg border border-[#254578] text-xs text-slate-300 cursor-pointer"
                        >
                          Batal
                        </button>
                      </form>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-medium text-white">
                            {idx + 1}. {q.prompt}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Tipe:{' '}
                            {q.type === 'rating'
                              ? 'Skala Bintang 1–5'
                              : q.type === 'yes_no'
                                ? 'Ya / Tidak'
                                : 'Isian Teks'}
                            <span aria-hidden="true"> · </span>
                            {q.required ? 'Wajib' : 'Opsional'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuestion(q);
                              setEditQuestionPrompt(q.prompt);
                              setEditQuestionType(q.type);
                            }}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-slate-200 hover:text-white cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteQuestion(q.id)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-red-400/35 bg-red-500/15 text-xs text-red-200 cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Deploy Bar */}
            <div className="rounded-xl border border-[#D4A853]/40 bg-[#071122] p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <input
                type="text"
                value={campaignTitleInput}
                onChange={(e) => setCampaignTitleInput(e.target.value)}
                placeholder="Judul Periode Survei (opsional, contoh: Evaluasi Kantin Bulan Ini)"
                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
              />
              <button
                type="button"
                disabled={deployingCampaign || state.feedbackQuestions.length === 0}
                onClick={() => void handleDeployCampaign()}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {deployingCampaign ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Rocket className="w-4 h-4" />
                )}
                <span>Deploy Feedback ke Semua Karyawan</span>
              </button>
            </div>
          </section>

          {/* 4. Penyimpanan Google Spreadsheet dipusatkan di IT -> Database */}
          <div className={printQrPosterOnly ? 'print:hidden' : ''}>
            <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-4 py-3 text-xs text-slate-300 flex items-center gap-2.5">
              <FileSpreadsheet className="w-4 h-4 text-[#E7C675] shrink-0" />
              <span>
                Pengaturan koneksi Google Spreadsheet untuk Meal &amp; Kantin kini dipusatkan di menu{' '}
                <strong className="text-[#E7C675]">IT → Database</strong>.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB: HISTORY (Audit Log Seluruh Aktivitas Meal + Alasan HR)         */}
      {/* =================================================================== */}
      {state && subTab === 'history' && canHr && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E3A63] pb-3">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-white">
                History Aktivitas Menu Meal ({filteredHistory.length})
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Mencatat setiap scan QR makan, perubahan QR/section, edit/hapus data beserta reason HR, dan survei feedback kantin.
              </p>
            </div>

            <select
              value={historyFilter}
              onChange={(e) =>
                setHistoryFilter(e.target.value as MealHistoryCategory | 'all')
              }
              aria-label="Filter kategori history"
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white"
            >
              <option value="all">Semua Aktivitas</option>
              <option value="meal_scan">Scan QR Makan</option>
              <option value="attendance_edit">Edit Absensi (HR)</option>
              <option value="attendance_delete">Hapus Absensi (HR)</option>
              <option value="qr_regenerate">Perbarui QR Code</option>
              <option value="section_update">Pengaturan Section</option>
              <option value="feedback_question_update">Pertanyaan Feedback</option>
              <option value="feedback_deploy">Deploy / Tutup Feedback</option>
              <option value="feedback_submit">Isi Feedback Karyawan</option>
              <option value="sheets_sync">Sinkronisasi Spreadsheet</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#071122] text-slate-300 border-b border-[#1E3A63]">
                  <th className="py-2.5 px-3 font-semibold">Waktu (WITA)</th>
                  <th className="py-2.5 px-3 font-semibold">Kategori</th>
                  <th className="py-2.5 px-3 font-semibold">Pelaku</th>
                  <th className="py-2.5 px-3 font-semibold">Ringkasan Aktivitas</th>
                  <th className="py-2.5 px-3 font-semibold">Alasan (Reason)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63]">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 px-3 text-center text-slate-400">
                      Belum ada catatan history pada kategori ini.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2.5 px-3 tabular-nums whitespace-nowrap text-slate-300">
                        {formatDateTimeWita(h.timestamp)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#E7C675] whitespace-nowrap">
                        {HISTORY_CATEGORY_LABEL[h.category] ?? h.category}
                      </td>
                      <td className="py-2.5 px-3 text-white whitespace-nowrap">
                        <div>{h.actorName}</div>
                        <div className="text-[11px] text-slate-400">
                          {h.actorDepartment}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 max-w-md">
                        {h.summary}
                      </td>
                      <td className="py-2.5 px-3 text-amber-200 max-w-xs">
                        {h.reason || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
