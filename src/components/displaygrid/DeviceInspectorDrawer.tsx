import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  AppWindow,
  CheckCircle2,
  Cpu,
  Eraser,
  HardDrive,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { TranslationDict } from '../../i18n/translations';
import type { KioskLockPolicy, ScreenGroup, TVDevice } from '../../types/fleet';

interface DeviceInspectorDrawerProps {
  device: TVDevice | null;
  groups: ScreenGroup[];
  t: TranslationDict;
  onClose: () => void;
  onUpdateDevice: (
    deviceId: string,
    payload: {
      newId?: string;
      name?: string;
      location?: string;
      floor?: string;
      groupId?: string;
      model?: string;
      ipAddress?: string;
    }
  ) => Promise<void>;
  onUpdateLockPolicy: (deviceId: string, policy: Partial<KioskLockPolicy>) => Promise<void>;
  onUninstallApp: (deviceId: string, packageName: string) => Promise<void>;
  onClearAppData: (deviceId: string, packageName: string) => Promise<void>;
  onCheckoutReset: (deviceId: string) => Promise<void>;
  onDeviceAction: (
    deviceId: string,
    action: 'reboot' | 'clear_cache' | 'refresh_dashboard' | 'simulate_fault' | 'restore_online'
  ) => Promise<void>;
  onAssignGroup: (deviceId: string, groupId: string) => Promise<void>;
  onDeleteDevice: (deviceId: string) => Promise<void>;
  onCreateGroup: (payload: Omit<ScreenGroup, 'id' | 'createdAt'>) => Promise<ScreenGroup>;
}

