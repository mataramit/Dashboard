import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Unlock,
  WifiOff,
  X,
} from 'lucide-react';
import type { TranslationDict } from '../../i18n/translations';
import type { DeviceStatus, ScreenGroup, TVDevice } from '../../types/fleet';

interface FleetTableViewProps {
  devices: TVDevice[];
  groups: ScreenGroup[];
  t: TranslationDict;
  initialGroupFilter?: string;
  onSelectDevice: (deviceId: string) => void;
  onUpdateDevice: (
    deviceId: string,
    payload: {
      newId?: string;
      name?: string;
      location?: string;
      floor?: string;
      groupId?: string;
      ipAddress?: string;
    }
  ) => Promise<void>;
  onBulkLock: (deviceIds: string[], locked: boolean) => Promise<void>;
  onBulkUninstall: (deviceIds: string[], packageName: string) => Promise<void>;
  onBulkClearData: (deviceIds: string[], packageName: string) => Promise<void>;
  onBulkCheckoutReset: (deviceIds: string[]) => Promise<void>;
  onBulkReboot: (deviceIds: string[]) => Promise<void>;
  onBulkAssignGroup: (deviceIds: string[], groupId: string) => Promise<void>;
  onDeleteDevice: (deviceId: string) => Promise<void>;
  onBulkDelete: (deviceIds: string[]) => Promise<void>;
  onCreateGroup: (payload: Omit<ScreenGroup, 'id' | 'createdAt'>) => Promise<ScreenGroup>;
}

type QuickFilter = 'none' | 'weak_signal' | 'high_memory' | 'unlocked' | 'unauthorized_apps';

