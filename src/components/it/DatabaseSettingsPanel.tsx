import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Mail,
  RefreshCw,
  Save,
  Send,
} from 'lucide-react';
import { fleetApi } from '../../api/fleetApi';
import {
  authFetch,
  fetchApprovalEmailConfig,
  pullDashboardSheetsNow,
  saveApprovalEmailConfig,
  sendTestApprovalEmail,
  syncDashboardSheetsNow,
  testDashboardSheetsConnection,
  updateDashboardSheetsConfig,
} from '../../services/authClient';
import {
  pullFinanceFromSheets,
  syncFinanceSheetsNow,
  testFinanceSheetsConnection,
  updateFinanceSheetsConfig,
} from '../../services/financeClient';
import {
  pullHrPermitFromSheets,
  saveHrPermitSheetsConfig,
  syncHrPermitSheetsNow,
  testHrPermitSheetsConnection,
} from '../../services/hrClient';
import {
  pullCardSheets,
  pullFoSheets,
  pullWoSheets,
  saveCardConfig,
  saveFoSettings,
  saveWoSheetsConfig,
  syncCardSheetsNow,
  syncFoSheetsNow,
  syncWoSheetsNow,
  testCardSheetsConnection,
  testFoSheetsConnection,
  testWoSheetsConnection,
  type SheetsSyncConfig,
} from '../../services/foClient';
import {
  pullHkFromSheets,
  syncHkSheetsNow,
  testHkSheetsConnection,
  updateHkSheetsConfig,
} from '../../services/hkClient';
import {
  pullMealSheets,
  saveMealSheetsConfig,
  syncMealSheetsNow,
  testMealSheetsConnection,
} from '../../services/mealClient';
import {
  pullModSheets,
  saveModSheetsConfig,
  syncModSheetsNow,
  testModSheetsConnection,
} from '../../services/modClient';
import {
  pullSalesSheets,
  saveSalesSheetsConfig,
  syncSalesSheetsNow,
  testSalesSheetsConnection,
} from '../../services/salesClient';
import {
  pullGStoreFromSheets,
  saveGStoreSheetsConfig,
  syncGStoreSheetsNow,
  testGStoreSheetsConnection,
} from '../../services/gstoreClient';
import type { FleetSheetsSyncConfig } from '../../types/fleet';
import { SpreadsheetSyncPanel } from '../SpreadsheetSyncPanel';

export type DatabaseModuleId =
  | 'dashboard'
  | 'fo'
  | 'fo-card'
  | 'wo'
  | 'hk'
  | 'meal'
  | 'mod'
  | 'sales'
  | 'finance'
  | 'finance-gstore'
  | 'hr-permit'
  | 'tv';

interface DatabaseModuleMeta {
  id: DatabaseModuleId;
  title: string;
  subtitle: string;
  scriptFile: string;
}

const DATABASE_MODULES: DatabaseModuleMeta[] = [
  {
    id: 'dashboard',
    title: 'Dashboard & Pengguna',
    subtitle: 'Akun user, hak akses, notifikasi, permintaan akses, & ringkasan sistem',
    scriptFile: 'google-apps-script.gs',
  },
  {
    id: 'fo',
    title: 'Front Office (FO)',
    subtitle: 'Operasional FO, BBM kendaraan, log tamu, penawaran, & pengaturan FO',
    scriptFile: 'fo-apps-script.gs',
  },
  {
    id: 'fo-card',
    title: 'FO · Key Card Inventory',
    subtitle: 'Stok kartu kamar, baseline, check-in/out kartu, & selisih kartu hilang',
    scriptFile: 'fo-card-apps-script.gs',
  },
  {
    id: 'wo',
    title: 'Work Order (WO)',
    subtitle: 'Tiket work order lintas departemen, progres penanganan, & riwayat WO',
    scriptFile: 'wo-apps-script.gs',
  },
  {
    id: 'hk',
    title: 'Housekeeping (PA & Room)',
    subtitle: 'Checklist Public Area, inspeksi kamar, foto, & approval Housekeeping',
    scriptFile: 'hk-apps-script.gs',
  },
  {
    id: 'meal',
    title: 'Meal & Kantin',
    subtitle: 'Jadwal menu, absensi makan karyawan, scan QR, & feedback kantin',
    scriptFile: 'meal-apps-script.gs',
  },
  {
    id: 'mod',
    title: 'MOD Report',
    subtitle: 'Laporan Manager on Duty harian, verifikasi 2 tahap, & target sub-section',
    scriptFile: 'mod-apps-script.gs',
  },
  {
    id: 'sales',
    title: 'Sales Call',
    subtitle: 'Kunjungan klien Sales, kontak prospek, follow-up, & folder foto Drive',
    scriptFile: 'sales-apps-script.gs',
  },
  {
    id: 'finance',
    title: 'F&B · FB Store',
    subtitle: 'Artikel barang, barang masuk/keluar, adjustment stok, & laporan FB Store',
    scriptFile: 'finance-apps-script.gs',
  },
  {
    id: 'finance-gstore',
    title: 'Finance · GStore',
    subtitle: 'Stok General Store (nama & qty), pelaku submit, waktu WITA, & riwayat QR',
    scriptFile: 'gstore-apps-script.gs',
  },
  {
    id: 'hr-permit',
    title: 'HR · Permit (EOP)',
    subtitle: 'Pengajuan Employee Official Permit, approval berjenjang WA, & laporan EOP',
    scriptFile: 'hr-permit-apps-script.gs',
  },
  {
    id: 'tv',
    title: 'TV / DisplayGrid',
    subtitle: 'Inventaris perangkat TV kamar, status online, konfigurasi, & grup layar',
    scriptFile: 'tv-apps-script.gs',
  },
];