export function DeviceInspectorDrawer({
  device,
  groups,
  t,
  onClose,
  onUpdateDevice,
  onUpdateLockPolicy,
  onUninstallApp,
  onClearAppData,
  onCheckoutReset,
  onDeviceAction,
  onAssignGroup,
  onDeleteDevice,
  onCreateGroup,
}: DeviceInspectorDrawerProps) {
  const [activeTab, setActiveTab] = useState<'telemetry' | 'network' | 'apps' | 'lock'>('telemetry');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupZone, setNewGroupZone] = useState('');

  const [editingInfo, setEditingInfo] = useState(false);
  const [editId, setEditId] = useState('');
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editFloor, setEditFloor] = useState('');
  const [editGroupId, setEditGroupId] = useState('');
  const [editModel, setEditModel] = useState('');
  const [editIp, setEditIp] = useState('');

  const [lockDraft, setLockDraft] = useState<KioskLockPolicy | null>(null);

  useEffect(() => {
    if (device) {
      setLockDraft({ ...device.lockPolicy });
      setEditId(device.id);
      setEditName(device.name);
      setEditLocation(device.location);
      setEditFloor(device.floor);
      setEditGroupId(device.groupId);
      setEditModel(device.model);
      setEditIp(device.network.ipAddress);
      setEditingInfo(false);
      setFeedback(null);
    }
  }, [device?.id]);

  useEffect(() => {
    if (device) {
      setLockDraft({ ...device.lockPolicy });
    }
  }, [device?.lockPolicy.updatedAt]);

  if (!device || !lockDraft) return null;

  const groupName = groups.find((g) => g.id === device.groupId)?.name ?? device.groupId;

  const runAction = async (msg: string, fn: () => Promise<void>) => {
    setBusy(true);
    setFeedback(null);
    try {
      await fn();
      setFeedback(msg);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menjalankan aksi');
    } finally {
      setBusy(false);
    }
  };

  const drawerContent = (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex justify-end bg-[#040B16]/75 backdrop-blur-xs"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside
        className="relative w-full max-w-2xl bg-[#0E2242] text-slate-100 h-[100dvh] max-h-[100dvh] border-l border-[#1E3A63] flex flex-col z-10 shadow-2xl"
        aria-label={`Manage ${device.id}`}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#0B1B36] border-b border-[#1E3A63] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span className="font-mono font-semibold text-[#E7C675]">{device.id}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-full text-slate-300">{groupName}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-full">{device.location}</span>
            </div>
            <h2 className="font-display text-base sm:text-lg font-bold text-white mt-0.5 truncate">
              {device.name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              {device.status === 'online' ? (
                <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  {t.status.online}
                </span>
              ) : device.status === 'warning' ? (
                <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {t.status.warning} ({device.statusReason})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-red-300 font-medium">
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  {t.status.offline}
                </span>
              )}
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-slate-300">
                {device.lockPolicy.settingsLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
                    {t.status.locked}
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    {t.status.unlocked}
                  </>
                )}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-white rounded-lg hover:bg-[#132B52] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 pt-3 bg-[#0B1B36]/60 border-b border-[#1E3A63] flex items-center gap-4 sm:gap-6 overflow-x-auto shrink-0">
          {(
            [
              { id: 'telemetry', label: t.drawer.tabTelemetry },
              { id: 'network', label: t.drawer.tabNetwork },
              { id: 'apps', label: `${t.drawer.tabApps} (${device.installedApps.length})` },
              { id: 'lock', label: t.drawer.tabLock },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'border-[#D4A853] text-white'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-8 space-y-5">
          {feedback && (
            <div className="px-3.5 py-2.5 bg-emerald-500/15 border border-emerald-400/35 rounded-xl text-xs font-medium text-emerald-200">
              {feedback}
            </div>
          )}

          {activeTab === 'telemetry' && (
            <>
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">
                  {t.drawer.livePreview}
                </div>
                <div className="bg-[#071122] text-white rounded-xl p-5 border border-[#1E3A63]">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                    <span>{device.activeDashboard.sourceApiName}</span>
                    <span>
                      Sync{' '}
                      {new Date(device.activeDashboard.lastSyncedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="mt-3 font-display text-base font-semibold text-white">
                    {device.activeDashboard.title}
                  </div>
                  <div className="mt-4 pt-4 border-t border-[#1E3A63] flex items-baseline justify-between">
                    <div>
                      <div className="text-xs text-slate-300">
                        {device.activeDashboard.kpiPrimaryLabel}
                      </div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-white mt-0.5">
                        {device.network.connected
                          ? device.activeDashboard.kpiPrimaryValue
                          : 'NO SIGNAL'}
                      </div>
                    </div>
                    <div className="text-xs font-mono text-[#E7C675] tabular-nums">
                      {device.network.connected ? device.activeDashboard.kpiDelta : 'Offline'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-[#132B52] border border-[#254578] rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 text-slate-400" />
                      {t.drawer.ramUsage}
                    </span>
                    <span className="font-mono font-semibold text-white tabular-nums">
                      {device.memoryStorage.ramPercent}%
                    </span>
                  </div>
                  <div className="mt-2.5 w-full h-2 bg-[#071122] rounded-sm overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        device.memoryStorage.ramPercent >= 88 ? 'bg-amber-400' : 'bg-sky-400'
                      }`}
                      style={{ width: `${device.memoryStorage.ramPercent}%` }}
                    />
                  </div>
                  <div className="mt-2 font-mono text-xs text-slate-400 tabular-nums">
                    {device.memoryStorage.ramUsedMb} MB / {device.memoryStorage.ramTotalMb} MB
                  </div>
                </div>

                <div className="bg-[#132B52] border border-[#254578] rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                      {t.drawer.storageUsage}
                    </span>
                    <span className="font-mono font-semibold text-white tabular-nums">
                      {device.memoryStorage.storagePercent}%
                    </span>
                  </div>
                  <div className="mt-2.5 w-full h-2 bg-[#071122] rounded-sm overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        device.memoryStorage.storagePercent >= 88 ? 'bg-amber-400' : 'bg-[#D4A853]'
                      }`}
                      style={{ width: `${device.memoryStorage.storagePercent}%` }}
                    />
                  </div>
                  <div className="mt-2 font-mono text-xs text-slate-400 tabular-nums">
                    {device.memoryStorage.storageUsedGb} GB / {device.memoryStorage.storageTotalGb} GB ·{' '}
                    {t.drawer.cacheLabel}: {device.memoryStorage.cacheMb} MB
                  </div>
                </div>
              </div>

              <div className="bg-[#0B1B36] border border-[#1E3A63] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-white">{t.drawer.hardwareInfo}</div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditId(device.id);
                      setEditName(device.name);
                      setEditLocation(device.location);
                      setEditFloor(device.floor);
                      setEditGroupId(device.groupId);
                      setEditModel(device.model);
                      setEditIp(device.network.ipAddress);
                      setEditingInfo(!editingInfo);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#E7C675] bg-[#D4A853]/15 border border-[#D4A853]/35 rounded-lg hover:bg-[#D4A853]/25 transition-colors"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>{editingInfo ? 'Batal' : 'Edit Nomor Urut, Kamar & Info TV'}</span>
                  </button>
                </div>

                {editingInfo ? (
                  <form
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      runAction('Nomor urut, kamar & info TV diperbarui', async () => {
                        await onUpdateDevice(device.id, {
                          newId: editId.trim().toUpperCase(),
                          name: editName.trim(),
                          location: editLocation.trim(),
                          floor: editFloor.trim(),
                          groupId: editGroupId,
                          model: editModel.trim(),
                          ipAddress: editIp.trim(),
                        });
                        setEditingInfo(false);
                      });
                    }}
                  >
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Nomor Urut / ID TV
                      </label>
                      <input
                        type="text"
                        required
                        value={editId}
                        onChange={(e) => setEditId(e.target.value)}
                        placeholder="TV-001"
                        className="w-full px-2.5 py-1.5 text-xs font-mono uppercase text-white placeholder-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Nomor / Nama Kamar
                      </label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs text-white placeholder-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Lantai
                      </label>
                      <input
                        type="text"
                        value={editFloor}
                        onChange={(e) => setEditFloor(e.target.value)}
                        placeholder="L3 / L5 / L6 / L7"
                        className="w-full px-2.5 py-1.5 text-xs font-mono text-white placeholder-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Lokasi / View
                      </label>
                      <input
                        type="text"
                        value={editLocation}
                        onChange={(e) => setEditLocation(e.target.value)}
                        placeholder="L3 · Pool Access"
                        className="w-full px-2.5 py-1.5 text-xs text-white placeholder-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        IP TV (VLAN)
                      </label>
                      <input
                        type="text"
                        value={editIp}
                        onChange={(e) => setEditIp(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono text-white placeholder-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        {t.fleet.colGroup}
                      </label>
                      <select
                        value={editGroupId}
                        onChange={(e) => setEditGroupId(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs text-white bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                      >
                        {groups.map((g) => (
                          <option key={g.id} value={g.id} className="bg-[#0E2242] text-slate-100">
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Model TV
                      </label>
                      <input
                        type="text"
                        value={editModel}
                        onChange={(e) => setEditModel(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs text-white placeholder-slate-400 bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingInfo(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768]"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-1.5 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-lg hover:bg-[#E2BA6A] disabled:opacity-50"
                      >
                        Simpan Perubahan
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-4 text-xs">
                      <div className="min-w-0 truncate">
                        <span className="text-slate-400">Model:</span>{' '}
                        <span className="font-medium text-slate-100">{device.model}</span>
                      </div>
                      <div className="min-w-0 truncate">
                        <span className="text-slate-400">OS:</span>{' '}
                        <span className="font-medium text-slate-100">{device.osVersion}</span>
                      </div>
                      <div className="min-w-0 truncate">
                        <span className="text-slate-400">Serial:</span>{' '}
                        <span className="font-mono text-slate-100">{device.serialNumber}</span>
                      </div>
                      <div className="min-w-0 truncate">
                        <span className="text-slate-400">Temp / Uptime:</span>{' '}
                        <span className="font-mono text-slate-100 tabular-nums">
                          {device.temperatureC}°C · {device.uptimeHours}h
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#1E3A63] space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <label
                          htmlFor="drawer-group-assign"
                          className="text-xs font-medium text-slate-300"
                        >
                          {t.fleet.colGroup}
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            id="drawer-group-assign"
                            value={device.groupId}
                            disabled={busy}
                            onChange={(e) =>
                              runAction('Screen group updated', () =>
                                onAssignGroup(device.id, e.target.value)
                              )
                            }
                            className="w-full sm:w-auto max-w-full px-2.5 py-1.5 text-xs text-white bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                          >
                            {groups.map((g) => (
                              <option key={g.id} value={g.id} className="bg-[#0E2242] text-slate-100">
                                {g.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => setShowNewGroup((v) => !v)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-[#E7C675] bg-[#132B52] border border-[#D4A853]/40 hover:bg-[#193768] rounded-lg whitespace-nowrap cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            Group Baru
                          </button>
                        </div>
                      </div>
                      {showNewGroup && (
                        <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-[#071122] border border-[#254578]">
                          <input
                            type="text"
                            value={newGroupName}
                            onChange={(e) => setNewGroupName(e.target.value)}
                            placeholder="Nama daerah / group baru"
                            className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg"
                          />
                          <input
                            type="text"
                            value={newGroupZone}
                            onChange={(e) => setNewGroupZone(e.target.value)}
                            placeholder="Lantai / Area"
                            className="flex-1 min-w-[120px] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg"
                          />
                          <button
                            type="button"
                            disabled={busy || !newGroupName.trim()}
                            onClick={() =>
                              runAction('Group baru dibuat & dipilih', async () => {
                                const created = await onCreateGroup({
                                  name: newGroupName.trim(),
                                  floorZone: newGroupZone.trim() || newGroupName.trim(),
                                  description: '',
                                  defaultSsid: 'Smart',
                                  defaultDashboardTitle: 'Guest Room Info & Kiosk TV',
                                  enforceSettingsLock: true,
                                });
                                await onAssignGroup(device.id, created.id);
                                setNewGroupName('');
                                setNewGroupZone('');
                                setShowNewGroup(false);
                              })
                            }
                            className="px-3 py-1.5 text-xs font-bold text-[#081428] bg-[#D4A853] hover:bg-[#E2BA6A] rounded-lg disabled:opacity-50 cursor-pointer"
                          >
                            Simpan
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="bg-[#0B1B36] border border-[#1E3A63] rounded-xl p-4">
                <div className="text-xs font-semibold text-white mb-3">
                  {t.drawer.remoteActions}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(t.drawer.refreshDashboard, () =>
                        onDeviceAction(device.id, 'refresh_dashboard')
                      )
                    }
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-xl hover:bg-[#193768] transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {t.drawer.refreshDashboard}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(t.drawer.clearCache, () => onDeviceAction(device.id, 'clear_cache'))
                    }
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-xl hover:bg-[#193768] transition-colors"
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    {t.drawer.clearCache}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(t.drawer.checkoutReset, () => onCheckoutReset(device.id))
                    }
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-[#E7C675] bg-[#D4A853]/15 border border-[#D4A853]/35 rounded-xl hover:bg-[#D4A853]/25 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5 text-[#E7C675]" />
                    {t.drawer.checkoutReset}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(t.drawer.rebootTv, () => onDeviceAction(device.id, 'reboot'))
                    }
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] transition-colors"
                  >
                    <Power className="w-3.5 h-3.5" />
                    {t.drawer.rebootTv}
                  </button>
                  {device.status !== 'offline' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(t.drawer.simulateFault, () =>
                          onDeviceAction(device.id, 'simulate_fault')
                        )
                      }
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-red-200 bg-red-500/15 border border-red-400/35 rounded-xl hover:bg-red-500/25 transition-colors"
                    >
                      <WifiOff className="w-3.5 h-3.5" />
                      {t.drawer.simulateFault}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(t.drawer.restoreOnline, () =>
                          onDeviceAction(device.id, 'restore_online')
                        )
                      }
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-emerald-200 bg-emerald-500/15 border border-emerald-400/35 rounded-xl hover:bg-emerald-500/25 transition-colors"
                    >
                      <Wifi className="w-3.5 h-3.5" />
                      {t.drawer.restoreOnline}
                    </button>
                  )}
                  {confirmDelete ? (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-red-500/20 border border-red-400/50">
                      <span className="text-xs font-semibold text-red-100">
                        Hapus TV ini?
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          runAction('TV dihapus', async () => {
                            await onDeleteDevice(device.id);
                            setConfirmDelete(false);
                          })
                        }
                        className="min-h-[30px] px-2.5 py-1 text-xs font-bold bg-red-600 hover:bg-red-500 text-white rounded-lg cursor-pointer"
                      >
                        Ya, Hapus
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDelete(false)}
                        className="min-h-[30px] px-2.5 py-1 text-xs font-medium bg-[#132B52] hover:bg-[#193768] text-slate-200 rounded-lg cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-red-100 bg-red-600/80 border border-red-400/40 rounded-xl hover:bg-red-600 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus TV</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {activeTab === 'network' && (() => {
            const signalPct = device.network.connected ? device.network.signalPercent : 0;
            const rssi = device.network.rssiDbm;
            const signalQuality = !device.network.connected
              ? { label: 'Terputus', barClass: 'bg-red-500', textClass: 'text-red-300' }
              : rssi >= -60
                ? { label: 'Sangat Baik', barClass: 'bg-emerald-400', textClass: 'text-emerald-300' }
                : rssi >= -70
                  ? { label: 'Baik', barClass: 'bg-sky-400', textClass: 'text-sky-300' }
                  : rssi >= -80
                    ? { label: 'Cukup', barClass: 'bg-amber-400', textClass: 'text-amber-300' }
                    : { label: 'Lemah', barClass: 'bg-red-400', textClass: 'text-red-300' };

            return (
              <>
                <div className="bg-[#0B1B36] border border-[#1E3A63] rounded-xl p-4 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-slate-400">
                        Terhubung ke Jaringan
                      </div>
                      <div className="mt-1 flex items-center gap-2 min-w-0">
                        {device.network.connected ? (
                          <Wifi className={`w-4 h-4 shrink-0 ${signalQuality.textClass}`} />
                        ) : (
                          <WifiOff className="w-4 h-4 shrink-0 text-red-400" />
                        )}
                        <span className="font-mono text-base sm:text-lg font-bold text-white truncate">
                          {device.network.connected ? device.network.ssid : 'Tidak Terhubung'}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono text-xs text-slate-400 shrink-0 text-right">
                      {device.network.interfaceType}
                    </span>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-[#1E3A63]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{t.drawer.signalStrength}</span>
                      <span className={`font-semibold ${signalQuality.textClass}`}>
                        {signalQuality.label} ·{' '}
                        <span className="font-mono tabular-nums text-white">
                          {signalPct}%
                        </span>{' '}
                        <span className="font-mono tabular-nums text-slate-400">
                          ({device.network.connected ? `${rssi} dBm` : '—'})
                        </span>
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-[#071122] rounded-sm overflow-hidden">
                      <div
                        className={`h-full transition-all ${signalQuality.barClass}`}
                        style={{ width: `${Math.max(0, Math.min(100, signalPct))}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-[#1E3A63]">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400 truncate">{t.drawer.linkSpeed}</div>
                      <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-white mt-0.5">
                        {device.network.linkSpeedMbps} Mbps
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400 truncate">{t.drawer.latency}</div>
                      <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-white mt-0.5">
                        {device.network.latencyMs} ms
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400 truncate">Packet Loss</div>
                      <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-white mt-0.5">
                        {device.network.packetLossPercent}%
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#1E3A63] grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono text-slate-300">
                    <div className="truncate">IP: {device.network.ipAddress}</div>
                    <div className="truncate">MAC: {device.network.macAddress}</div>
                    <div className="truncate">GW: {device.network.gateway}</div>
                    <div className="truncate">Sec: {device.network.security}</div>
                  </div>
                </div>

                <div className="bg-[#0B1B36] border border-[#1E3A63] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {device.lockPolicy.blockWifiChange ? (
                      <Lock className="w-4 h-4 text-[#E7C675] shrink-0 mt-0.5" />
                    ) : (
                      <Unlock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">
                        {device.lockPolicy.blockWifiChange
                          ? 'Perubahan Wi-Fi Dikunci'
                          : 'Perubahan Wi-Fi Tidak Dikunci'}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {device.lockPolicy.blockWifiChange
                          ? `TV tidak dapat dipindahkan ke Wi-Fi lain selain "${device.network.ssid}".`
                          : 'Aktifkan kunci Wi-Fi di tab Kunci Pengaturan untuk mencegah pergantian jaringan di perangkat.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('lock')}
                    className="min-h-[34px] px-3 py-1.5 text-xs font-semibold text-[#E7C675] bg-[#132B52] border border-[#254578] hover:bg-[#193768] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Atur Kunci
                  </button>
                </div>
              </>
            );
          })()}

          {activeTab === 'apps' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {t.drawer.installedAppsTitle}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">{t.drawer.installedAppsSub}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(t.drawer.checkoutReset, () => onCheckoutReset(device.id))
                  }
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] whitespace-nowrap shrink-0 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t.drawer.checkoutReset}
                </button>
              </div>

              <div className="bg-[#0B1B36] border border-[#1E3A63] rounded-xl divide-y divide-[#1E3A63]">
                {device.installedApps.map((app) => {
                  const lowerPkg = app.packageName.toLowerCase();
                  const excludedFromLogout =
                    lowerPkg.includes('youtube') || lowerPkg.includes('spotify');
                  return (
                    <div
                      key={app.packageName}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <AppWindow className="w-4 h-4 text-slate-400 shrink-0" />
                          <span className="text-sm font-medium text-white truncate">
                            {app.name}
                          </span>
                          {app.category === 'unauthorized' && (
                            <span className="text-[11px] font-semibold text-red-300">
                              · {t.drawer.unauthorizedTag}
                            </span>
                          )}
                          {app.hasUserAccountData && !excludedFromLogout && (
                            <span className="text-[11px] font-medium text-amber-300">
                              · Account Data ({app.dataSizeMb ?? 48} MB)
                            </span>
                          )}
                          {excludedFromLogout && (
                            <span className="text-[11px] font-medium text-slate-400">
                              · {t.drawer.excludedLogout}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums truncate">
                          {app.packageName} · v{app.version} · {app.sizeMb} MB
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {(app.removable || app.category === 'media') && !excludedFromLogout && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                `Cleared data & logged out ${app.name} (pm clear)`,
                                () => onClearAppData(device.id, app.packageName)
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768] whitespace-nowrap transition-colors"
                          >
                            <Eraser className="w-3.5 h-3.5" />
                            {t.drawer.clearDataLogout}
                          </button>
                        )}
                        {app.removable ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runAction(`Uninstalled ${app.name}`, () =>
                                onUninstallApp(device.id, app.packageName)
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-200 bg-red-500/15 border border-red-400/35 rounded-lg hover:bg-red-500/25 whitespace-nowrap transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {t.drawer.uninstall}
                          </button>
                        ) : (
                          <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                            {t.drawer.protectedApp}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'lock' && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                runAction(t.drawer.saveLockPolicy, () =>
                  onUpdateLockPolicy(device.id, lockDraft)
                );
              }}
            >
              <div className="bg-[#0B1B36] border border-[#1E3A63] rounded-xl p-4 space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#E7C675] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">{t.drawer.lockTitle}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{t.drawer.lockDesc}</p>
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 bg-[#132B52] border border-[#254578] rounded-xl cursor-pointer">
                  <span className="text-xs font-semibold text-white">{t.drawer.masterLock}</span>
                  <input
                    type="checkbox"
                    checked={lockDraft.settingsLocked}
                    onChange={(e) => {
                      const val = e.target.checked;
                      setLockDraft({
                        ...lockDraft,
                        settingsLocked: val,
                        blockSystemSettings: val,
                        blockPlayStore: val,
                        blockWifiChange: val,
                        blockAppInstall: val,
                        blockUsbDebug: val,
                      });
                    }}
                    className="h-4 w-4 rounded border-[#254578] accent-[#D4A853] focus:ring-[#D4A853]"
                  />
                </label>

                <div className="divide-y divide-[#1E3A63] border border-[#1E3A63] rounded-xl overflow-hidden">
                  {(
                    [
                      { key: 'blockSystemSettings', label: t.drawer.blockSystemSettings },
                      { key: 'blockPlayStore', label: t.drawer.blockPlayStore },
                      { key: 'blockWifiChange', label: t.drawer.blockWifiChange },
                      { key: 'blockAppInstall', label: t.drawer.blockAppInstall },
                      { key: 'blockUsbDebug', label: t.drawer.blockUsbDebug },
                      { key: 'blockVolumeAndInput', label: t.drawer.blockVolumeInput },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs text-slate-200 cursor-pointer hover:bg-[#132B52]/70 transition-colors"
                    >
                      <div className="min-w-0">
                        <div>{item.label}</div>
                        {item.key === 'blockWifiChange' && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Mengunci perpindahan Wi-Fi dari server maupun di TV (mode Device Owner mengunci menu Wi-Fi langsung; mode ADB Lokal mengunci menu Pengaturan TV).
                          </div>
                        )}
                      </div>
                      <input
                        type="checkbox"
                        checked={lockDraft[item.key]}
                        onChange={(e) =>
                          setLockDraft({ ...lockDraft, [item.key]: e.target.checked })
                        }
                        className="h-4 w-4 mt-0.5 shrink-0 rounded border-[#254578] accent-[#D4A853] focus:ring-[#D4A853]"
                      />
                    </label>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
                  <div className="w-full sm:w-auto">
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {t.drawer.adminPin}
                    </label>
                    <input
                      type="text"
                      maxLength={8}
                      value={lockDraft.adminPin}
                      onChange={(e) => setLockDraft({ ...lockDraft, adminPin: e.target.value })}
                      className="w-full sm:w-36 px-3 py-2 text-sm font-mono text-white bg-[#132B52] border border-[#254578] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full sm:w-auto min-h-[42px] px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] disabled:opacity-50 transition-colors"
                  >
                    {t.drawer.saveLockPolicy}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </aside>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(drawerContent, document.body)
    : drawerContent;
}
