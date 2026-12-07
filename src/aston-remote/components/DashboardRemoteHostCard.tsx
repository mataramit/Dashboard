import React, { useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Lock,
  Monitor,
  PhoneOff,
  Radio,
  RefreshCw,
  ScreenShare,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useRemoteDeskContext } from '../context/RemoteDeskContext';
import { formatDeskId } from '../utils/format';

export const DashboardRemoteHostCard: React.FC = () => {
  const desk = useRemoteDeskContext();
  const [showHostPasscode, setShowHostPasscode] = useState(true);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedPass, setCopiedPass] = useState(false);

  const handleCopyId = async () => {
    if (!desk.deskId) return;
    try {
      await navigator.clipboard.writeText(desk.deskId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCopyPasscode = async () => {
    try {
      await navigator.clipboard.writeText(desk.passcode);
      setCopiedPass(true);
      setTimeout(() => setCopiedPass(false), 1800);
    } catch {
      // ignore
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
          : 'Online · Siap Berbagi';

  const statusTone =
    desk.phase === 'disconnected'
      ? 'bg-[#132B52] border-[#254578] text-slate-400'
      : isConnectedAsHost || desk.isHosting
        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
        : 'bg-[#132B52] border-[#254578] text-[#E7C675]';

  return (
    <section
      aria-label="Host Remote Layar Perangkat"
      className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-5 text-slate-100"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
            <ScreenShare className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
              Berbagi Layar &amp; ID Perangkat
            </h2>
            <p className="text-xs text-slate-300 truncate">
              Bagikan layar &amp; kendali OS perangkat ini untuk diakses melalui menu Remote.
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold shrink-0 ${statusTone}`}
        >
          <Radio
            className={`w-3.5 h-3.5 ${desk.isHosting ? 'animate-pulse' : ''}`}
            aria-hidden="true"
          />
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
                  data-skip-autoshare="true"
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
                data-skip-autoshare="true"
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

      {/* Auto-share waiting banner if browser needs 1 tap/gesture */}
      {!desk.isHosting &&
        desk.autoShareOnOpen &&
        desk.supportsScreenShare &&
        (desk.awaitingAutoShareGesture || desk.screenCaptureNeedsTopTab) && (
          <div className="bg-[#071122] border border-[#D4A853]/40 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
              <span className="text-xs text-slate-200">
                {desk.screenCaptureNeedsTopTab
                  ? 'Berbagi layar otomatis diblokir di mode pratinjau. Buka di tab browser penuh agar siaran layar aktif.'
                  : 'Berbagi layar otomatis siap — pilih jendela/layar Anda saat popup browser muncul.'}
              </span>
            </div>
            {desk.screenCaptureNeedsTopTab ? (
              <a
                href={typeof window !== 'undefined' ? window.location.href : '/'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] whitespace-nowrap shrink-0"
              >
                Buka di Tab Penuh
              </a>
            ) : (
              <button
                type="button"
                onClick={() => void desk.startHosting()}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Bagikan Layar
              </button>
            )}
          </div>
        )}

      {/* OS Control Agent Bridge Status & Download */}
      <div
        className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
          desk.localAgentConnected
            ? 'bg-emerald-950/35 border-emerald-500/35'
            : 'bg-[#071122] border-[#1E3A63]'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <Cpu
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              desk.localAgentConnected ? 'text-emerald-400' : 'text-[#E7C675]'
            }`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">
              {desk.localAgentConnected
                ? `Kendali Penuh Mouse & Keyboard Aktif (${desk.localAgentPlatform ?? 'OS'})`
                : 'Aktifkan Kendali Mouse & Keyboard Nyata di PC Ini'}
            </p>
            <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
              {desk.localAgentConnected
                ? 'Agent terhubung di port lokal — teknisi IT dapat menggerakkan kursor, klik, dan mengetik langsung di Windows/Desktop.'
                : 'Browser hanya dapat berbagi tampilan layar. Unduh & jalankan Agent di PC Host ini agar teknisi IT bisa mengendalikan mouse & keyboard.'}
            </p>
          </div>
        </div>

        {!desk.localAgentConnected && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/api/remote-agent/windows"
              download="Aston-Remote-Control-Agent.bat"
              data-skip-autoshare="true"
              className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Agent Windows (.bat)
            </a>
            <a
              href="/api/remote-agent/node"
              download="aston-remote-agent.mjs"
              data-skip-autoshare="true"
              className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-medium border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#E7C675]" />
              Mac / Linux (.mjs)
            </a>
          </div>
        )}
      </div>

      {/* Main Credentials & Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: ID + Passcode + Device Name */}
        <div className="lg:col-span-7 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              ID Perangkat
            </label>
            <div className="flex items-center justify-between gap-3 bg-[#071122] border border-[#1E3A63] rounded-xl px-4 min-h-[52px]">
              <span className="font-mono text-xl sm:text-2xl font-bold tracking-wider text-[#E7C675] tabular-nums">
                {desk.deskId ? formatDeskId(desk.deskId) : '--- --- ---'}
              </span>
              <button
                type="button"
                data-skip-autoshare="true"
                onClick={handleCopyId}
                disabled={!desk.deskId}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#132B52] border border-[#254578] text-slate-100 hover:bg-[#193768] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Kata Sandi
              </label>
              <div className="flex items-center bg-[#132B52] border border-[#254578] rounded-xl px-3 min-h-[44px] gap-1.5 focus-within:border-[#D4A853]">
                <input
                  type={showHostPasscode ? 'text' : 'password'}
                  value={desk.passcode}
                  onChange={(e) => desk.updateHostSettings({ passcode: e.target.value })}
                  maxLength={32}
                  aria-label="Kata sandi perangkat"
                  className="font-mono text-sm font-semibold text-white bg-transparent w-full focus:outline-none"
                />
                <button
                  type="button"
                  data-skip-autoshare="true"
                  onClick={() => setShowHostPasscode((v) => !v)}
                  className="text-slate-300 hover:text-white p-1"
                  aria-label="Tampilkan kata sandi"
                >
                  {showHostPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  data-skip-autoshare="true"
                  onClick={handleCopyPasscode}
                  className="text-slate-300 hover:text-white p-1"
                  aria-label="Salin kata sandi"
                >
                  {copiedPass ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  data-skip-autoshare="true"
                  onClick={desk.rotatePasscode}
                  className="text-slate-300 hover:text-white p-1"
                  aria-label="Acak kata sandi"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Nama Perangkat
              </label>
              <input
                type="text"
                value={desk.deviceName}
                onChange={(e) => desk.updateHostSettings({ deviceName: e.target.value })}
                maxLength={48}
                aria-label="Nama perangkat"
                className="w-full px-3 min-h-[44px] text-sm bg-[#132B52] border border-[#254578] rounded-xl text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
              />
            </div>
          </div>
        </div>

        {/* Right: Host Preferences & Screen Share CTA */}
        <div className="lg:col-span-5 bg-[#071122] border border-[#1E3A63] rounded-xl p-4 flex flex-col justify-between gap-4">
          <div className="space-y-2.5 text-xs sm:text-sm">
            <label className="flex items-center justify-between gap-3 cursor-pointer select-none min-h-[28px]">
              <span className="text-slate-200">Berbagi layar otomatis saat dibuka</span>
              <input
                type="checkbox"
                checked={desk.autoShareOnOpen}
                onChange={(e) => desk.setAutoShareOnOpen(e.target.checked)}
                className="w-4 h-4 accent-[#D4A853] rounded cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer select-none min-h-[28px]">
              <span className="text-slate-200">Terima otomatis jika kata sandi benar</span>
              <input
                type="checkbox"
                checked={desk.autoAccept}
                onChange={(e) => desk.updateHostSettings({ autoAccept: e.target.checked })}
                className="w-4 h-4 accent-[#D4A853] rounded cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer select-none min-h-[28px]">
              <span className="text-slate-200">Tampilkan di Daftar Kantor</span>
              <input
                type="checkbox"
                checked={desk.listedInDirectory}
                onChange={(e) => desk.updateHostSettings({ listedInDirectory: e.target.checked })}
                className="w-4 h-4 accent-[#D4A853] rounded cursor-pointer shrink-0"
              />
            </label>

            <div className="flex items-center justify-between gap-2 bg-[#0E2242] border border-[#1E3A63] rounded-lg px-3 py-2">
              <span
                className={`text-xs ${
                  desk.useFixedProfile ? 'text-emerald-300 font-medium' : 'text-slate-300'
                }`}
              >
                {desk.useFixedProfile ? 'ID & Sandi Tetap Aktif' : 'Simpan ID & Sandi Tetap'}
              </span>
              <button
                type="button"
                data-skip-autoshare="true"
                onClick={() => desk.saveFixedHostProfile(desk.passcode, desk.deviceName)}
                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#132B52] border border-[#254578] text-[#E7C675] hover:bg-[#193768] whitespace-nowrap cursor-pointer"
              >
                {desk.needsFixedReclaim ? 'Klaim ID' : 'Simpan Tetap'}
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-[#1E3A63] flex flex-wrap items-center justify-between gap-2">
            {isConnectedAsHost && (
              <div className="flex items-center gap-2 text-xs text-emerald-300 min-w-0">
                {desk.isInputLocked && <Lock className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                <span className="truncate">
                  Pengendali: <strong>{desk.remotePeerName || 'Staff'}</strong>
                </span>
              </div>
            )}

            {!desk.isHosting ? (
              <button
                type="button"
                onClick={() => void desk.startHosting()}
                disabled={desk.phase === 'disconnected'}
                className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] disabled:bg-[#132B52] disabled:text-slate-500 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Monitor className="w-4 h-4 shrink-0" />
                Bagikan Layar &amp; Audio
              </button>
            ) : (
              <button
                type="button"
                data-skip-autoshare="true"
                onClick={() => desk.stopHosting()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                <PhoneOff className="w-4 h-4 shrink-0" />
                Stop Berbagi Layar
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
