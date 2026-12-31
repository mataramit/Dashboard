import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Code2,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  Wifi,
} from 'lucide-react';
import type { SheetsSyncConfig } from '../services/foClient';
import {
  generateDashboardAppsScriptCode,
  generateFinanceAppsScriptCode,
  generateFoAppsScriptCode,
  generateHkAppsScriptCode,
  generateFoCardAppsScriptCode,
  generateMealAppsScriptCode,
  generateModAppsScriptCode,
  generateSalesAppsScriptCode,
  generateTvAppsScriptCode,
  generateWoAppsScriptCode,
} from '../utils/googleAppsScripts';

interface SpreadsheetSyncPanelProps {
  mode: 'fo' | 'fo-card' | 'wo' | 'meal' | 'mod' | 'dashboard' | 'sales' | 'hk' | 'tv' | 'finance' | 'finance-gstore' | 'hr-permit';
  sectionNumber?: string;
  config?: SheetsSyncConfig | null;
  enabled: boolean;
  webAppUrl: string;
  secretInput: string;
  clearSecret: boolean;
  onEnabledChange: (value: boolean) => void;
  onWebAppUrlChange: (value: string) => void;
  onSecretInputChange: (value: string) => void;
  onClearSecretChange: (value: boolean) => void;
  onSaveConfig: () => Promise<void>;
  onTestConnection: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onPullFromSheets: () => Promise<void>;
  savingConfig?: boolean;
  testingConnection?: boolean;
  syncingNow?: boolean;
  pullingNow?: boolean;
}

