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
  RefreshCw,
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

  const isConnectedAsHost = desk.role === 'host' && desk.phase === 'connected';

  return (
    <section
      aria-label="Berbagi Layar"
      className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3.5 sm:p-5 space-y-3 text-slate-100"
    >
      {desk.errorNotice && (
        <div className="bg-red-950/60 border border-red-500/40 text-red-200 rounded-xl px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 flex-1">{desk.errorNotice}</span>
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

      {/* Simplified ID + Password + Berbagi Layar Button */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        {/* Device ID */}
        <div className="md:col-span-4 min-w-0">
          <label className="block text-xs font-medium text-slate-400 mb-1.5">
            ID Perangkat
          </label>
          <div className="flex items-center justify-between gap-2 bg-[#071122] border border-[#1E3A63] rounded-xl px-3 min-h-[44px]">
            <span className="font-mono text-base sm:text-lg font-bold tracking-wider text-[#E7C675] tabular-nums truncate">
              {desk.deskId ? formatDeskId(desk.deskId) : '--- --- ---'}
            </span>
            <button
              type="button"
              onClick={handleCopyId}
              disabled={!desk.deskId}
              className="inline-flex items-center gap-1.5 px-2.5 min-h-[32px] rounded-lg text-xs font-medium bg-[#132B52] border border-[#254578] text-slate-100 hover:bg-[#193768] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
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

        {/* Password */}
        <div className="md:col-span-4 min-w-0">
          <label
            htmlFor="host-passcode-input"
            className="block text-xs font-medium text-slate-400 mb-1.5"
          >
            Password
          </label>
          <div className="flex items-center bg-[#132B52] border border-[#254578] rounded-xl px-3 min-h-[44px] gap-1 focus-within:border-[#D4A853]">
            <input
              id="host-passcode-input"
              type={showHostPasscode ? 'text' : 'password'}
              value={desk.passcode}
              onChange={(e) => desk.updateHostSettings({ passcode: e.target.value })}
              maxLength={32}
              aria-label="Password perangkat"
              className="font-mono text-sm font-semibold text-white bg-transparent w-full min-w-0 focus:outline-none tabular-nums"
            />
            <button
              type="button"
              onClick={() => setShowHostPasscode((v) => !v)}
              className="text-slate-300 hover:text-white p-1.5 cursor-pointer shrink-0"
              aria-label="Tampilkan password"
            >
              {showHostPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleCopyPasscode}
              className="text-slate-300 hover:text-white p-1.5 cursor-pointer shrink-0"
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
              className="text-slate-300 hover:text-white p-1.5 cursor-pointer shrink-0"
              aria-label="Acak password"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Share Screen Button */}
        <div className="md:col-span-4 min-w-0">
          {!desk.isHosting ? (
            <button
              type="button"
              onClick={() => void desk.startHosting()}
              disabled={desk.phase === 'disconnected'}
              className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl text-sm font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] disabled:bg-[#132B52] disabled:text-slate-500 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Monitor className="w-4 h-4 shrink-0" />
              Berbagi Layar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => desk.stopHosting()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl text-sm font-bold bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <PhoneOff className="w-4 h-4 shrink-0" />
              Stop Berbagi Layar
            </button>
          )}
        </div>
      </div>

      {/* Local OS Agent Status (shown while sharing screen so host knows if remote control works) */}
      {desk.isHosting && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl px-3.5 py-2 text-xs border ${
            desk.localAgentConnected
              ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
              : 'bg-amber-950/35 border-amber-400/35 text-amber-100'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Cpu className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {desk.localAgentConnected
                ? 'Agent Kendali OS aktif — mouse & keyboard PC ini bisa dikendalikan.'
                : 'Agent Kendali OS belum berjalan (mode hanya lihat). Jalankan file agent di PC ini agar bisa dikendalikan.'}
            </span>
          </div>
          {!desk.localAgentConnected && (
            <a
              href="/api/remote-agent/windows"
              download="Aston-Remote-Control-Agent.bat"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] text-[#081428] font-bold hover:bg-[#E2BA6A] whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Unduh Agent Windows
            </a>
          )}
        </div>
      )}

      {/* Active Remote Viewer Indicator */}
      {isConnectedAsHost && (
        <div className="flex items-center gap-2 bg-emerald-950/35 border border-emerald-500/35 rounded-xl px-3.5 py-2 text-xs text-emerald-200">
          {desk.isInputLocked && <Lock className="w-3.5 h-3.5 text-red-400 shrink-0" />}
          <span>
            Sedang dikendalikan oleh:{' '}
            <strong className="text-white">{desk.remotePeerName || 'Admin / Staff'}</strong>
          </span>
        </div>
      )}
    </section>
  );
};