export function FleetTableView({
  devices,
  groups,
  t,
  initialGroupFilter = 'all',
  onSelectDevice,
  onUpdateDevice,
  onBulkLock,
  onBulkUninstall,
  onBulkClearData,
  onBulkCheckoutReset,
  onBulkReboot,
  onBulkAssignGroup,
  onDeleteDevice,
  onBulkDelete,
  onCreateGroup,
}: FleetTableViewProps) {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState(initialGroupFilter);
  const [statusFilter, setStatusFilter] = useState<'all' | DeviceStatus>('all');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('none');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editId, setEditId] = useState('');
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editFloor, setEditFloor] = useState('');
  const [editGroupId, setEditGroupId] = useState('');
  const [editIp, setEditIp] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const [bulkModal, setBulkModal] = useState<'uninstall' | 'clear_data' | 'group' | null>(
    null
  );
  const [bulkPkg, setBulkPkg] = useState('com.netflix.ninja');
  const [bulkClearPkg, setBulkClearPkg] = useState('com.netflix.ninja');
  const [bulkGroupId, setBulkGroupId] = useState(groups[0]?.id ?? 'grp-l3-pool-access');
  const [showQuickGroup, setShowQuickGroup] = useState(false);
  const [quickGroupName, setQuickGroupName] = useState('');
  const [quickGroupZone, setQuickGroupZone] = useState('');
  const [busy, setBusy] = useState(false);

  const handleQuickCreateGroup = async () => {
    const clean = quickGroupName.trim();
    if (!clean) return;
    setBusy(true);
    try {
      const created = await onCreateGroup({
        name: clean,
        floorZone: quickGroupZone.trim() || clean,
        description: '',
        defaultSsid: 'Smart',
        defaultDashboardTitle: 'Guest Room Info & Kiosk TV',
        enforceSettingsLock: true,
      });
      setBulkGroupId(created.id);
      if (editingId) setEditGroupId(created.id);
      setQuickGroupName('');
      setQuickGroupZone('');
      setShowQuickGroup(false);
    } finally {
      setBusy(false);
    }
  };

  const startEditingRow = (dev: TVDevice) => {
    setEditingId(dev.id);
    setEditId(dev.id);
    setEditName(dev.name);
    setEditLocation(dev.location);
    setEditFloor(dev.floor);
    setEditGroupId(dev.groupId);
    setEditIp(dev.network.ipAddress);
    setEditError(null);
  };

  const saveRowEdit = async () => {
    if (!editingId || !editName.trim() || !editId.trim()) return;
    setBusy(true);
    setEditError(null);
    try {
      const normalizedId = editId.trim().toUpperCase();
      await onUpdateDevice(editingId, {
        newId: normalizedId,
        name: editName.trim(),
        location: editLocation.trim(),
        floor: editFloor.trim(),
        groupId: editGroupId,
        ipAddress: editIp.trim(),
      });
      if (normalizedId !== editingId) {
        setSelectedIds((prev) => prev.map((x) => (x === editingId ? normalizedId : x)));
      }
      setEditingId(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal memperbarui ID/info TV');
    } finally {
      setBusy(false);
    }
  };

  const groupMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of groups) map.set(g.id, g.name);
    return map;
  }, [groups]);

  const removablePackages = useMemo(() => {
    const pkgMap = new Map<
      string,
      { packageName: string; name: string; count: number; category: string }
    >();
    for (const dev of devices) {
      for (const app of dev.installedApps) {
        if (!app.removable) continue;
        const curr = pkgMap.get(app.packageName);
        if (curr) curr.count++;
        else
          pkgMap.set(app.packageName, {
            packageName: app.packageName,
            name: app.name,
            count: 1,
            category: app.category,
          });
      }
    }
    return Array.from(pkgMap.values()).sort((a, b) => b.count - a.count);
  }, [devices]);

  const clearablePackages = useMemo(() => {
    const pkgMap = new Map<
      string,
      { packageName: string; name: string; count: number; hasUserAccountData: boolean }
    >();
    for (const dev of devices) {
      for (const app of dev.installedApps) {
        const lower = app.packageName.toLowerCase();
        if (
          app.packageName === 'com.displaygrid.kiosk' ||
          lower.includes('youtube') ||
          lower.includes('spotify')
        ) {
          continue;
        }
        const curr = pkgMap.get(app.packageName);
        if (curr) {
          curr.count++;
          curr.hasUserAccountData = curr.hasUserAccountData || Boolean(app.hasUserAccountData);
        } else {
          pkgMap.set(app.packageName, {
            packageName: app.packageName,
            name: app.name,
            count: 1,
            hasUserAccountData: Boolean(app.hasUserAccountData),
          });
        }
      }
    }
    return Array.from(pkgMap.values()).sort((a, b) => {
      if (a.hasUserAccountData !== b.hasUserAccountData) return a.hasUserAccountData ? -1 : 1;
      return b.count - a.count;
    });
  }, [devices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d) => {
      if (groupFilter !== 'all' && d.groupId !== groupFilter) return false;
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (
        quickFilter === 'weak_signal' &&
        (d.network.connected ? d.network.rssiDbm >= -75 : false)
      )
        return false;
      if (
        quickFilter === 'high_memory' &&
        d.memoryStorage.ramPercent < 85 &&
        d.memoryStorage.storagePercent < 85
      )
        return false;
      if (quickFilter === 'unlocked' && d.lockPolicy.settingsLocked) return false;
      if (
        quickFilter === 'unauthorized_apps' &&
        !d.installedApps.some((a) => a.category === 'unauthorized')
      )
        return false;
      if (!q) return true;
      return (
        d.id.toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        d.location.toLowerCase().includes(q) ||
        d.network.ipAddress.toLowerCase().includes(q) ||
        d.network.ssid.toLowerCase().includes(q) ||
        d.activeDashboard.title.toLowerCase().includes(q)
      );
    });
  }, [devices, search, groupFilter, statusFilter, quickFilter]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((d) => selectedIds.includes(d.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      const setFiltered = new Set(filtered.map((d) => d.id));
      setSelectedIds((prev) => prev.filter((id) => !setFiltered.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filtered.map((d) => d.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const resetAllFilters = () => {
    setSearch('');
    setGroupFilter('all');
    setStatusFilter('all');
    setQuickFilter('none');
  };

  const runBulk = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      setBulkModal(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.fleet.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
            />
          </div>

          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="w-full lg:w-auto max-w-full px-3 py-2 text-sm text-white bg-[#132B52] border border-[#254578] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
          >
            <option value="all" className="bg-[#0E2242] text-slate-100">
              {t.fleet.allGroups} ({devices.length})
            </option>
            {groups.map((g) => (
              <option key={g.id} value={g.id} className="bg-[#0E2242] text-slate-100">
                {g.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | DeviceStatus)}
            className="w-full lg:w-auto max-w-full px-3 py-2 text-sm text-white bg-[#132B52] border border-[#254578] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
          >
            <option value="all" className="bg-[#0E2242] text-slate-100">{t.fleet.allStatuses}</option>
            <option value="online" className="bg-[#0E2242] text-slate-100">{t.status.online}</option>
            <option value="warning" className="bg-[#0E2242] text-slate-100">{t.status.warning}</option>
            <option value="offline" className="bg-[#0E2242] text-slate-100">{t.status.offline}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#071122] border border-[#1E3A63] rounded-xl">
            {(
              [
                { id: 'none', label: `${t.overview.filterAll} (${devices.length})` },
                { id: 'weak_signal', label: t.fleet.filterWeakSignal },
                { id: 'high_memory', label: t.fleet.filterHighMemory },
                { id: 'unlocked', label: t.fleet.filterUnlocked },
                { id: 'unauthorized_apps', label: t.fleet.filterUnauthorizedApps },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setQuickFilter(btn.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  quickFilter === btn.id
                    ? 'bg-[#D4A853] text-[#081428] font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {filtered.length} / {devices.length}
          </span>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-[#071122] border border-[#D4A853]/45 text-white rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-medium font-mono tabular-nums text-[#E7C675]">
            {selectedIds.length} {t.fleet.selectedCount}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => runBulk(() => onBulkLock(selectedIds, true))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#132B52] border border-[#254578] hover:bg-[#193768] rounded-lg whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 text-[#E7C675]" />
              {t.fleet.bulkLock}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runBulk(() => onBulkLock(selectedIds, false))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#132B52] border border-[#254578] hover:bg-[#193768] rounded-lg whitespace-nowrap"
            >
              <Unlock className="w-3.5 h-3.5" />
              {t.fleet.bulkUnlock}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setBulkModal('clear_data')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-600 hover:bg-amber-500 rounded-lg whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t.fleet.bulkClearData}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runBulk(() => onBulkCheckoutReset(selectedIds))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-700 hover:bg-emerald-600 rounded-lg whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.fleet.bulkCheckoutReset}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setBulkModal('uninstall')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-red-600 hover:bg-red-500 rounded-lg whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t.fleet.bulkUninstall}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setBulkModal('group')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#132B52] border border-[#254578] hover:bg-[#193768] rounded-lg whitespace-nowrap"
            >
              {t.fleet.bulkGroup}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runBulk(() => onBulkReboot(selectedIds))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#132B52] border border-[#254578] hover:bg-[#193768] rounded-lg whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t.fleet.bulkReboot}
            </button>
            {confirmBulkDelete ? (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-500/20 border border-red-400/50">
                <span className="text-[11px] font-semibold text-red-100 whitespace-nowrap">
                  Hapus {selectedIds.length} TV?
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await runBulk(() => onBulkDelete(selectedIds));
                    setConfirmBulkDelete(false);
                  }}
                  className="px-2 py-0.5 text-[11px] font-bold bg-red-600 hover:bg-red-500 text-white rounded cursor-pointer"
                >
                  Ya
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmBulkDelete(false)}
                  className="px-2 py-0.5 text-[11px] font-medium bg-[#132B52] hover:bg-[#193768] text-slate-200 rounded cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmBulkDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-red-600/80 border border-red-400/50 hover:bg-red-600 text-white rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus TV
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bulk Action Inline Modal */}
      {bulkModal && (
        <div className="bg-[#0E2242] border border-[#D4A853] rounded-2xl p-4 flex flex-col md:flex-row items-stretch md:items-end justify-between gap-4">
          {bulkModal === 'clear_data' && (
            <div className="flex flex-wrap items-end gap-3 flex-1 min-w-0">
              <div className="w-full sm:w-auto min-w-0 max-w-full">
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t.fleet.bulkClearData}
                </label>
                <select
                  value={bulkClearPkg}
                  onChange={(e) => setBulkClearPkg(e.target.value)}
                  className="w-full max-w-full px-3 py-1.5 text-sm text-white bg-[#132B52] border border-[#254578] rounded-lg"
                >
                  {clearablePackages.map((p) => (
                    <option key={p.packageName} value={p.packageName} className="bg-[#0E2242] text-slate-100">
                      {p.name} ({p.packageName} · {p.count} TVs)
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => runBulk(() => onBulkClearData(selectedIds, bulkClearPkg))}
                className="w-full sm:w-auto min-h-[38px] px-4 py-1.5 text-sm font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700 whitespace-nowrap"
              >
                {t.drawer.clearDataLogout}
              </button>
            </div>
          )}

          {bulkModal === 'uninstall' && (
            <div className="flex flex-wrap items-end gap-3 flex-1 min-w-0">
              <div className="w-full sm:w-auto min-w-0 max-w-full">
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t.fleet.colApps}
                </label>
                <select
                  value={bulkPkg}
                  onChange={(e) => setBulkPkg(e.target.value)}
                  className="w-full max-w-full px-3 py-1.5 text-sm text-white bg-[#132B52] border border-[#254578] rounded-lg"
                >
                  {removablePackages.map((p) => (
                    <option key={p.packageName} value={p.packageName} className="bg-[#0E2242] text-slate-100">
                      {p.name} ({p.packageName} · {p.count} TVs)
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => runBulk(() => onBulkUninstall(selectedIds, bulkPkg))}
                className="w-full sm:w-auto min-h-[38px] px-4 py-1.5 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                {t.drawer.uninstall}
              </button>
            </div>
          )}

          {bulkModal === 'group' && (
            <div className="flex flex-col gap-3 flex-1 min-w-0">
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-full sm:w-auto min-w-0 max-w-full">
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {t.fleet.colGroup}
                  </label>
                  <select
                    value={bulkGroupId}
                    onChange={(e) => setBulkGroupId(e.target.value)}
                    className="w-full max-w-full px-3 py-1.5 text-sm text-white bg-[#132B52] border border-[#254578] rounded-lg"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id} className="bg-[#0E2242] text-slate-100">
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickGroup((v) => !v)}
                  className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[#E7C675] bg-[#132B52] border border-[#D4A853]/40 hover:bg-[#193768] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Daerah / Group Baru
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runBulk(() => onBulkAssignGroup(selectedIds, bulkGroupId))}
                  className="w-full sm:w-auto min-h-[38px] px-4 py-1.5 text-sm font-bold text-[#081428] bg-[#D4A853] rounded-lg hover:bg-[#E2BA6A]"
                >
                  {t.fleet.bulkGroup}
                </button>
              </div>
              {showQuickGroup && (
                <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#0B1B36] border border-[#254578]">
                  <input
                    type="text"
                    value={quickGroupName}
                    onChange={(e) => setQuickGroupName(e.target.value)}
                    placeholder="Nama group/daerah (mis. Ballroom)"
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg"
                  />
                  <input
                    type="text"
                    value={quickGroupZone}
                    onChange={(e) => setQuickGroupZone(e.target.value)}
                    placeholder="Area/Lantai (mis. Lantai 2)"
                    className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg"
                  />
                  <button
                    type="button"
                    disabled={busy || !quickGroupName.trim()}
                    onClick={() => void handleQuickCreateGroup()}
                    className="min-h-[32px] px-3 py-1 text-xs font-bold text-[#081428] bg-[#D4A853] hover:bg-[#E2BA6A] rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    Simpan Group
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setBulkModal(null)}
            className="self-end md:self-auto min-h-[36px] px-2 text-xs font-medium text-slate-300 hover:text-white shrink-0"
          >
            Batal
          </button>
        </div>
      )}

      {/* High-Density Device Data Table */}
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center px-6">
            <p className="text-sm font-semibold text-white">{t.fleet.emptyTitle}</p>
            <p className="text-xs text-slate-400 mt-1">{t.fleet.emptyDesc}</p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-4 px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A]"
            >
              {t.fleet.resetFilters}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E3A63] bg-[#071122] text-[11px] font-semibold text-slate-400">
                  <th className="py-2.5 pl-4 pr-2 w-9">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAll}
                      aria-label="Select all visible TVs"
                      className="rounded border-[#254578] accent-[#D4A853]"
                    />
                  </th>
                  <th className="py-2.5 px-3">{t.fleet.colDevice}</th>
                  <th className="py-2.5 px-3">{t.fleet.colGroup}</th>
                  <th className="py-2.5 px-3">{t.fleet.colDashboard}</th>
                  <th className="py-2.5 px-3">{t.fleet.colNetwork}</th>
                  <th className="py-2.5 px-3">{t.fleet.colMemory}</th>
                  <th className="py-2.5 px-3 text-right">{t.fleet.colApps}</th>
                  <th className="py-2.5 px-3">{t.fleet.colLock}</th>
                  <th className="py-2.5 px-3">{t.fleet.colStatus}</th>
                  <th className="py-2.5 px-3 pr-4 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63] text-xs">
                {filtered.map((dev) => {
                  const hasUnauth = dev.installedApps.some((a) => a.category === 'unauthorized');
                  const isChecked = selectedIds.includes(dev.id);
                  const isEditing = editingId === dev.id;
                  return (
                    <tr
                      key={dev.id}
                      className={`transition-colors ${
                        isEditing ? 'bg-[#193768]' : 'hover:bg-[#132B52] cursor-pointer'
                      }`}
                      onClick={() => {
                        if (!isEditing) onSelectDevice(dev.id);
                      }}
                    >
                      <td
                        className="py-2.5 pl-4 pr-2"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleRow(dev.id);
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          aria-label={`Select ${dev.id}`}
                          className="rounded border-[#254578] accent-[#D4A853]"
                        />
                      </td>
                      <td
                        className="py-2.5 px-3 whitespace-nowrap"
                        onClick={(e) => isEditing && e.stopPropagation()}
                      >
                        {isEditing ? (
                          <div className="space-y-1.5 min-w-[235px]">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editId}
                                onChange={(e) => setEditId(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveRowEdit();
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                placeholder="TV-001"
                                title="Nomor Urut / ID TV"
                                className="w-24 px-2 py-1 text-xs font-mono font-semibold uppercase text-white bg-[#071122] border border-[#D4A853] rounded focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                              />
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveRowEdit();
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                placeholder="Nomor / Nama Kamar"
                                className="flex-1 px-2 py-1 text-xs font-medium text-white bg-[#071122] border border-[#D4A853] rounded focus:outline-none focus:ring-2 focus:ring-[#D4A853]"
                              />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editFloor}
                                onChange={(e) => setEditFloor(e.target.value)}
                                placeholder="Lantai (L3)"
                                className="w-16 px-2 py-1 text-[11px] font-mono text-white bg-[#071122] border border-[#254578] rounded"
                              />
                              <input
                                type="text"
                                value={editLocation}
                                onChange={(e) => setEditLocation(e.target.value)}
                                placeholder="Lokasi / View"
                                className="flex-1 px-2 py-1 text-[11px] text-white bg-[#071122] border border-[#254578] rounded"
                              />
                            </div>
                            {editError && (
                              <div className="text-[11px] text-red-300 font-medium">
                                {editError}
                              </div>
                            )}
                          </div>
                        ) : (
                          <>
                            <div className="font-mono font-semibold text-white tabular-nums">
                              {dev.id}
                              <span className="font-sans font-medium text-slate-200 ml-2">
                                {dev.name}
                              </span>
                              <span
                                className={`ml-2 text-[10px] font-mono ${
                                  dev.connectionMode === 'real'
                                    ? 'text-emerald-300 font-semibold'
                                    : 'text-slate-400'
                                }`}
                              >
                                [{dev.connectionMode === 'real' ? 'REAL' : 'DEMO'}]
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {dev.location} · {dev.model}
                              {dev.connectionMode === 'real' &&
                                dev.pairingCode &&
                                !dev.enrolledAt && (
                                  <span className="ml-1.5 font-mono text-[#E7C675] font-semibold">
                                    · Code: {dev.pairingCode}
                                  </span>
                                )}
                            </div>
                          </>
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 text-slate-300 whitespace-nowrap"
                        onClick={(e) => isEditing && e.stopPropagation()}
                      >
                        {isEditing ? (
                          <select
                            value={editGroupId}
                            onChange={(e) => setEditGroupId(e.target.value)}
                            className="px-2 py-1 text-xs text-white bg-[#071122] border border-[#254578] rounded max-w-[180px]"
                          >
                            {groups.map((g) => (
                              <option key={g.id} value={g.id} className="bg-[#0E2242] text-slate-100">
                                {g.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          groupMap.get(dev.groupId) ?? dev.groupId
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-[220px]">
                        <div className="text-white font-medium truncate">
                          {dev.activeDashboard.title}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 tabular-nums truncate">
                          {dev.activeDashboard.kpiPrimaryLabel}: {dev.activeDashboard.kpiPrimaryValue}
                        </div>
                      </td>
                      <td
                        className="py-2.5 px-3 whitespace-nowrap"
                        onClick={(e) => isEditing && e.stopPropagation()}
                      >
                        {isEditing ? (
                          <div>
                            <div className="text-[10px] text-slate-400 mb-0.5">IP TV (VLAN)</div>
                            <input
                              type="text"
                              value={editIp}
                              onChange={(e) => setEditIp(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveRowEdit();
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              placeholder="192.168.50.101"
                              className="w-32 px-2 py-1 text-xs font-mono text-white bg-[#071122] border border-[#254578] rounded"
                            />
                          </div>
                        ) : dev.network.connected ? (
                          <div>
                            <div className="font-mono text-slate-100 tabular-nums">
                              {dev.network.ssid}
                              <span className="text-slate-500 mx-1">·</span>
                              <span
                                className={
                                  dev.network.rssiDbm < -75
                                    ? 'text-amber-300 font-semibold'
                                    : 'text-emerald-300 font-medium'
                                }
                              >
                                {dev.network.signalPercent}% ({dev.network.rssiDbm} dBm)
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {dev.network.ipAddress} · {dev.network.latencyMs}ms
                            </div>
                          </div>
                        ) : (
                          <span className="text-red-300 font-medium inline-flex items-center gap-1">
                            <WifiOff className="w-3.5 h-3.5" />
                            {t.status.disconnected}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums">
                        <div
                          className={
                            dev.memoryStorage.ramPercent >= 88
                              ? 'text-amber-300 font-semibold'
                              : 'text-slate-200'
                          }
                        >
                          RAM {dev.memoryStorage.ramPercent}% (
                          {(dev.memoryStorage.ramUsedMb / 1024).toFixed(1)}/
                          {(dev.memoryStorage.ramTotalMb / 1024).toFixed(0)}G)
                        </div>
                        <div
                          className={`text-[11px] ${
                            dev.memoryStorage.storagePercent >= 88
                              ? 'text-amber-300 font-semibold'
                              : 'text-slate-400'
                          }`}
                        >
                          Disk {dev.memoryStorage.storageUsedGb}/{dev.memoryStorage.storageTotalGb}{' '}
                          GB ({dev.memoryStorage.storagePercent}%)
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono tabular-nums">
                        <span className="text-white font-medium">
                          {dev.installedApps.length}
                        </span>
                        {hasUnauth && (
                          <span className="block text-[10px] font-sans font-medium text-red-300">
                            {t.drawer.unauthorizedTag}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {dev.lockPolicy.settingsLocked ? (
                          <span className="inline-flex items-center gap-1 text-slate-200 font-medium">
                            <Lock className="w-3.5 h-3.5 text-[#E7C675]" />
                            {t.status.locked}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                            <Unlock className="w-3.5 h-3.5" />
                            {t.status.unlocked}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {dev.status === 'online' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t.status.online}
                          </span>
                        ) : dev.status === 'warning' ? (
                          <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {t.status.warning}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-300 font-medium">
                            <WifiOff className="w-3.5 h-3.5" />
                            {t.status.offline}
                          </span>
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 pr-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={saveRowEdit}
                              title="Simpan"
                              className="p-1.5 text-[#081428] bg-[#D4A853] rounded hover:bg-[#E2BA6A]"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setEditingId(null)}
                              title="Batal"
                              className="p-1.5 text-slate-200 bg-[#132B52] border border-[#254578] rounded hover:bg-[#193768]"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : confirmDeleteId === dev.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await onDeleteDevice(dev.id);
                                  setSelectedIds((prev) => prev.filter((id) => id !== dev.id));
                                  setConfirmDeleteId(null);
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-2 py-1 text-[11px] font-bold text-white bg-red-600 hover:bg-red-500 rounded-lg cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-200 bg-[#132B52] border border-[#254578] hover:bg-[#193768] rounded-lg cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                startEditingRow(dev);
                              }}
                              title="Edit Nomor Kamar / IP"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768] hover:text-white cursor-pointer"
                            >
                              <Pencil className="w-3 h-3 text-[#E7C675]" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(dev.id)}
                              title="Hapus TV terdaftar"
                              aria-label={`Hapus ${dev.name}`}
                              className="inline-flex items-center justify-center p-1.5 text-red-300 bg-red-500/15 border border-red-400/35 rounded-lg hover:bg-red-500/25 hover:text-red-100 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