function generateRandomSecret(length = 28): string {
  const chars =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function formatWita(iso?: string): string {
  if (!iso) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const SpreadsheetSyncPanel: React.FC<SpreadsheetSyncPanelProps> = ({
  mode,
  sectionNumber,
  config,
  enabled,
  webAppUrl,
  secretInput,
  clearSecret,
  onEnabledChange,
  onWebAppUrlChange,
  onSecretInputChange,
  onClearSecretChange,
  onSaveConfig,
  onTestConnection,
  onSyncNow,
  onPullFromSheets,
  savingConfig = false,
  testingConnection = false,
  syncingNow = false,
  pullingNow = false,
}) => {
  const [showScript, setShowScript] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [confirmPull, setConfirmPull] = useState(false);

  const scriptCode = useMemo(
    () =>
      mode === 'fo'
        ? generateFoAppsScriptCode()
        : mode === 'fo-card'
        ? generateFoCardAppsScriptCode()
        : mode === 'wo'
        ? generateWoAppsScriptCode()
        : mode === 'meal'
        ? generateMealAppsScriptCode()
        : mode === 'mod'
        ? generateModAppsScriptCode()
        : mode === 'hk'
        ? generateHkAppsScriptCode()
        : mode === 'tv'
        ? generateTvAppsScriptCode()
        : mode === 'finance'
        ? generateFinanceAppsScriptCode()
        : mode === 'finance-gstore'
        ? `// Salin isi file gstore-apps-script.gs dari repository ke Google Apps Script\n// Spreadsheet Finance · GStore (General Store):\n// https://docs.google.com/spreadsheets/d/12rj1X6b3jrE5xfhZ5KmuZ4yzSqpr48bC5FKDFp8bBNM/edit?usp=sharing\n// Deploy sebagai Web App (Execute as: Me, Who has access: Anyone), lalu tempel URL /exec di atas.`
        : mode === 'hr-permit'
        ? `// Salin isi file hr-permit-apps-script.gs dari repository ke Google Apps Script\n// Spreadsheet HR Permit (EOP):\n// https://docs.google.com/spreadsheets/d/1aRfEHSxqVNqEhIS_RJJJet-vK3fcyx1bx1xQIokmJL4/edit?usp=sharing\n// Deploy sebagai Web App (Execute as: Me, Who has access: Anyone), lalu tempel URL /exec di atas.`
        : mode === 'sales'
        ? generateSalesAppsScriptCode()
        : generateDashboardAppsScriptCode(),
    [mode]
  );

  const isFo = mode === 'fo';
  const isFoCard = mode === 'fo-card';
  const isWo = mode === 'wo';
  const isMod = mode === 'mod';
  const isDashboard = mode === 'dashboard';
  const isSales = mode === 'sales';
  const isHk = mode === 'hk';
  const isTv = mode === 'tv';
  const isFinance = mode === 'finance';
  const isFinanceGStore = mode === 'finance-gstore';
  const isHrPermit = mode === 'hr-permit';
  const titlePrefix = sectionNumber ? `${sectionNumber}. ` : '';
  const heading = isFo
    ? `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (Menu FO)`
    : isFoCard
    ? `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (FO · Key Card Inventory)`
    : isWo
    ? `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (Menu Work Order / WO)`
    : isMod
    ? `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (Menu MOD Report)`
    : isDashboard
    ? `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (Dashboard & Pengguna)`
    : isSales
    ? `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (Menu Sales Call)`
    : isHk
    ? `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (Menu HK Public Area & Room)`
    : isTv
    ? `${titlePrefix}Backup & Sinkronisasi Google Spreadsheet (Menu TV / DisplayGrid)`
    : isFinance
    ? `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (F&B · FB Store)`
    : isFinanceGStore
    ? `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (Finance · GStore)`
    : isHrPermit
    ? `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (HR · Permit EOP)`
    : `${titlePrefix}Penyimpanan Google Spreadsheet Terpisah (Menu Meal & Kantin)`;

  const subtitle = isFo
    ? 'Gunakan 1 file Google Spreadsheet khusus FO (sheet FuelLogs, CarLogs, CarChecklists, OfferHandles, WorkOrders, FoHistory, dan FoSettings).'
    : isFoCard
    ? 'Gunakan 1 file Google Spreadsheet khusus FO Key Card Inventory (sheet FO_Card_Logs, FO_Card_Daily_7D, dan FO_Card_Meta) untuk mencatat inventaris kartu kamar per shift dan rekap kehilangan 7 hari.'
    : isWo
    ? 'Gunakan 1 file Google Spreadsheet khusus Work Order (sheet WorkOrders, WoHistory, dan WoMeta) terpisah dari data FO lainnya.'
    : isMod
    ? 'Gunakan 1 file Google Spreadsheet terpisah khusus MOD Report (sheet ModSubmissions, ModTargets, ModHistory, dan ModMeta) agar laporan harian Manager on Duty tersimpan rapi.'
    : isDashboard
    ? 'Gunakan 1 file Google Spreadsheet khusus Dashboard (sheet Users, AccessRequests, SalesCalls, SignageScreens, SignageEvents, dan DashboardMeta).'
    : isSales
    ? 'Gunakan 1 file Google Spreadsheet khusus Sales Call (sheet SalesCalls dan SalesMeta). Foto kunjungan otomatis disimpan ke folder Google Drive "Aston Inn Mataram - Sales Call Photos".'
    : isHk
    ? 'Hubungkan ke Google Spreadsheet Database HK (sheet HkPaSubmissions, HkPaApprovals, HkPaAreas, HkHistory, dan HkMeta). Foto bukti kebersihan PA otomatis diarsipkan ke folder Google Drive "Aston Inn Mataram - HK PA Photos".'
    : isTv
    ? 'Backup & pulihkan data perangkat TV, grup, jadwal, alert, log, dan integrasi ke Google Spreadsheet khusus TV (sheet TvDevices, TvGroups, TvSchedules, TvAlerts, TvLogs, TvIntegrations, dan TvMeta).'
    : isFinance
    ? 'Gunakan 1 file Google Spreadsheet khusus Finance FB Store (sheet FbArticles, FbMovements, dan FbMeta) untuk artikel F&B, barang masuk, barang keluar, dan audit adjustment.'
    : isFinanceGStore
    ? 'Gunakan Google Spreadsheet khusus Finance · GStore (sheet GStoreItems, GStoreLogs, dan GStoreMeta) lengkap dengan nama penginput & waktu submit WITA.'
    : isHrPermit
    ? 'Gunakan Google Spreadsheet khusus HR Permit (sheet HrPermits, HrPermitHistory, dan HrPermitMeta).'
    : 'Gunakan 1 file Google Spreadsheet terpisah khusus Meal & Kantin (sheet MealAttendances, MealSections, FeedbackCampaigns, FeedbackSubmissions, dan MealHistory).';

  const scriptFilename = isFo
    ? 'fo-apps-script.gs'
    : isFoCard
    ? 'fo-card-apps-script.gs'
    : isWo
    ? 'wo-apps-script.gs'
    : isMod
    ? 'mod-apps-script.gs'
    : isDashboard
    ? 'dashboard-apps-script.gs'
    : isSales
    ? 'sales-apps-script.gs'
    : isHk
    ? 'hk-apps-script.gs'
    : isTv
    ? 'tv-apps-script.gs'
    : isFinance
    ? 'finance-apps-script.gs'
    : isFinanceGStore
    ? 'gstore-apps-script.gs'
    : isHrPermit
    ? 'hr-permit-apps-script.gs'
    : 'meal-apps-script.gs';

  const scriptLabel = isFo
    ? 'Menu FO'
    : isFoCard
    ? 'FO Key Card Inventory'
    : isWo
    ? 'Menu Work Order (WO)'
    : isMod
    ? 'MOD Report'
    : isDashboard
    ? 'Dashboard & Pengguna'
    : isSales
    ? 'Menu Sales Call'
    : isHk
    ? 'HK Public Area & Room'
    : isTv
    ? 'TV Fleet / DisplayGrid'
    : isFinance
    ? 'F&B · FB Store'
    : isFinanceGStore
    ? 'Finance · GStore'
    : isHrPermit
    ? 'HR · Permit (EOP)'
    : 'Meal & Kantin';

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptCode);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      // Fallback textarea copy
      const el = document.createElement('textarea');
      el.value = scriptCode;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2500);
    }
  };

  const handleDownloadScript = () => {
    const blob = new Blob([scriptCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = scriptFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleGenerateSecret = () => {
    const next = generateRandomSecret(28);
    onSecretInputChange(next);
    onClearSecretChange(false);
  };

  const busyAny =
    savingConfig || testingConnection || syncingNow || pullingNow;

  const hasSavedUrl = Boolean(config?.scriptUrl);

  return (
    <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E3A63] pb-3">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-[#E7C675] shrink-0" />
            <h2 className="font-display text-base font-bold text-white">
              {heading}
            </h2>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">{subtitle}</p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer shrink-0 pt-1">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => onEnabledChange(e.target.checked)}
            className="w-4 h-4 accent-[#D4A853] rounded"
          />
          <span>Aktifkan Auto-Sync ke Spreadsheet</span>
        </label>
      </div>

      {/* Status Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-[#254578] bg-[#0B1B36] p-3 text-xs">
        <div className="space-y-0.5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">
            Status Koneksi
          </p>
          <p className="font-semibold flex items-center gap-1.5">
            {config?.lastSyncStatus === 'ok' ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-emerald-300">Terhubung</span>
              </>
            ) : config?.lastSyncStatus === 'error' ? (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span className="text-red-300">Terjadi Kendala</span>
              </>
            ) : hasSavedUrl ? (
              <span className="text-amber-300">Belum Diuji</span>
            ) : (
              <span className="text-slate-400">Belum Dikonfigurasi</span>
            )}
          </p>
        </div>

        <div className="space-y-0.5 min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">
            Spreadsheet Tujuan
          </p>
          <p className="font-semibold text-white truncate">
            {config?.lastSyncedSpreadsheetName ||
              (hasSavedUrl ? 'Terhubung (nama akan tampil setelah Tes)' : '-')}
          </p>
        </div>

        <div className="space-y-0.5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">
            Sinkronisasi Terakhir
          </p>
          <p className="font-semibold text-slate-200 tabular-nums">
            {config?.lastSyncAt ? `${formatWita(config.lastSyncAt)} WITA` : 'Belum pernah'}
          </p>
        </div>
      </div>

      {config?.lastSyncStatus === 'error' && config?.lastSyncMessage && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-semibold">Pesan error terakhir dari Google Apps Script:</p>
            <p className="text-red-100 break-words mt-0.5">{config.lastSyncMessage}</p>
          </div>
        </div>
      )}

      {/* Inputs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label
            htmlFor={`sheets-url-${mode}`}
            className="block text-xs font-semibold text-slate-300"
          >
            URL Web App Google Apps Script (<code className="text-[#E7C675]">/exec</code>)
          </label>
          <input
            id={`sheets-url-${mode}`}
            type="url"
            value={webAppUrl}
            onChange={(e) => onWebAppUrlChange(e.target.value)}
            placeholder="https://script.google.com/macros/s/AKfycb.../exec"
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
          />
          <p className="text-[11px] text-slate-400">
            Hanya URL resmi Google Apps Script (<code className="text-slate-300">https://script.google.com/macros/...</code>) yang diizinkan.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`sheets-secret-${mode}`}
              className="block text-xs font-semibold text-slate-300"
            >
              Secret Key Sinkronisasi{' '}
              {config?.secretConfigured && !clearSecret
                ? `(Tersimpan: ${config.maskedSecret})`
                : ''}
            </label>
            <button
              type="button"
              onClick={handleGenerateSecret}
              className="text-[11px] font-semibold text-[#E7C675] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <KeyRound className="w-3 h-3" />
              <span>Buat Secret Acak</span>
            </button>
          </div>
          <input
            id={`sheets-secret-${mode}`}
            type="password"
            value={secretInput}
            onChange={(e) => {
              onSecretInputChange(e.target.value);
              if (e.target.value) onClearSecretChange(false);
            }}
            placeholder={
              config?.secretConfigured
                ? 'Biarkan kosong jika tidak ingin mengganti Secret'
                : 'Masukkan / buat Secret Key lalu isi juga di Code.gs (opsional)'
            }
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
          />
          {config?.secretConfigured && (
            <label className="inline-flex items-center gap-2 text-[11px] text-red-200 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={clearSecret}
                onChange={(e) => onClearSecretChange(e.target.checked)}
                className="w-3.5 h-3.5 accent-red-500 rounded"
              />
              <span>Hapus Secret Key tersimpan saat menyimpan</span>
            </label>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          disabled={busyAny}
          onClick={() => void onSaveConfig()}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          {savingConfig ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          <span>Simpan Konfigurasi Spreadsheet</span>
        </button>

        <button
          type="button"
          disabled={busyAny || !hasSavedUrl}
          onClick={() => void onTestConnection()}
          className="min-h-[40px] px-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          {testingConnection ? (
            <Loader2 className="w-4 h-4 animate-spin text-[#E7C675]" />
          ) : (
            <Wifi className="w-4 h-4 text-[#E7C675]" />
          )}
          <span>Tes Koneksi</span>
        </button>

        <button
          type="button"
          disabled={busyAny || !hasSavedUrl}
          onClick={() => void onSyncNow()}
          className="min-h-[40px] px-4 py-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 text-emerald-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          {syncingNow ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <CloudUpload className="w-4 h-4" />
          )}
          <span>Sinkronkan Sekarang</span>
        </button>

        {!confirmPull ? (
          <button
            type="button"
            disabled={busyAny || !hasSavedUrl}
            onClick={() => setConfirmPull(true)}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-50 text-amber-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Pulihkan dari Spreadsheet</span>
          </button>
        ) : (
          <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs">
            <span className="text-amber-100 font-medium">
              Tarik semua data dari Spreadsheet ke aplikasi?
            </span>
            <button
              type="button"
              disabled={pullingNow}
              onClick={async () => {
                setConfirmPull(false);
                await onPullFromSheets();
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-400 text-[#081428] font-bold cursor-pointer"
            >
              {pullingNow ? 'Memulihkan...' : 'Ya, Pulihkan'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmPull(false)}
              className="px-2.5 py-1 rounded-lg border border-[#254578] text-slate-200 cursor-pointer"
            >
              Batal
            </button>
          </div>
        )}
      </div>

      {/* Collapsible Google Apps Script Generator */}
      <div className="rounded-xl border border-[#254578] bg-[#071122] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowScript((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#0B1B36] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Code2 className="w-4 h-4 text-[#E7C675] shrink-0" />
              <span className="text-xs sm:text-sm font-bold text-white truncate">
                Google Apps Script Khusus {scriptLabel} ({scriptFilename})
              </span>
            </div>
            {showScript ? (
              <ChevronUp className="w-4 h-4 text-slate-300 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-300 shrink-0" />
            )}
          </button>

          {showScript && (
            <div className="border-t border-[#1E3A63] p-4 space-y-4">
              <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>
                  Buka{' '}
                  <strong className="text-white">Google Spreadsheet khusus</strong> untuk{' '}
                  <strong className="text-[#E7C675]">
                    {scriptLabel}
                  </strong>{' '}
                  di Google Drive Anda.
                </li>
              <li>
                Di Spreadsheet tersebut, buka menu <strong className="text-white">Extensions -&gt; Apps Script</strong>.
              </li>
              <li>
                Hapus isi bawaan di <code className="text-[#E7C675]">Code.gs</code>, lalu salin dan tempel kode di bawah ini. Jika Anda memakai <strong className="text-white">Secret Key</strong> di atas, isi nilai yang sama pada konstanta <code className="text-[#E7C675]">SCRIPT_SECRET</code> di baris paling atas script.
              </li>
              <li>
                Klik <strong className="text-white">Deploy -&gt; Manage deployments -&gt; ikon Edit -&gt; Version: New version -&gt; Deploy</strong>{' '}
                (atau <strong className="text-white">New deployment -&gt; Web app</strong> dengan{' '}
                <em>Execute as: Me</em> dan <em>Who has access: Anyone</em>). Jika diminta izin akses Google Spreadsheet &amp; Google Drive, klik <strong className="text-white">Allow</strong>.
              </li>
              <li>
                Salin URL <code className="text-[#E7C675]">/exec</code> yang muncul, tempel pada kolom URL Web App di atas, klik{' '}
                <strong className="text-white">Simpan Konfigurasi Spreadsheet</strong>, lalu uji dengan tombol{' '}
                <strong className="text-white">Tes Koneksi</strong>.
              </li>
            </ol>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyScript()}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedScript ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Script Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Google Script</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadScript}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#E7C675]" />
                <span>Unduh {scriptFilename}</span>
              </button>
            </div>

            <pre className="max-h-72 overflow-auto rounded-xl border border-[#1E3A63] bg-[#040A15] p-3 text-[11px] leading-relaxed font-mono text-slate-200 select-all">
              <code>{scriptCode}</code>
            </pre>
          </div>
        )}
      </div>
    </section>
  );
};
