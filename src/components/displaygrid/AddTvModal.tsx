import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, ExternalLink, Plus, Tv, X } from 'lucide-react';
import type { ScreenGroup, TVDevice } from '../../types/fleet';

interface AddTvModalProps {
  open: boolean;
  groups: ScreenGroup[];
  onClose: () => void;
  onEnrollTv: (payload: {
    id?: string;
    name: string;
    location: string;
    floor: string;
    groupId: string;
    model: string;
    adbTarget?: string;
  }) => Promise<TVDevice>;
  onCreateGroup: (payload: Omit<ScreenGroup, 'id' | 'createdAt'>) => Promise<ScreenGroup>;
}

export function AddTvModal({ open, groups, onClose, onEnrollTv, onCreateGroup }: AddTvModalProps) {
  const [customId, setCustomId] = useState('');
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [floor, setFloor] = useState('L3');
  const [groupId, setGroupId] = useState(groups[0]?.id ?? 'grp-l3-pool-access');
  const [model, setModel] = useState('Sony Bravia Google TV');
  const [adbTarget, setAdbTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enrolledDevice, setEnrolledDevice] = useState<TVDevice | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupZone, setNewGroupZone] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);

  const handleQuickAddGroup = async () => {
    const clean = newGroupName.trim();
    if (!clean) return;
    setCreatingGroup(true);
    setError(null);
    try {
      const created = await onCreateGroup({
        name: clean,
        floorZone: newGroupZone.trim() || clean,
        description: '',
        defaultSsid: 'Smart',
        defaultDashboardTitle: 'Guest Room Info & Kiosk TV',
        enforceSettingsLock: true,
      });
      setGroupId(created.id);
      setNewGroupName('');
      setNewGroupZone('');
      setShowNewGroup(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat daerah/group baru');
    } finally {
      setCreatingGroup(false);
    }
  };

  if (!open) return null;

  const handleCopy = (label: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(null), 1500);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const dev = await onEnrollTv({
        id: customId.trim() || undefined,
        name: name.trim(),
        location: location.trim() || 'Lantai 3 · Pool Access',
        floor: floor.trim() || 'L3',
        groupId,
        model: model.trim() || 'Google TV',
        adbTarget: adbTarget.trim() || undefined,
      });
      setEnrolledDevice(dev);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan TV');
    } finally {
      setBusy(false);
    }
  };

  const handleResetAndClose = () => {
    setEnrolledDevice(null);
    setCustomId('');
    setName('');
    setLocation('');
    setAdbTarget('');
    setError(null);
    onClose();
  };

  const isLocalOrPreview =
    typeof window !== 'undefined' &&
    (['localhost', '127.0.0.1'].includes(window.location.hostname) ||
      window.location.hostname.includes('ais-') ||
      window.location.hostname.endsWith('.run.app'));
  const apkServerUrl =
    typeof window !== 'undefined' && !isLocalOrPreview
      ? window.location.origin
      : 'https://aston-inn-mataram-dashboard.mataramit.workers.dev';

  const tvUrl = enrolledDevice
    ? `${apkServerUrl}/tv?code=${enrolledDevice.pairingCode}`
    : '';

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-6 bg-[#040B16]/75 backdrop-blur-xs"
    >
      <div className="fixed inset-0" onClick={handleResetAndClose} aria-hidden="true" />
      <div className="relative z-10 w-full sm:max-w-lg bg-[#0E2242] border border-[#254578] rounded-2xl shadow-2xl flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-3rem)] overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#1E3A63] flex items-center justify-between gap-2 shrink-0 bg-[#0B1B36]">
          <div className="flex items-center gap-2 min-w-0">
            <Tv className="w-4 h-4 text-[#E7C675] shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
              Tambah &amp; Hubungkan Google TV
            </h2>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-white rounded-lg hover:bg-[#132B52] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!enrolledDevice ? (
          <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4 pb-safe">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Nama TV / Area Hotel
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Front Desk Lobby 01"
                  className="w-full min-h-[42px] px-3 py-2 text-sm text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-slate-300">
                    Grup Layar / Daerah
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowNewGroup((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E7C675] hover:text-white cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Tambah Baru
                  </button>
                </div>
                <select
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm text-white bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id} className="bg-[#0E2242] text-slate-100">
                      {g.name}
                    </option>
                  ))}
                </select>
                {showNewGroup && (
                  <div className="mt-2 p-2.5 rounded-lg bg-[#0B1B36] border border-[#254578] space-y-2">
                    <input
                      type="text"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      placeholder="Nama daerah / group (mis. Ballroom)"
                      className="w-full px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newGroupZone}
                        onChange={(e) => setNewGroupZone(e.target.value)}
                        placeholder="Lantai / Zona (opsional)"
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={creatingGroup || !newGroupName.trim()}
                        onClick={() => void handleQuickAddGroup()}
                        className="px-3 py-1.5 text-xs font-bold text-[#081428] bg-[#D4A853] hover:bg-[#E2BA6A] rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        {creatingGroup ? '...' : 'Simpan'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Lokasi Spesifik
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Main Lobby · East Pillar"
                  className="w-full min-h-[42px] px-3 py-2 text-sm text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Lantai</label>
                <input
                  type="text"
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                  placeholder="L1"
                  className="w-full min-h-[42px] px-3 py-2 text-sm text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Model Google TV
                </label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm text-white bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  ID / Nomor Urut TV (Opsional)
                </label>
                <input
                  type="text"
                  value={customId}
                  onChange={(e) => setCustomId(e.target.value)}
                  placeholder="Otomatis / TV-309"
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono uppercase text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  IP LAN TV (Opsional ADB)
                </label>
                <input
                  type="text"
                  value={adbTarget}
                  onChange={(e) => setAdbTarget(e.target.value)}
                  placeholder="192.168.50.101:5555"
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                />
              </div>
            </div>

            {error && (
              <div className="px-3 py-2 bg-red-500/15 border border-red-400/35 rounded-lg text-xs text-red-200">
                {error}
              </div>
            )}

            <div className="pt-2 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="min-h-[44px] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white rounded-xl"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] disabled:opacity-50"
              >
                {busy ? 'Mendaftarkan...' : 'Daftarkan & Buat Kode Pairing'}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5 pb-safe">
            <div className="p-4 bg-[#071122] border border-[#1E3A63] rounded-xl text-center">
              <div className="text-xs font-medium text-slate-400">
                Pairing Code · {enrolledDevice.id} ({enrolledDevice.name})
              </div>
              <div className="mt-2 text-3xl font-bold font-mono tracking-[0.25em] text-[#E7C675]">
                {enrolledDevice.pairingCode}
              </div>
              <button
                type="button"
                onClick={() => handleCopy('code', enrolledDevice.pairingCode || '')}
                className="mt-2 inline-flex items-center gap-1.5 min-h-[36px] px-2 text-xs font-medium text-[#E7C675] hover:text-white"
              >
                {copied === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'code' ? 'Tersalin' : 'Salin Pairing Code'}
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="font-semibold text-white mb-1">
                  APK Agent Google TV
                </div>
                <div className="p-3 bg-[#132B52] border border-[#254578] rounded-xl space-y-1.5 font-mono text-[11px] text-slate-200">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="truncate min-w-0">URL Server: {apkServerUrl}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('url', apkServerUrl)}
                      className="text-[#E7C675] hover:underline shrink-0 font-sans font-medium"
                    >
                      {copied === 'url' ? 'Tersalin' : 'Salin URL'}
                    </button>
                  </div>
                  <div>Pairing Code: {enrolledDevice.pairingCode}</div>
                  <div className="pt-1.5 border-t border-[#1E3A63]">
                    <a
                      href="/download/aston-tv-agent.apk"
                      download="aston-tv-agent.apk"
                      className="inline-flex items-center gap-1.5 text-[#E7C675] hover:underline font-sans font-semibold"
                    >
                      Download Aston TV Agent (.apk)
                    </a>
                  </div>
                </div>
              </div>

              <div>
                <div className="font-semibold text-white mb-1">
                  Kios Web Google TV
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                  <code className="flex-1 min-w-0 px-3 py-2 bg-[#132B52] border border-[#254578] rounded-xl font-mono text-[11px] text-slate-200 truncate">
                    {tvUrl}
                  </code>
                  <a
                    href={`/tv?code=${enrolledDevice.pairingCode}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 min-h-[40px] px-3 py-2 font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Buka Layar TV
                  </a>
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="w-full sm:w-auto min-h-[44px] px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A]"
              >
                Selesai
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
}
