import React, { useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Monitor,
  PhoneOff,
  Radio,
  RefreshCw,
  ScreenShare,
  Trash2,
  X,
} from 'lucide-react';
import { useRemoteDeskContext } from '../context/RemoteDeskContext';
import { formatDeskId } from '../utils/format';

export const DashboardRemoteHostCard: React.FC = () => {
  const desk = useRemoteDeskContext();
  const [showHostPasscode, setShowHostPasscode] = useState(true);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedPass, setCopiedPass] = useState(false);

  const [adminFixInput, setAdminFixInput] = useState('');
  const [showAdminFix, setShowAdminFix] = useState(false);

  const handleCopyId = async () => {
    if (!desk.deskId) return;
    try {
      await navigator.clipboard.writeText(desk.deskId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyPasscode = async () => {
    try {
      await navigator.clipboard.writeText(desk.passcode);
      setCopiedPass(true);
      setTimeout(() => setCopiedPass(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleAdminFixSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await desk.saveAdminFixPassword(adminFixInput);
    if (ok) {
      setAdminFixInput('');
      setShowAdminFix(false);
    }
  };

  const isConnectedAsHost = desk.role === 'host' && desk.phase === 'connected';
  const statusLabel =
    desk.phase === 'disconnected'
      ? 'Offline'
      : isConnectedAsHost
        ? 'Sedang Diremote'
        : desk.isHosting
          ? 'Berbagi Layar Aktif'
          : 'Siap Berbagi';

  const statusTone =
    desk.phase === 'disconnected'
      ? 'bg-[#132B52] border-[#254578] text-slate-400'
      : isConnectedAsHost || desk.isHosting
        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
        : 'bg-[#132B52] border-[#254578] text-[#E7C675]';

  return (
    <section
      aria-label="Berbagi Layar"
      className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4 text-slate-100"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
            <ScreenShare className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
              Berbagi Layar
            </h2>
            <p className="text-xs text-slate-300 truncate">
              Bagikan seluruh layar (Entire Screen) perangkat ini untuk diremote.
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold shrink-0 ${statusTone}`}
        >
          <Radio className="w-3.5 h-3.5" aria-hidden="true" />
          {statusLabel}
        </span>
      </div>

      {/* Notices */}
      {(desk.errorNotice || desk.statusNotice) && (
        <div className="space-y-2">
          {desk.errorNotice && (
            <div className="bg-red-950/60 border border-red-500/40 text-red-200 rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>{desk.errorNotice}</span>
              <div className="flex items-center gap-2 shrink-0">
                {desk.screenCaptureNeedsTopTab && (
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] whitespace-nowrap"
                  >
                    Buka di Tab Penuh
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => desk.setErrorNotice(null)}
                  className="text-red-300 hover:text-white p-1"
                  aria-label="Tutup pemberitahuan"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
          {desk.statusNotice && (
            <div className="bg-[#132B52] border border-[#254578] text-slate-200 rounded-xl px-4 py-2.5 text-xs flex items-center justify-between gap-3">
              <span>{desk.statusNotice}</span>
              <button
                type="button"
                onClick={() => desk.setStatusNotice(null)}
                className="text-slate-400 hover:text-white p-1"
                aria-label="Tutup status"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Simplified ID + Password + Share Action */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
        {/* Device ID */}
        <div className="md:col-span-4">
          <label className="block text-xs font-medium text-slate-400 mb-1.5">ID Perangkat</label>
          <div className="flex items-center justify-between gap-2 bg-[#071122] border border-[#1E3A63] rounded-xl px-3.5 min-h-[48px]">
            <span className="font-mono text-lg sm:text-xl font-bold tracking-wider text-[#E7C675] tabular-nums">
              {desk.deskId ? formatDeskId(desk.deskId) : '--- --- ---'}
            </span>
            <button
              type="button"
              onClick={handleCopyId}
              disabled={!desk.deskId}
              className="inline-flex items-center gap-1.5 px-2.5 min-h-[34px] rounded-lg text-xs font-medium bg-[#132B52] border border-[#254578] text-slate-100 hover:bg-[#193768] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedId ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#E7C675]" />
              )}
              {copiedId ? 'Tersalin' : 'Salin'}
            </button>
          </div>
        </div>

        {/* Regular Password */}
        <div className="md:col-span-4">
          <label htmlFor="host-passcode-input" className="block text-xs font-medium text-slate-400 mb-1.5">
            Password
          </label>
          <div className="flex items-center bg-[#132B52] border border-[#254578] rounded-xl px-3 min-h-[48px] gap-1 focus-within:border-[#D4A853]">
            <input
              id="host-passcode-input"
              type={showHostPasscode ? 'text' : 'password'}
              value={desk.passcode}
              onChange={(e) => desk.updateHostSettings({ passcode: e.target.value })}
              maxLength={32}
              aria-label="Password perangkat"
              className="font-mono text-sm font-semibold text-white bg-transparent w-full focus:outline-none tabular-nums"
            />
            <button
              type="button"
              onClick={() => setShowHostPasscode((v) => !v)}
              className="text-slate-300 hover:text-white p-1.5 cursor-pointer"
              aria-label="Tampilkan password"
            >
              {showHostPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleCopyPasscode}
              className="text-slate-300 hover:text-white p-1.5 cursor-pointer"
              aria-label="Salin password"
            >
              {copiedPass ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={desk.rotatePasscode}
              className="text-slate-300 hover:text-white p-1.5 cursor-pointer"
              aria-label="Acak password"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Entire Screen Share Button */}
        <div className="md:col-span-4">
          {!desk.isHosting ? (
            <button
              type="button"
              onClick={() => void desk.startHosting()}
              disabled={desk.phase === 'disconnected'}
              className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[48px] rounded-xl text-sm font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] disabled:bg-[#132B52] disabled:text-slate-500 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Monitor className="w-4 h-4 shrink-0" />
              Bagikan Layar (Entire Screen)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => desk.stopHosting()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[48px] rounded-xl text-sm font-bold bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <PhoneOff className="w-4 h-4 shrink-0" />
              Stop Berbagi Layar
            </button>
          )}
        </div>
      </div>

      {/* Active Remote Viewer Indicator */}
      {isConnectedAsHost && (
        <div className="flex items-center gap-2 bg-emerald-950/35 border border-emerald-500/35 rounded-xl px-3.5 py-2.5 text-xs text-emerald-200">
          {desk.isInputLocked && <Lock className="w-3.5 h-3.5 text-red-400 shrink-0" />}
          <span>
            Sedang dikendalikan oleh: <strong className="text-white">{desk.remotePeerName || 'Admin / Staff'}</strong>
          </span>
        </div>
      )}

      {/* Admin Fix Password Section (Admin Only) */}
      {desk.isRemoteAdmin && (
        <div className="bg-[#071122] border border-[#1E3A63] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <KeyRound className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
              <div>
                <h3 className="text-xs sm:text-sm font-semibold text-white">Fix Password Admin</h3>
                <p className="text-[11px] text-slate-400">
                  Dapat dipakai Admin untuk meremote PC mana saja selain password biasa.
                </p>
              </div>
            </div>

            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                desk.adminFixConfigured
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-[#132B52] border-[#254578] text-slate-300'
              }`}
            >
              {desk.adminFixConfigured ? 'Aktif' : 'Belum Diatur'}
            </span>
          </div>

          <form onSubmit={handleAdminFixSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex-1 flex items-center bg-[#132B52] border border-[#254578] rounded-xl px-3 min-h-[44px] gap-2 focus-within:border-[#D4A853]">
              <input
                type={showAdminFix ? 'text' : 'password'}
                value={adminFixInput}
                onChange={(e) => setAdminFixInput(e.target.value)}
                minLength={4}
                maxLength={32}
                placeholder={
                  desk.adminFixConfigured
                    ? 'Masukkan Fix Password baru untuk mengganti…'
                    : 'Buat Fix Password Admin (min. 4 karakter)…'
                }
                aria-label="Fix Password Admin"
                className="font-mono text-sm text-white bg-transparent w-full focus:outline-none placeholder:font-sans placeholder:text-xs placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setShowAdminFix((v) => !v)}
                className="text-slate-300 hover:text-white p-1 cursor-pointer"
                aria-label="Tampilkan Fix Password Admin"
              >
                {showAdminFix ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={desk.adminFixSaving || adminFixInput.trim().length < 4}
                className="flex-1 sm:flex-none px-4 min-h-[44px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] disabled:bg-[#132B52] disabled:text-slate-500 whitespace-nowrap cursor-pointer"
              >
                {desk.adminFixSaving ? 'Menyimpan…' : 'Simpan Fix Password'}
              </button>

              {desk.adminFixConfigured && (
                <button
                  type="button"
                  disabled={desk.adminFixSaving}
                  onClick={() => void desk.clearAdminFixPassword()}
                  title="Hapus Fix Password Admin tersimpan"
                  className="inline-flex items-center justify-center px-3 min-h-[44px] rounded-xl text-xs font-medium border border-red-500/40 bg-red-950/40 text-red-200 hover:bg-red-950/70 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Compact OS Control Agent Status / Download */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1E3A63] text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <Cpu
            className={`w-4 h-4 shrink-0 ${
              desk.localAgentConnected ? 'text-emerald-400' : 'text-[#E7C675]'
            }`}
            aria-hidden="true"
          />
          <span>
            {desk.localAgentConnected
              ? `Agent Kendali Mouse & Keyboard aktif (${desk.localAgentPlatform ?? 'OS'})`
              : 'Untuk kendali mouse & keyboard OS, jalankan Agent di PC ini:'}
          </span>
        </div>

        {!desk.localAgentConnected && (
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/api/remote-agent/windows"
              download="Aston-Remote-Control-Agent.bat"
              className="inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-lg text-xs font-semibold bg-[#132B52] border border-[#254578] text-[#E7C675] hover:bg-[#193768] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Agent Windows (.bat)
            </a>
            <a
              href="/api/remote-agent/node"
              download="aston-remote-agent.mjs"
              className="inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-lg text-xs font-medium bg-[#071122] border border-[#1E3A63] text-slate-300 hover:text-white hover:bg-[#132B52] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Mac / Linux (.mjs)
            </a>
          </div>
        )}
      </div>
    </section>
  );
};