interface ModuleDraftState {
  enabled: boolean;
  webAppUrl: string;
  secretInput: string;
  clearSecret: boolean;
  saving: boolean;
  testing: boolean;
  syncing: boolean;
  pulling: boolean;
  notice: { type: 'ok' | 'error'; text: string } | null;
}

const DEFAULT_DRAFT: ModuleDraftState = {
  enabled: false,
  webAppUrl: '',
  secretInput: '',
  clearSecret: false,
  saving: false,
  testing: false,
  syncing: false,
  pulling: false,
  notice: null,
};

function normalizeConfig(
  raw?: SheetsSyncConfig | FleetSheetsSyncConfig | null
): SheetsSyncConfig | null {
  if (!raw) return null;
  return {
    enabled: Boolean(raw.enabled),
    scriptUrl: raw.scriptUrl || '',
    secretConfigured: Boolean(raw.secretConfigured),
    maskedSecret: raw.maskedSecret || '',
    lastSyncedSpreadsheetName: raw.lastSyncedSpreadsheetName,
    lastSyncAt: raw.lastSyncAt,
    lastSyncStatus: raw.lastSyncStatus,
    lastSyncMessage: raw.lastSyncMessage,
  };
}

function getModuleStatus(
  config: SheetsSyncConfig | null | undefined
): 'connected' | 'error' | 'pending' | 'unconfigured' {
  if (!config || !config.scriptUrl.trim()) return 'unconfigured';
  if (config.lastSyncStatus === 'ok') return 'connected';
  if (config.lastSyncStatus === 'error') return 'error';
  return 'pending';
}

function formatWitaShort(iso?: string): string {
  if (!iso) return 'Belum pernah';
  try {
    return (
      new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Makassar',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(iso)) + ' WITA'
    );
  } catch {
    return iso;
  }
}

