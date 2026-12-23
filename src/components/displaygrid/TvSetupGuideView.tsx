import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
  Tv,
} from 'lucide-react';
import { fleetApi } from '../../api/fleetApi';
import type {
  FleetSheetsSyncConfig,
  FleetSnapshot,
  TVDevice,
} from '../../types/fleet';
import { SpreadsheetSyncPanel } from '../SpreadsheetSyncPanel';

interface TvSetupGuideViewProps {
  devices: TVDevice[];
  sheetsSync?: FleetSheetsSyncConfig | null;
  onSnapshotUpdate?: (next: FleetSnapshot) => void;
  onOpenAddTv: () => void;
  onClearDemo: () => Promise<void>;
  onSeedDemo: () => Promise<void>;
  onTestAdb: (ip: string) => Promise<{ adbAvailable?: boolean; output?: string; error?: string }>;
}

const DEFAULT_CLOUDFLARE_SERVER = 'https://aston-inn-mataram-dashboard.mataramit.workers.dev';

export function TvSetupGuideView({
  devices,
  sheetsSync,
  onSnapshotUpdate,
  onOpenAddTv,
  onClearDemo,
  onSeedDemo,
  onTestAdb,
}: TvSetupGuideViewProps) {
  const [adbIp, setAdbIp] = useState('192.168.50.101');
  const [adbResult, setAdbResult] = useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [copiedServer, setCopiedServer] = useState(false);
  const [busy, setBusy] = useState(false);

  const [sheetsEnabled, setSheetsEnabled] = useState(Boolean(sheetsSync?.enabled));
  const [sheetsUrl, setSheetsUrl] = useState(sheetsSync?.scriptUrl ?? '');
  const [sheetsSecretInput, setSheetsSecretInput] = useState('');
  const [sheetsClearSecret, setSheetsClearSecret] = useState(false);
  const [savingSheets, setSavingSheets] = useState(false);
  const [testingSheets, setTestingSheets] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [pullingSheets, setPullingSheets] = useState(false);
  const [sheetsNotice, setSheetsNotice] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setSheetsEnabled(Boolean(sheetsSync?.enabled));
    setSheetsUrl(sheetsSync?.scriptUrl ?? '');
  }, [sheetsSync?.enabled, sheetsSync?.scriptUrl]);

  const handleSaveSheetsConfig = async () => {
    setSavingSheets(true);
    setSheetsNotice(null);
    try {
      const res = await fleetApi.updateSheetsConfig({
        enabled: sheetsEnabled,
        scriptUrl: sheetsUrl.trim(),
        scriptSecret: sheetsSecretInput.trim() || undefined,
        clearSecret: sheetsClearSecret,
      });
      setSheetsSecretInput('');
      setSheetsClearSecret(false);
      onSnapshotUpdate?.(res.state);
      setSheetsNotice({
        type: 'ok',
        text: 'Konfigurasi Google Spreadsheet TV berhasil disimpan.',
      });
    } catch (err) {
      setSheetsNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan konfigurasi Spreadsheet TV.',
      });
    } finally {
      setSavingSheets(false);
    }
  };

  const handleTestSheets = async () => {
    setTestingSheets(true);
    setSheetsNotice(null);
    try {
      const res = await fleetApi.testSheetsConnection({
        scriptUrl: sheetsUrl.trim() || undefined,
        scriptSecret: sheetsSecretInput.trim() || undefined,
      });
      onSnapshotUpdate?.(res.state);
      setSheetsNotice({ type: 'ok', text: res.message });
    } catch (err) {
      setSheetsNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menguji koneksi Spreadsheet TV.',
      });
    } finally {
      setTestingSheets(false);
    }
  };

  const handleSyncSheetsNow = async () => {
    setSyncingSheets(true);
    setSheetsNotice(null);
    try {
      const res = await fleetApi.syncSheetsNow();
      onSnapshotUpdate?.(res.state);
      setSheetsNotice({ type: 'ok', text: res.message });
    } catch (err) {
      setSheetsNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan data TV ke Spreadsheet.',
      });
    } finally {
      setSyncingSheets(false);
    }
  };

  const handlePullSheets = async () => {
    setPullingSheets(true);
    setSheetsNotice(null);
    try {
      const res = await fleetApi.pullFromSheets();
      onSnapshotUpdate?.(res.state);
      setSheetsNotice({ type: 'ok', text: res.message });
    } catch (err) {
      setSheetsNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memulihkan data TV dari Spreadsheet.',
      });
    } finally {
      setPullingSheets(false);
    }
  };

  const cloudflareServerUrl =
    typeof window !== 'undefined' &&
    !['localhost', '127.0.0.1'].includes(window.location.hostname) &&
    !window.location.hostname.includes('ais-') &&
    !window.location.hostname.endsWith('.run.app')
      ? window.location.origin
      : DEFAULT_CLOUDFLARE_SERVER;

  const realCount = devices.filter((d) => d.connectionMode === 'real').length;
  const demoCount = devices.filter((d) => d.connectionMode === 'simulated').length;

  const handleAdbTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAdbResult(null);
    try {
      const res = await onTestAdb(adbIp);
      setAdbResult(res.output || res.error || 'Done');
    } catch (err) {
      setAdbResult(err instanceof Error ? err.message : 'ADB test failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async (url: string, fallbackName: string) => {
    setDownloadNotice(null);
    try {
      const res = await fetch(url);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'File belum tersedia di server.' }));
        setDownloadNotice(err.error || 'File belum tersedia di server.');
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const nameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const filename = nameMatch ? nameMatch[1] : fallbackName;

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setDownloadNotice('Gagal mengunduh berkas dari server.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-white">
            Koneksi TV, APK Agent &amp; Mode Armada
          </h2>
        </div>
        <button
          type="button"
          onClick={onOpenAddTv}
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah &amp; Connect TV Baru
        </button>
      </div>

      {downloadNotice && (
        <div className="px-4 py-3 bg-amber-500/15 border border-amber-400/35 rounded-xl text-xs text-amber-200">
          {downloadNotice}
        </div>
      )}

      {/* Mode Status Banner: Real vs Demo */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="text-sm font-semibold text-white">
          Status Armada:{' '}
          <span className="font-mono text-emerald-300">{realCount} TV Real</span> ·{' '}
          <span className="font-mono text-slate-300">{demoCount} TV Simulasi Demo</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {demoCount > 0 ? (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await onClearDemo();
                setBusy(false);
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-red-200 bg-red-500/15 border border-red-400/35 rounded-xl hover:bg-red-500/25 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus Data Simulasi Demo
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await onSeedDemo();
                setBusy(false);
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-slate-100 bg-[#132B52] border border-[#254578] rounded-xl hover:bg-[#193768] whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Muat 130 Unit Demo
            </button>
          )}
        </div>
      </section>

      {/* Two Real Connection Paths */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Tv className="w-4 h-4 text-emerald-400" />
            <span>APK Agent Android TV (Cloudflare · Lintas VLAN &amp; Internet)</span>
          </div>

          <div className="bg-[#071122] border border-[#1E3A63] rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">URL Server Cloudflare (sudah tertanam di APK):</div>
              <code className="block text-xs font-mono text-[#E7C675] truncate">
                {cloudflareServerUrl}
              </code>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(cloudflareServerUrl);
                setCopiedServer(true);
                setTimeout(() => setCopiedServer(false), 1500);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#E7C675] bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768] shrink-0"
            >
              {copiedServer ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedServer ? 'Tersalin' : 'Salin'}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href="/download/aston-tv-agent.apk"
              download="aston-tv-agent.apk"
              onClick={async (e) => {
                e.preventDefault();
                setDownloadNotice(null);
                try {
                  let res = await fetch('/download/aston-tv-agent.apk', { method: 'HEAD' });
                  let targetUrl = '/download/aston-tv-agent.apk';
                  const ct1 = (res.headers.get('content-type') || '').toLowerCase();
                  if (!res.ok || ct1.includes('text/html')) {
                    res = await fetch('/Download/aston-tv-agent.apk', { method: 'HEAD' });
                    targetUrl = '/Download/aston-tv-agent.apk';
                  }
                  const ct2 = (res.headers.get('content-type') || '').toLowerCase();
                  if (!res.ok || ct2.includes('text/html')) {
                    setDownloadNotice(
                      'File aston-tv-agent.apk belum ditemukan di folder public/download/. Pastikan file sudah di-upload lalu deploy ulang.'
                    );
                    return;
                  }
                  const anchor = document.createElement('a');
                  anchor.href = targetUrl;
                  anchor.download = 'aston-tv-agent.apk';
                  document.body.appendChild(anchor);
                  anchor.click();
                  anchor.remove();
                } catch {
                  setDownloadNotice('Gagal mengunduh aston-tv-agent.apk dari server.');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-lg hover:bg-[#E2BA6A] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Aston TV Agent (.apk)
            </a>
            <button
              type="button"
              onClick={() =>
                handleDownload(
                  `/api/agent/download/android-project-zip?server=${encodeURIComponent(cloudflareServerUrl)}`,
                  'AstonTvAgent-AndroidProject.zip'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Project APK Android TV (.zip)
            </button>
            <button
              type="button"
              onClick={() =>
                handleDownload('/api/agent/download/android-agent', 'AgentForegroundService.kt')
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768]"
            >
              <Download className="w-3.5 h-3.5" />
              AgentForegroundService.kt
            </button>
            <button
              type="button"
              onClick={() =>
                handleDownload('/api/agent/download/provision-bat', 'provision-tv-adb.bat')
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768]"
            >
              <Download className="w-3.5 h-3.5" />
              provision-tv-adb.bat
            </button>
            <a
              href="/tv"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E7C675] bg-[#D4A853]/15 border border-[#D4A853]/35 rounded-lg hover:bg-[#D4A853]/25"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Buka Kios Web (/tv)
            </a>
          </div>
        </section>

        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <ShieldAlert className="w-4 h-4 text-[#E7C675]" />
            <span>ADB Relay &amp; Skrip Provisioning (1 VLAN)</span>
          </div>
          <div className="bg-[#071122] border border-[#1E3A63] text-[#E7C675] rounded-xl p-3 font-mono text-[11px] overflow-x-auto">
            node hotel-adb-relay.mjs --server {cloudflareServerUrl}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                handleDownload('/api/agent/download/lan-relay', 'hotel-adb-relay.mjs')
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-lg hover:bg-[#E2BA6A]"
            >
              <Download className="w-3.5 h-3.5" />
              hotel-adb-relay.mjs
            </button>
            <button
              type="button"
              onClick={() =>
                handleDownload('/api/agent/download/provision-script', 'provision-hotel-tv.sh')
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768]"
            >
              <Download className="w-3.5 h-3.5" />
              provision-hotel-tv.sh
            </button>
            <button
              type="button"
              onClick={() =>
                handleDownload('/api/agent/download/start-relay-bat', 'start-adb-relay.bat')
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768]"
            >
              <Download className="w-3.5 h-3.5" />
              start-adb-relay.bat
            </button>
          </div>
        </section>
      </div>

      {/* Local ADB Tester */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Terminal className="w-4 h-4 text-[#E7C675]" />
          <span>Uji Koneksi ADB Langsung (Khusus Jaringan Lokal / Non-Cloudflare)</span>
        </div>
        <form onSubmit={handleAdbTest} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            value={adbIp}
            onChange={(e) => setAdbIp(e.target.value)}
            placeholder="192.168.50.101"
            className="flex-1 min-w-0 px-3 py-2 text-sm font-mono text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-xl"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] whitespace-nowrap shrink-0"
          >
            Test ADB Connect
          </button>
        </form>
        {adbResult && (
          <div className="p-3 bg-[#071122] border border-[#1E3A63] rounded-xl text-xs font-mono text-slate-200">
            {adbResult}
          </div>
        )}
        <div className="flex items-center gap-2 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Lihat menu Manual → TV untuk panduan lengkap langkah pemasangan.</span>
        </div>
      </section>

      {sheetsNotice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium ${
            sheetsNotice.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
              : 'bg-red-500/15 border-red-400/35 text-red-200'
          }`}
        >
          {sheetsNotice.text}
        </div>
      )}

      <SpreadsheetSyncPanel
        mode="tv"
        config={sheetsSync ?? null}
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
        onSyncNow={handleSyncSheetsNow}
        onPullFromSheets={handlePullSheets}
        savingConfig={savingSheets}
        testingConnection={testingSheets}
        syncingNow={syncingSheets}
        pullingNow={pullingSheets}
      />
    </div>
  );
}
