import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FolderLock,
  KeyRound,
  Laptop,
  Monitor,
  PhoneOff,
  Radio,
  ScreenShare,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { FeatureManualButton } from '../components/FeatureManualButton';
import type { SupportedLocale } from '../types/fleet';
import { useRemoteDeskContext } from './context/RemoteDeskContext';
import { BANDWIDTH_PRESETS, BandwidthMode } from './types/remote';
import { formatDeskId, normalizeDeskId } from './utils/format';
import { EncryptedFilePanel } from './components/EncryptedFilePanel';
import { OfficeFleetPanel } from './components/OfficeFleetPanel';
import { RemoteSessionView } from './components/RemoteSessionView';

type RemoteSubTab = 'connect' | 'fleet' | 'session' | 'files';

interface AstonRemoteDeskProps {
  onNavigateDashboard?: () => void;
  locale?: SupportedLocale;
}

export const AstonRemoteDesk: React.FC<AstonRemoteDeskProps> = ({
  onNavigateDashboard,
  locale = 'id',
}) => {
  const desk = useRemoteDeskContext();
  const [activeTab, setActiveTab] = useState<RemoteSubTab>(() =>
    desk.phase === 'connected' || desk.phase === 'handshaking' ? 'session' : 'connect'
  );

  const [targetIdInput, setTargetIdInput] = useState('');
  const [targetPasscodeInput, setTargetPasscodeInput] = useState('');
  const [showTargetPasscode, setShowTargetPasscode] = useState(false);

  const [adminFixInput, setAdminFixInput] = useState('');
  const [showAdminFixInput, setShowAdminFixInput] = useState(false);
  const [confirmClearAdminFix, setConfirmClearAdminFix] = useState(false);

  const hasLiveSessionOrHosting =
    desk.phase === 'connected' || desk.phase === 'handshaking' || desk.isHosting;

  useEffect(() => {
    if (desk.phase === 'connected' || desk.phase === 'handshaking') {
      setActiveTab((prev) => (prev === 'connect' || prev === 'fleet' ? 'session' : prev));
    }
  }, [desk.phase]);

  useEffect(() => {
    const clean = normalizeDeskId(targetIdInput);
    if (clean.length === 9 && desk.phase !== 'disconnected') {
      desk.checkPeerStatus(clean);
    } else if (clean.length < 9) {
      desk.checkPeerStatus('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIdInput, desk.phase]);

  const navItems: Array<{
    id: RemoteSubTab;
    label: string;
    icon: typeof ScreenShare;
  }> = [
    { id: 'connect', label: 'Hubungkan ke PC', icon: ScreenShare },
    { id: 'fleet', label: 'Daftar Kantor', icon: Laptop },
    { id: 'session', label: hasLiveSessionOrHosting ? 'Sesi Aktif' : 'Sesi', icon: Monitor },
    { id: 'files', label: 'Transfer File', icon: FolderLock },
  ];

  return (
    <div className="space-y-5">
      {/* Sub-Header Workspace Controls */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'fleet') {
                    desk.refreshDirectory();
                  }
                }}
                className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'bg-[#132B52] text-slate-200 border border-[#254578] hover:bg-[#193768] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Local Device ID Badge + Quick Session Stop */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center gap-2 px-3 min-h-[38px] rounded-xl bg-[#071122] border border-[#1E3A63] text-xs">
            <Radio
              className={`w-3.5 h-3.5 ${
                desk.isHosting ? 'text-emerald-400 animate-pulse' : 'text-[#E7C675]'
              }`}
              aria-hidden="true"
            />
            <span className="text-slate-400">ID Ini:</span>
            <span className="font-mono font-semibold text-[#E7C675] tabular-nums">
              {desk.deskId ? formatDeskId(desk.deskId) : '---'}
            </span>
          </div>

          {onNavigateDashboard && (
            <button
              type="button"
              onClick={onNavigateDashboard}
              className="px-3 min-h-[38px] rounded-xl text-xs font-medium bg-[#132B52] border border-[#254578] text-slate-200 hover:bg-[#193768] whitespace-nowrap cursor-pointer"
            >
              Atur Layar di Dashboard
            </button>
          )}

          <FeatureManualButton feature="remote" locale={locale} />

          {(desk.phase === 'connected' || desk.phase === 'handshaking') && (
            <button
              type="button"
              onClick={() => {
                desk.disconnectSession();
                setActiveTab('connect');
              }}
              className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl text-xs font-semibold bg-red-600 text-white hover:bg-red-700 whitespace-nowrap cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              Putuskan
            </button>
          )}
        </div>
      </section>

      {/* Notices */}
      {(desk.errorNotice || desk.statusNotice) && (
        <div className="space-y-2">
          {desk.errorNotice && (
            <div className="bg-red-950/60 border border-red-500/40 text-red-200 rounded-xl px-4 py-2.5 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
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
                  aria-label="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
          {desk.statusNotice && (
            <div className="bg-[#132B52] border border-[#254578] text-slate-200 rounded-xl px-4 py-2.5 text-xs sm:text-sm flex items-center justify-between gap-3">
              <span>{desk.statusNotice}</span>
              <button
                type="button"
                onClick={() => desk.setStatusNotice(null)}
                className="text-slate-400 hover:text-white p-1"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Connect Tab */}
      {activeTab === 'connect' && (
        <div className="max-w-2xl mx-auto w-full">
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5 sm:p-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void desk.connectToRemote(targetIdInput, targetPasscodeInput);
              }}
              className="space-y-5"
            >
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-white">
                  Hubungkan ke PC Tujuan
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Masukkan 9-digit ID Perangkat dan kata sandi dari Dashboard perangkat tujuan.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="target-desk-id" className="text-xs font-medium text-slate-400">
                    ID Tujuan
                  </label>
                  {desk.peerLookup &&
                    normalizeDeskId(targetIdInput) === desk.peerLookup.targetDeskId && (
                      <span
                        className={`text-xs font-medium ${
                          desk.peerLookup.online && desk.peerLookup.isHosting
                            ? 'text-emerald-400'
                            : desk.peerLookup.online
                              ? 'text-[#E7C675]'
                              : 'text-slate-400'
                        }`}
                      >
                        {desk.peerLookup.online && desk.peerLookup.isHosting
                          ? `Siap · ${desk.peerLookup.deviceName}`
                          : desk.peerLookup.online
                            ? `Online (belum berbagi layar) · ${desk.peerLookup.deviceName}`
                            : 'Offline'}
                      </span>
                    )}
                </div>
                <input
                  id="target-desk-id"
                  type="text"
                  inputMode="numeric"
                  placeholder="000 000 000"
                  value={targetIdInput}
                  onChange={(e) => setTargetIdInput(formatDeskId(e.target.value))}
                  className="w-full px-4 min-h-[50px] font-mono text-xl font-bold tracking-wider bg-[#132B52] border border-[#254578] rounded-xl text-[#E7C675] placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853] tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="target-passcode"
                  className="block text-xs font-medium text-slate-400 mb-1.5"
                >
                  Password PC atau Fix Password Admin
                </label>
                <div className="flex items-center bg-[#132B52] border border-[#254578] rounded-xl px-3.5 min-h-[46px] gap-2 focus-within:border-[#D4A853]">
                  <input
                    id="target-passcode"
                    type={showTargetPasscode ? 'text' : 'password'}
                    placeholder="Masukkan password atau Fix Password Admin"
                    value={targetPasscodeInput}
                    onChange={(e) => setTargetPasscodeInput(e.target.value)}
                    className="font-mono text-sm text-white bg-transparent w-full focus:outline-none placeholder:font-sans placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTargetPasscode((v) => !v)}
                    className="text-slate-300 hover:text-white p-1"
                    aria-label="Tampilkan sandi"
                  >
                    {showTargetPasscode ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Mode Koneksi
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#071122] rounded-xl border border-[#1E3A63]">
                  {(Object.keys(BANDWIDTH_PRESETS) as BandwidthMode[]).map((modeKey) => {
                    const active = desk.bandwidthMode === modeKey;
                    const label =
                      modeKey === 'hd' ? 'HD' : modeKey === 'balanced' ? 'Normal' : 'Hemat Data';
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        onClick={() => void desk.changeBandwidthMode(modeKey)}
                        className={`min-h-[38px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? modeKey === 'data-saver'
                              ? 'bg-amber-600 text-white font-semibold'
                              : 'bg-[#D4A853] text-[#081428] font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-[#1E3A63] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  disabled={
                    desk.phase === 'disconnected' ||
                    desk.phase === 'requesting' ||
                    desk.phase === 'handshaking'
                  }
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-xl text-sm font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] disabled:bg-[#132B52] disabled:text-slate-500 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {desk.phase === 'requesting' || desk.phase === 'handshaking'
                    ? 'Menghubungkan…'
                    : 'Hubungkan Sekarang'}
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('fleet');
                    desk.refreshDirectory();
                  }}
                  className="text-xs font-semibold text-[#E7C675] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Pilih dari Daftar Kantor
                </button>
              </div>
            </form>

            {/* OS Control Agent Info & Quick Download for IT */}
            <div className="mt-5 pt-4 border-t border-[#1E3A63] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Cpu className="w-4 h-4 text-[#E7C675] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-xs text-slate-300 leading-relaxed">
                  Untuk kendali penuh mouse, klik kanan &amp; keyboard ke semua aplikasi OS, jalankan{' '}
                  <strong className="text-white">Agent Kendali OS</strong> di PC tujuan.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href="/api/remote-agent/windows"
                  download="Aston-Remote-Control-Agent.bat"
                  className="inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-xl text-xs font-semibold bg-[#132B52] border border-[#254578] text-[#E7C675] hover:bg-[#193768] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Agent Windows (.bat)</span>
                </a>
                <a
                  href="/api/remote-agent/node"
                  download="aston-remote-agent.mjs"
                  className="inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-xl text-xs font-medium bg-[#071122] border border-[#1E3A63] text-slate-300 hover:text-white hover:bg-[#132B52] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Mac/Linux (.mjs)</span>
                </a>
              </div>
            </div>
          </section>

          {desk.isRemoteAdmin && (
            <section className="mt-4 bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <KeyRound
                    className="w-4 h-4 text-[#E7C675] shrink-0 mt-1"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="font-display text-sm sm:text-base font-bold text-white">
                      Fix Password Admin
                    </h3>
                    <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                      Satu sandi master (4–32 karakter) untuk admin agar bisa masuk ke PC kantor
                      mana pun yang sedang online tanpa perlu meminta password acak PC.
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                    desk.adminFixConfigured
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  {desk.adminFixConfigured ? 'Aktif' : 'Belum Diatur'}
                </span>
              </div>

              {desk.adminFixConfigured && desk.adminFixUpdatedAt && (
                <p className="text-[11px] text-slate-400">
                  Terakhir diperbarui:{' '}
                  {new Date(desk.adminFixUpdatedAt).toLocaleString('id-ID', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </p>
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await desk.saveAdminFixPassword(adminFixInput);
                  if (ok) {
                    setAdminFixInput('');
                    setConfirmClearAdminFix(false);
                  }
                }}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
              >
                <div className="flex-1 flex items-center bg-[#132B52] border border-[#254578] rounded-xl px-3.5 min-h-[44px] gap-2 focus-within:border-[#D4A853]">
                  <input
                    id="admin-fix-password-input"
                    type={showAdminFixInput ? 'text' : 'password'}
                    value={adminFixInput}
                    onChange={(e) => setAdminFixInput(e.target.value)}
                    minLength={4}
                    maxLength={32}
                    placeholder={
                      desk.adminFixConfigured
                        ? 'Ketik Fix Password baru (4–32 karakter)'
                        : 'Buat Fix Password Admin (4–32 karakter)'
                    }
                    className="font-mono text-sm text-white bg-transparent w-full focus:outline-none placeholder:font-sans placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminFixInput((v) => !v)}
                    className="text-slate-300 hover:text-white p-1 cursor-pointer"
                    aria-label="Tampilkan Fix Password"
                  >
                    {showAdminFixInput ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={desk.adminFixSaving || adminFixInput.trim().length < 4}
                  className="px-4 min-h-[44px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] disabled:bg-[#132B52] disabled:text-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {desk.adminFixSaving
                    ? 'Menyimpan…'
                    : desk.adminFixConfigured
                      ? 'Perbarui'
                      : 'Simpan'}
                </button>

                {desk.adminFixConfigured &&
                  (confirmClearAdminFix ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={desk.adminFixSaving}
                        onClick={async () => {
                          const ok = await desk.clearAdminFixPassword();
                          if (ok) setConfirmClearAdminFix(false);
                        }}
                        className="px-3 min-h-[44px] rounded-xl text-xs font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        Ya, Hapus
                      </button>
                      <button
                        type="button"
                        disabled={desk.adminFixSaving}
                        onClick={() => setConfirmClearAdminFix(false)}
                        className="px-3 min-h-[44px] rounded-xl text-xs font-medium bg-[#132B52] border border-[#254578] text-slate-200 hover:bg-[#193768] whitespace-nowrap cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={desk.adminFixSaving}
                      onClick={() => setConfirmClearAdminFix(true)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl text-xs font-medium border border-red-500/40 bg-red-950/30 text-red-200 hover:bg-red-950/60 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Hapus
                    </button>
                  ))}
              </form>
            </section>
          )}
        </div>
      )}

      {/* Office Directory Tab */}
      {activeTab === 'fleet' && (
        <OfficeFleetPanel
          currentDeskId={desk.deskId}
          directoryDevices={desk.directoryDevices}
          bookmarks={desk.bookmarks}
          onRefresh={desk.refreshDirectory}
          onAddBookmark={desk.addBookmark}
          onRemoveBookmark={desk.removeBookmark}
          onConnect={(id, pass) => void desk.connectToRemote(id, pass)}
        />
      )}

      {/* Active Session Tab */}
      {activeTab === 'session' && (
        <>
          {desk.role === 'idle' && !desk.isHosting ? (
            <div className="max-w-md mx-auto bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-6 text-center space-y-4">
              <Monitor className="w-7 h-7 text-[#E7C675] mx-auto" />
              <p className="text-sm font-medium text-white">Belum ada sesi remote aktif</p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('connect')}
                  className="px-4 min-h-[42px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] cursor-pointer"
                >
                  Hubungkan ke PC
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('fleet');
                    desk.refreshDirectory();
                  }}
                  className="px-4 min-h-[42px] rounded-xl text-xs font-medium border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768] cursor-pointer"
                >
                  Daftar Kantor
                </button>
              </div>
            </div>
          ) : (
            <RemoteSessionView
              role={desk.role}
              phase={desk.phase}
              isHosting={desk.isHosting}
              remoteHostAgentReady={desk.remoteHostAgentReady}
              remoteHostSharing={desk.remoteHostSharing}
              supportsScreenShare={desk.supportsScreenShare}
              remotePeerName={desk.remotePeerName}
              remotePeerDeskId={desk.remotePeerDeskId}
              safetyFingerprint={desk.safetyFingerprint}
              sessionStartedAt={desk.sessionStartedAt}
              localStream={desk.localStream}
              remoteStream={desk.remoteStream}
              hostHasAudio={desk.hostHasAudio}
              remoteHasAudio={desk.remoteHasAudio}
              isInputLocked={desk.isInputLocked}
              isAudioMuted={desk.isAudioMuted}
              audioVolume={desk.audioVolume}
              bandwidthMode={desk.bandwidthMode}
              isRemoteControlActive={desk.isRemoteControlActive}
              telemetry={desk.telemetry}
              remotePointer={desk.remotePointer}
              inputLogs={desk.inputLogs}
              fileTransfers={desk.fileTransfers}
              onToggleInputLock={() => void desk.toggleInputLock()}
              onToggleAudioMuted={() => desk.setIsAudioMuted((m) => !m)}
              onChangeAudioVolume={desk.setAudioVolume}
              onChangeBandwidthMode={(m) => void desk.changeBandwidthMode(m)}
              onToggleRemoteControl={() => desk.setIsRemoteControlActive((v) => !v)}
              onSendInputEvent={(evt) => void desk.sendRemoteInputEvent(evt)}
              onSendShortcut={(keys) => void desk.sendRemoteShortcut(keys)}
              onSendClipboard={(text) => void desk.sendEncryptedClipboard(text)}
              onSendFiles={(files) => void desk.sendEncryptedFiles(files)}
              onStartHosting={() => void desk.startHosting()}
              onDisconnect={() => {
                desk.disconnectSession();
                setActiveTab('connect');
              }}
              onStopHosting={() => {
                desk.stopHosting();
                setActiveTab('connect');
              }}
            />
          )}
        </>
      )}

      {/* Encrypted File Transfer Tab */}
      {activeTab === 'files' && (
        <EncryptedFilePanel
          isConnected={desk.phase === 'connected'}
          safetyFingerprint={desk.safetyFingerprint}
          remotePeerName={desk.remotePeerName}
          transfers={desk.fileTransfers}
          onSendFiles={(files) => void desk.sendEncryptedFiles(files)}
        />
      )}
    </div>
  );
};

export default AstonRemoteDesk;