export const DatabaseSettingsPanel: React.FC = () => {
  const [configs, setConfigs] = useState<
    Partial<Record<DatabaseModuleId, SheetsSyncConfig | null>>
  >({});
  const [drafts, setDrafts] = useState<Record<DatabaseModuleId, ModuleDraftState>>(
    () =>
      Object.fromEntries(
        DATABASE_MODULES.map((m) => [m.id, { ...DEFAULT_DRAFT }])
      ) as Record<DatabaseModuleId, ModuleDraftState>
  );
  const [expandedId, setExpandedId] = useState<DatabaseModuleId | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Email Approval (Google Apps Script) state
  const [emailExpanded, setEmailExpanded] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [emailScriptUrl, setEmailScriptUrl] = useState('');
  const [emailSecretInput, setEmailSecretInput] = useState('');
  const [emailSecretConfigured, setEmailSecretConfigured] = useState(false);
  const [emailClearSecret, setEmailClearSecret] = useState(false);
  const [emailAppBaseUrl, setEmailAppBaseUrl] = useState('https://astonim.my.id');
  const [emailExtraLeaders, setEmailExtraLeaders] = useState('');
  const [emailTestTo, setEmailTestTo] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailTesting, setEmailTesting] = useState(false);
  const [emailNotice, setEmailNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    void fetchApprovalEmailConfig()
      .then((cfg) => {
        setEmailEnabled(Boolean(cfg.enabled));
        setEmailScriptUrl(cfg.scriptUrl || '');
        setEmailSecretConfigured(Boolean(cfg.secretConfigured));
        setEmailAppBaseUrl(cfg.appBaseUrl || 'https://astonim.my.id');
        setEmailExtraLeaders(cfg.extraLeaderEmails || '');
      })
      .catch(() => {
        // Non-blocking on initial mount
      });
  }, []);

  const handleSaveEmailApproval = async () => {
    setEmailSaving(true);
    setEmailNotice(null);
    try {
      const saved = await saveApprovalEmailConfig({
        enabled: emailEnabled,
        scriptUrl: emailScriptUrl.trim(),
        ...(emailSecretInput.trim() ? { secretToken: emailSecretInput.trim() } : {}),
        ...(emailClearSecret ? { clearSecret: true } : {}),
        appBaseUrl: emailAppBaseUrl.trim() || 'https://astonim.my.id',
        extraLeaderEmails: emailExtraLeaders.trim(),
      });
      setEmailEnabled(Boolean(saved.enabled));
      setEmailScriptUrl(saved.scriptUrl || '');
      setEmailSecretConfigured(Boolean(saved.secretConfigured));
      setEmailSecretInput('');
      setEmailClearSecret(false);
      setEmailAppBaseUrl(saved.appBaseUrl || 'https://astonim.my.id');
      setEmailExtraLeaders(saved.extraLeaderEmails || '');
      setEmailNotice({
        type: 'ok',
        text: 'Pengaturan Email Approval Otomatis berhasil disimpan.',
      });
    } catch (err) {
      setEmailNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan pengaturan Email Approval.',
      });
    } finally {
      setEmailSaving(false);
    }
  };

  const handleTestEmailApproval = async () => {
    if (!emailTestTo.trim()) {
      setEmailNotice({
        type: 'err',
        text: 'Isi alamat email tujuan tes terlebih dahulu.',
      });
      return;
    }
    setEmailTesting(true);
    setEmailNotice(null);
    try {
      const res = await sendTestApprovalEmail(emailTestTo.trim());
      setEmailNotice({
        type: 'ok',
        text: res.message || `Email tes terkirim ke ${emailTestTo.trim()}.`,
      });
    } catch (err) {
      setEmailNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengirim email tes.',
      });
    } finally {
      setEmailTesting(false);
    }
  };

  const applyConfigToModule = useCallback(
    (id: DatabaseModuleId, nextRaw?: SheetsSyncConfig | FleetSheetsSyncConfig | null, resetSecret = false) => {
      const normalized = normalizeConfig(nextRaw);
      setConfigs((prev) => ({ ...prev, [id]: normalized }));
      setDrafts((prev) => ({
        ...prev,
        [id]: {
          ...prev[id],
          enabled: Boolean(normalized?.enabled),
          webAppUrl: normalized?.scriptUrl || '',
          secretInput: resetSecret ? '' : prev[id].secretInput,
          clearSecret: resetSecret ? false : prev[id].clearSecret,
        },
      }));
    },
    []
  );

  const patchDraft = useCallback(
    (id: DatabaseModuleId, patch: Partial<ModuleDraftState>) => {
      setDrafts((prev) => ({
        ...prev,
        [id]: { ...prev[id], ...patch },
      }));
    },
    []
  );

  const loadOverview = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);
      try {
        const res = await authFetch('/api/database/sheets-overview');
        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            data?.error || 'Gagal memuat ringkasan konfigurasi Google Spreadsheet.'
          );
        }
        const incoming = (data?.configs || {}) as Partial<
          Record<DatabaseModuleId, SheetsSyncConfig | FleetSheetsSyncConfig | null>
        >;
        const nextConfigs: Partial<Record<DatabaseModuleId, SheetsSyncConfig | null>> = {};
        setDrafts((prev) => {
          const nextDrafts = { ...prev };
          for (const mod of DATABASE_MODULES) {
            const norm = normalizeConfig(incoming[mod.id] ?? null);
            nextConfigs[mod.id] = norm;
            nextDrafts[mod.id] = {
              ...nextDrafts[mod.id],
              enabled: Boolean(norm?.enabled),
              webAppUrl: norm?.scriptUrl || '',
              secretInput: '',
              clearSecret: false,
            };
          }
          return nextDrafts;
        });
        setConfigs(nextConfigs);
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat konfigurasi Google Spreadsheet.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  const statusCounts = useMemo(() => {
    let connected = 0;
    let error = 0;
    let pending = 0;
    let unconfigured = 0;
    for (const mod of DATABASE_MODULES) {
      const st = getModuleStatus(configs[mod.id]);
      if (st === 'connected') connected++;
      else if (st === 'error') error++;
      else if (st === 'pending') pending++;
      else unconfigured++;
    }
    return { connected, error, pending, unconfigured };
  }, [configs]);

  const handleSave = async (id: DatabaseModuleId) => {
    const draft = drafts[id];
    const payload = {
      enabled: draft.enabled,
      scriptUrl: draft.webAppUrl.trim(),
      ...(draft.secretInput.trim() ? { scriptSecret: draft.secretInput.trim() } : {}),
      clearSecret: draft.clearSecret,
    };

    patchDraft(id, { saving: true, notice: null });
    try {
      let nextCfg: SheetsSyncConfig | FleetSheetsSyncConfig | null = null;
      switch (id) {
        case 'dashboard': {
          nextCfg = await updateDashboardSheetsConfig(payload);
          break;
        }
        case 'fo': {
          const state = await saveFoSettings({ sheetsSync: payload });
          nextCfg = state.settings?.sheetsSync ?? null;
          break;
        }
        case 'fo-card': {
          const state = await saveCardConfig({ sheetsSync: payload });
          nextCfg = state.cardConfig?.sheetsSync ?? null;
          break;
        }
        case 'wo': {
          const res = await saveWoSheetsConfig(payload);
          nextCfg = res.sheetsSync ?? res.state?.settings?.woSheetsSync ?? null;
          break;
        }
        case 'hk': {
          const res = await updateHkSheetsConfig(payload);
          nextCfg = res.sheetsSync ?? res.state?.sheetsSync ?? null;
          break;
        }
        case 'meal': {
          const state = await saveMealSheetsConfig(payload);
          nextCfg = state?.sheetsSync ?? null;
          break;
        }
        case 'mod': {
          const res = await saveModSheetsConfig(payload);
          nextCfg = res.sheetsSync ?? res.state?.sheetsSync ?? null;
          break;
        }
        case 'sales': {
          nextCfg = await saveSalesSheetsConfig(payload);
          break;
        }
        case 'finance': {
          const res = await updateFinanceSheetsConfig(payload);
          nextCfg = res.sheetsSync ?? res.state?.sheetsSync ?? null;
          break;
        }
        case 'finance-gstore': {
          const res = await saveGStoreSheetsConfig(payload);
          nextCfg = res.sheetsSync ?? null;
          break;
        }
        case 'hr-permit': {
          const res = await saveHrPermitSheetsConfig(payload);
          nextCfg = res.sheetsSync ?? null;
          break;
        }
        case 'tv': {
          const res = await fleetApi.updateSheetsConfig(payload);
          nextCfg = res.sheetsSync ?? res.state?.sheetsSync ?? null;
          break;
        }
      }
      applyConfigToModule(id, nextCfg, true);
      patchDraft(id, {
        notice: {
          type: 'ok',
          text: 'Konfigurasi Google Spreadsheet berhasil disimpan.',
        },
      });
    } catch (err) {
      patchDraft(id, {
        notice: {
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan konfigurasi Google Spreadsheet.',
        },
      });
    } finally {
      patchDraft(id, { saving: false });
    }
  };

  const handleTest = async (id: DatabaseModuleId) => {
    const draft = drafts[id];
    const override = {
      scriptUrl: draft.webAppUrl.trim() || undefined,
      ...(draft.secretInput.trim() ? { scriptSecret: draft.secretInput.trim() } : {}),
    };

    patchDraft(id, { testing: true, notice: null });
    try {
      let nextCfg: SheetsSyncConfig | FleetSheetsSyncConfig | null = null;
      let message = 'Koneksi berhasil diuji.';
      switch (id) {
        case 'dashboard': {
          const res = await testDashboardSheetsConnection(override);
          nextCfg = res.sheetsSync;
          message = res.spreadsheetName
            ? `Koneksi berhasil ke "${res.spreadsheetName}".`
            : 'Koneksi berhasil.';
          break;
        }
        case 'fo': {
          const res = await testFoSheetsConnection();
          nextCfg = res.sheetsSync ?? res.state?.settings?.sheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Koneksi berhasil ke "${res.spreadsheetName}".`
              : 'Koneksi berhasil.');
          break;
        }
        case 'fo-card': {
          const res = await testCardSheetsConnection();
          nextCfg = res.sheetsSync ?? res.state?.cardConfig?.sheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Koneksi berhasil ke "${res.spreadsheetName}".`
              : 'Koneksi berhasil.');
          break;
        }
        case 'wo': {
          const res = await testWoSheetsConnection();
          nextCfg = res.sheetsSync ?? res.state?.settings?.woSheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Koneksi berhasil ke "${res.spreadsheetName}".`
              : 'Koneksi berhasil.');
          break;
        }
        case 'hk': {
          const res = await testHkSheetsConnection(override);
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || 'Koneksi berhasil.';
          break;
        }
        case 'meal': {
          const res = await testMealSheetsConnection();
          nextCfg = res.state?.sheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Koneksi berhasil ke "${res.spreadsheetName}".`
              : 'Koneksi berhasil.');
          break;
        }
        case 'mod': {
          const res = await testModSheetsConnection(override);
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || 'Koneksi berhasil.';
          break;
        }
        case 'sales': {
          const res = await testSalesSheetsConnection();
          nextCfg = res.sheetsSync;
          message = res.spreadsheetName
            ? `Koneksi berhasil ke "${res.spreadsheetName}".`
            : 'Koneksi berhasil.';
          break;
        }
        case 'finance': {
          const res = await testFinanceSheetsConnection();
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || 'Koneksi berhasil.';
          break;
        }
        case 'finance-gstore': {
          const res = await testGStoreSheetsConnection(override);
          nextCfg = res.sheetsSync ?? null;
          message = res.spreadsheetName
            ? `Koneksi berhasil ke "${res.spreadsheetName}".`
            : 'Koneksi berhasil.';
          break;
        }
        case 'hr-permit': {
          const res = await testHrPermitSheetsConnection();
          message = res.spreadsheetName
            ? `Koneksi berhasil ke "${res.spreadsheetName}".`
            : 'Koneksi berhasil.';
          break;
        }
        case 'tv': {
          const res = await fleetApi.testSheetsConnection(override);
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || 'Koneksi berhasil.';
          break;
        }
      }
      if (nextCfg) applyConfigToModule(id, nextCfg, false);
      patchDraft(id, { notice: { type: 'ok', text: message } });
    } catch (err) {
      patchDraft(id, {
        notice: {
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Gagal menguji koneksi Google Spreadsheet.',
        },
      });
    } finally {
      patchDraft(id, { testing: false });
    }
  };

  const handleSync = async (id: DatabaseModuleId) => {
    patchDraft(id, { syncing: true, notice: null });
    try {
      let nextCfg: SheetsSyncConfig | FleetSheetsSyncConfig | null = null;
      let message = 'Sinkronisasi selesai.';
      switch (id) {
        case 'dashboard': {
          const res = await syncDashboardSheetsNow();
          nextCfg = res.sheetsSync;
          message = res.spreadsheetName
            ? `Sinkronisasi selesai ke "${res.spreadsheetName}".`
            : 'Sinkronisasi selesai.';
          break;
        }
        case 'fo': {
          const res = await syncFoSheetsNow();
          nextCfg = res.sheetsSync ?? res.state?.settings?.sheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Sinkronisasi selesai ke "${res.spreadsheetName}".`
              : 'Sinkronisasi selesai.');
          break;
        }
        case 'fo-card': {
          const res = await syncCardSheetsNow();
          nextCfg = res.sheetsSync ?? res.state?.cardConfig?.sheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Sinkronisasi selesai ke "${res.spreadsheetName}".`
              : 'Sinkronisasi selesai.');
          break;
        }
        case 'wo': {
          const res = await syncWoSheetsNow();
          nextCfg = res.sheetsSync ?? res.state?.settings?.woSheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Sinkronisasi selesai ke "${res.spreadsheetName}".`
              : 'Sinkronisasi selesai.');
          break;
        }
        case 'hk': {
          const res = await syncHkSheetsNow();
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || 'Sinkronisasi selesai.';
          break;
        }
        case 'meal': {
          const res = await syncMealSheetsNow();
          nextCfg = res.state?.sheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Sinkronisasi selesai ke "${res.spreadsheetName}".`
              : 'Sinkronisasi selesai.');
          break;
        }
        case 'mod': {
          const res = await syncModSheetsNow();
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || 'Sinkronisasi selesai.';
          break;
        }
        case 'sales': {
          const res = await syncSalesSheetsNow();
          nextCfg = res.sheetsSync;
          message = res.spreadsheetName
            ? `Sinkronisasi selesai ke "${res.spreadsheetName}".`
            : 'Sinkronisasi selesai.';
          break;
        }
        case 'finance': {
          const res = await syncFinanceSheetsNow();
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || 'Sinkronisasi selesai.';
          break;
        }
        case 'finance-gstore': {
          const res = await syncGStoreSheetsNow();
          nextCfg = res.sheetsSync ?? null;
          message = res.spreadsheetName
            ? `Sinkronisasi selesai ke "${res.spreadsheetName}".`
            : 'Sinkronisasi selesai.';
          break;
        }
        case 'hr-permit': {
          const res = await syncHrPermitSheetsNow();
          nextCfg = res.sheetsSync ?? null;
          message = res.spreadsheetName
            ? `Sinkronisasi selesai ke "${res.spreadsheetName}".`
            : 'Sinkronisasi selesai.';
          break;
        }
        case 'tv': {
          const res = await fleetApi.syncSheetsNow();
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || 'Sinkronisasi selesai.';
          break;
        }
      }
      if (nextCfg) applyConfigToModule(id, nextCfg, false);
      patchDraft(id, { notice: { type: 'ok', text: message } });
    } catch (err) {
      patchDraft(id, {
        notice: {
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Gagal menyinkronkan data ke Google Spreadsheet.',
        },
      });
    } finally {
      patchDraft(id, { syncing: false });
    }
  };

  const handlePull = async (id: DatabaseModuleId) => {
    patchDraft(id, { pulling: true, notice: null });
    try {
      let nextCfg: SheetsSyncConfig | FleetSheetsSyncConfig | null = null;
      let message = 'Data berhasil dipulihkan dari Google Spreadsheet.';
      switch (id) {
        case 'dashboard': {
          const res = await pullDashboardSheetsNow();
          nextCfg = res.sheetsSync;
          message = res.spreadsheetName
            ? `Data dipulihkan dari "${res.spreadsheetName}".`
            : message;
          break;
        }
        case 'fo': {
          const res = await pullFoSheets();
          nextCfg = res.sheetsSync ?? res.state?.settings?.sheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Data dipulihkan dari "${res.spreadsheetName}".`
              : message);
          break;
        }
        case 'fo-card': {
          const res = await pullCardSheets();
          nextCfg = res.sheetsSync ?? res.state?.cardConfig?.sheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Data dipulihkan dari "${res.spreadsheetName}".`
              : message);
          break;
        }
        case 'wo': {
          const res = await pullWoSheets();
          nextCfg = res.sheetsSync ?? res.state?.settings?.woSheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Data dipulihkan dari "${res.spreadsheetName}".`
              : message);
          break;
        }
        case 'hk': {
          const res = await pullHkFromSheets();
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || message;
          break;
        }
        case 'meal': {
          const res = await pullMealSheets();
          nextCfg = res.state?.sheetsSync ?? null;
          message =
            res.message ||
            (res.spreadsheetName
              ? `Data dipulihkan dari "${res.spreadsheetName}".`
              : message);
          break;
        }
        case 'mod': {
          const res = await pullModSheets();
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || message;
          break;
        }
        case 'sales': {
          const res = await pullSalesSheets();
          nextCfg = res.sheetsSync;
          message = res.spreadsheetName
            ? `Data dipulihkan dari "${res.spreadsheetName}".`
            : message;
          break;
        }
        case 'finance': {
          const res = await pullFinanceFromSheets();
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || message;
          break;
        }
        case 'finance-gstore': {
          const res = await pullGStoreFromSheets();
          nextCfg = res.sheetsSync ?? null;
          message = `Data dipulihkan (${res.importedItems} item, ${res.importedLogs} log).`;
          break;
        }
        case 'hr-permit': {
          const res = await pullHrPermitFromSheets();
          nextCfg = res.state?.sheetsSync ?? null;
          message = `Data dipulihkan (${res.importedPermits} permit).`;
          break;
        }
        case 'tv': {
          const res = await fleetApi.pullFromSheets();
          nextCfg = res.state?.sheetsSync ?? null;
          message = res.message || message;
          break;
        }
      }
      if (nextCfg) applyConfigToModule(id, nextCfg, false);
      patchDraft(id, { notice: { type: 'ok', text: message } });
    } catch (err) {
      patchDraft(id, {
        notice: {
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Gagal memulihkan data dari Google Spreadsheet.',
        },
      });
    } finally {
      patchDraft(id, { pulling: false });
    }
  };

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      {/* Header & Summary */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-white leading-tight">
                Database Google Spreadsheet
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Pusat pengaturan koneksi, skrip Apps Script, sinkronisasi, dan pemulihan seluruh 10 database Google Sheet hotel.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => void loadOverview(true)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-xs font-semibold text-slate-100 inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            <span>Segarkan</span>
          </button>
        </div>

        {/* Summary Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-emerald-200/90">Terhubung</div>
            <div className="font-display text-xl font-bold text-emerald-300 tabular-nums mt-0.5">
              {statusCounts.connected}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-amber-200/90">Belum Diuji</div>
            <div className="font-display text-xl font-bold text-amber-300 tabular-nums mt-0.5">
              {statusCounts.pending}
            </div>
          </div>
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-red-200/90">Error</div>
            <div className="font-display text-xl font-bold text-red-300 tabular-nums mt-0.5">
              {statusCounts.error}
            </div>
          </div>
          <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-slate-300">Belum Diatur</div>
            <div className="font-display text-xl font-bold text-slate-200 tabular-nums mt-0.5">
              {statusCounts.unconfigured}
            </div>
          </div>
        </div>

        {loadError && (
          <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}
      </section>

      {/* Module Cards */}
      {loading ? (
        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-8 flex items-center justify-center gap-2.5 text-sm text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-[#E7C675]" />
          <span>Memuat daftar konfigurasi database...</span>
        </div>
      ) : (
        <div className="space-y-2.5">
          {DATABASE_MODULES.map((mod, idx) => {
            const cfg = configs[mod.id] ?? null;
            const draft = drafts[mod.id];
            const status = getModuleStatus(cfg);
            const isOpen = expandedId === mod.id;

            const statusMeta =
              status === 'connected'
                ? {
                    label: 'Terhubung',
                    cls: 'text-emerald-300 border-emerald-400/35 bg-emerald-500/15',
                    Icon: CheckCircle2,
                  }
                : status === 'error'
                  ? {
                      label: 'Error',
                      cls: 'text-red-300 border-red-400/35 bg-red-500/15',
                      Icon: AlertCircle,
                    }
                  : status === 'pending'
                    ? {
                        label: 'Belum Diuji',
                        cls: 'text-amber-200 border-amber-400/35 bg-amber-500/15',
                        Icon: AlertTriangle,
                      }
                    : {
                        label: 'Belum Diatur',
                        cls: 'text-slate-300 border-[#254578] bg-[#132B52]',
                        Icon: FileSpreadsheet,
                      };

            const StatusIcon = statusMeta.Icon;

            return (
              <div
                key={mod.id}
                className={`rounded-2xl border transition-colors overflow-hidden ${
                  isOpen
                    ? 'bg-[#0E2242] border-[#D4A853]/60'
                    : 'bg-[#0E2242] border-[#1E3A63] hover:border-[#2C528B]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : mod.id)}
                  aria-expanded={isOpen}
                  className="w-full text-left px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span className="w-7 h-7 rounded-lg bg-[#132B52] border border-[#254578] text-[#E7C675] text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <h3 className="font-display text-sm sm:text-[15px] font-bold text-white leading-snug">
                          {mod.title}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold leading-none ${statusMeta.cls}`}
                        >
                          <StatusIcon className="w-3 h-3 shrink-0" />
                          <span>{statusMeta.label}</span>
                        </span>
                        <span className="text-[11px] font-medium text-slate-400">
                          {cfg?.enabled ? 'Auto-Sync Aktif' : 'Auto-Sync Nonaktif'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5 line-clamp-1">
                        {mod.subtitle}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                        <span className="truncate max-w-[260px]">
                          Sheet:{' '}
                          <strong className="text-slate-200 font-medium">
                            {cfg?.lastSyncedSpreadsheetName || '—'}
                          </strong>
                        </span>
                        <span>
                          Sinkron:{' '}
                          <strong className="text-slate-200 font-medium tabular-nums">
                            {formatWitaShort(cfg?.lastSyncAt)}
                          </strong>
                        </span>
                        <span className="font-mono text-[10px] text-[#E7C675]/80">
                          {mod.scriptFile}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 w-8 h-8 rounded-lg bg-[#132B52] border border-[#254578] flex items-center justify-center text-slate-300">
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-[#1E3A63] bg-[#0B1B36]/60 p-3.5 sm:p-5 space-y-3">
                    {draft.notice && (
                      <div
                        className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                          draft.notice.type === 'ok'
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                            : 'bg-red-500/15 border-red-400/35 text-red-200'
                        }`}
                      >
                        {draft.notice.type === 'ok' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <AlertCircle className="w-4 h-4 shrink-0" />
                        )}
                        <span>{draft.notice.text}</span>
                      </div>
                    )}

                    <SpreadsheetSyncPanel
                      mode={mod.id}
                      config={cfg}
                      enabled={draft.enabled}
                      webAppUrl={draft.webAppUrl}
                      secretInput={draft.secretInput}
                      clearSecret={draft.clearSecret}
                      onEnabledChange={(val) =>
                        patchDraft(mod.id, { enabled: val })
                      }
                      onWebAppUrlChange={(val) =>
                        patchDraft(mod.id, { webAppUrl: val })
                      }
                      onSecretInputChange={(val) =>
                        patchDraft(mod.id, { secretInput: val })
                      }
                      onClearSecretChange={(val) =>
                        patchDraft(mod.id, { clearSecret: val })
                      }
                      onSaveConfig={() => handleSave(mod.id)}
                      onTestConnection={() => handleTest(mod.id)}
                      onSyncNow={() => handleSync(mod.id)}
                      onPullFromSheets={() => handlePull(mod.id)}
                      savingConfig={draft.saving}
                      testingConnection={draft.testing}
                      syncingNow={draft.syncing}
                      pullingNow={draft.pulling}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Email Approval Otomatis (Google Apps Script) */}
      <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] overflow-hidden">
        <button
          type="button"
          onClick={() => setEmailExpanded((v) => !v)}
          aria-expanded={emailExpanded}
          className="w-full text-left px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span className="w-8 h-8 rounded-lg bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0 mt-0.5">
              <Mail className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h3 className="font-display text-sm sm:text-[15px] font-bold text-white leading-snug">
                  Email Approval Otomatis (Google Apps Script)
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold leading-none ${
                    emailEnabled && emailScriptUrl
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                      : 'bg-slate-500/15 border-slate-400/30 text-slate-300'
                  }`}
                >
                  {emailEnabled && emailScriptUrl ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Approval utama kini dikirim otomatis ke <strong>WhatsApp leader</strong> (lengkap link Approve &amp; Unapprove). Email ini aktif sebagai cadangan opsional.
              </p>
              <span className="inline-block mt-1 font-mono text-[10px] text-[#E7C675]/80">
                approval-email-apps-script.gs · Cadangan Email
              </span>
            </div>
          </div>
          <div className="shrink-0 w-8 h-8 rounded-lg bg-[#132B52] border border-[#254578] flex items-center justify-center text-slate-300">
            {emailExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </div>
        </button>

        {emailExpanded && (
          <div className="border-t border-[#1E3A63] bg-[#0B1B36]/60 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#254578] bg-[#071122]/80 px-3.5 py-2 text-[11px] text-slate-300">
              <span>Google Sheet project Email Approval sudah terhubung sebagai default aplikasi.</span>
              <a
                href="https://docs.google.com/spreadsheets/d/1_-uTfRNMceh7q6jvBxLj2uXiaUwvgtNRyju1Avsvk-8/edit?usp=sharing"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#E7C675] hover:underline font-semibold"
              >
                <span>Buka GSheet</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            {emailNotice && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                  emailNotice.type === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    : 'bg-red-500/15 border-red-400/35 text-red-200'
                }`}
              >
                {emailNotice.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{emailNotice.text}</span>
              </div>
            )}

            <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={emailEnabled}
                onChange={(e) => setEmailEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-[#D4A853]"
              />
              <span className="font-semibold">
                Aktifkan pengiriman Email Approval otomatis ke leader
              </span>
            </label>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <label className="space-y-1 text-xs text-slate-300 md:col-span-2">
                <span className="font-semibold text-slate-200">
                  URL Web App Google Apps Script (/exec)
                </span>
                <input
                  type="url"
                  value={emailScriptUrl}
                  onChange={(e) => setEmailScriptUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                />
              </label>

              <label className="space-y-1 text-xs text-slate-300">
                <span className="font-semibold text-slate-200">
                  Secret Token Opsional{' '}
                  {emailSecretConfigured ? '(Sudah tersimpan)' : ''}
                </span>
                <input
                  type="password"
                  value={emailSecretInput}
                  onChange={(e) => setEmailSecretInput(e.target.value)}
                  placeholder={
                    emailSecretConfigured
                      ? 'Biarkan kosong untuk tetap pakai secret lama'
                      : 'Samakan dengan APPROVAL_SECRET di Apps Script'
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                />
                {emailSecretConfigured && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 pt-0.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={emailClearSecret}
                      onChange={(e) => setEmailClearSecret(e.target.checked)}
                      className="accent-red-500"
                    />
                    Hapus secret tersimpan
                  </label>
                )}
              </label>

              <label className="space-y-1 text-xs text-slate-300">
                <span className="font-semibold text-slate-200">
                  URL Aplikasi (untuk tombol Approve di email)
                </span>
                <input
                  type="url"
                  value={emailAppBaseUrl}
                  onChange={(e) => setEmailAppBaseUrl(e.target.value)}
                  placeholder="https://astonim.my.id"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                />
              </label>

              <label className="space-y-1 text-xs text-slate-300 md:col-span-2">
                <span className="font-semibold text-slate-200">
                  Email Leader Tambahan (Opsional, pisahkan koma)
                </span>
                <input
                  type="text"
                  value={emailExtraLeaders}
                  onChange={(e) => setEmailExtraLeaders(e.target.value)}
                  placeholder="gm@hotel.com, fom@hotel.com"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                />
                <span className="block text-[11px] text-slate-400">
                  Otomatis juga dikirim ke Email Kontak setiap user Owner / IT Admin / HK Leader / HK Room Leader yang aktif.
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={emailSaving}
                onClick={() => void handleSaveEmailApproval()}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-xs font-bold"
              >
                {emailSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Simpan Konfigurasi</span>
              </button>
            </div>

            <div className="pt-3 border-t border-[#1E3A63] flex flex-col sm:flex-row sm:items-center gap-2.5">
              <input
                type="email"
                value={emailTestTo}
                onChange={(e) => setEmailTestTo(e.target.value)}
                placeholder="email.tujuan@gmail.com"
                className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
              />
              <button
                type="button"
                disabled={emailTesting}
                onClick={() => void handleTestEmailApproval()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap"
              >
                {emailTesting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Kirim Email Tes</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
