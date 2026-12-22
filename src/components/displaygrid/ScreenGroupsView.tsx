import { useState } from 'react';
import { Layers, Lock, Pencil, Plus, Trash2, Unlock } from 'lucide-react';
import type { TranslationDict } from '../../i18n/translations';
import type { ScreenGroup, TVDevice } from '../../types/fleet';

interface ScreenGroupsViewProps {
  groups: ScreenGroup[];
  devices: TVDevice[];
  t: TranslationDict;
  onCreateGroup: (payload: Omit<ScreenGroup, 'id' | 'createdAt'>) => Promise<void>;
  onUpdateGroup: (
    groupId: string,
    payload: Partial<Omit<ScreenGroup, 'id' | 'createdAt'>>
  ) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
  onApplyGroupPolicy: (
    groupId: string,
    payload: {
      enforceSettingsLock?: boolean;
      ssid?: string;
      band?: '5 GHz' | '2.4 GHz';
      passphrase?: string;
      dashboardTitle?: string;
    }
  ) => Promise<void>;
  onInspectGroupDevices: (groupId: string) => void;
}

export function ScreenGroupsView({
  groups,
  devices,
  t,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
  onApplyGroupPolicy,
  onInspectGroupDevices,
}: ScreenGroupsViewProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [floorZone, setFloorZone] = useState('');
  const [description, setDescription] = useState('');
  const [defaultSsid, setDefaultSsid] = useState('Smart');
  const [defaultDashboardTitle, setDefaultDashboardTitle] = useState('Guest Room Info & Kiosk TV');
  const [enforceLock, setEnforceLock] = useState(true);

  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editFloorZone, setEditFloorZone] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onCreateGroup({
        name: name.trim(),
        floorZone: floorZone.trim() || 'Tower A',
        description: description.trim(),
        defaultSsid,
        defaultDashboardTitle,
        enforceSettingsLock: enforceLock,
      });
      setName('');
      setFloorZone('');
      setDescription('');
      setShowCreate(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-white">{t.groups.title}</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Tambah, ubah, atau hapus daerah / group layar sesuai lantai atau area hotel.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Daerah / Group
        </button>
      </div>

      {groupError && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200 flex items-center justify-between gap-2">
          <span>{groupError}</span>
          <button
            type="button"
            onClick={() => setGroupError(null)}
            className="text-red-100 underline cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="bg-[#0E2242] border border-[#D4A853]/45 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Group Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Lantai 5 · Suite Pool View"
              className="w-full px-3 py-2 text-sm text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Floor / Zone</label>
            <input
              type="text"
              value={floorZone}
              onChange={(e) => setFloorZone(e.target.value)}
              placeholder="Lantai 5 · Pool View"
              className="w-full px-3 py-2 text-sm text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {t.groups.defaultSsid}
            </label>
            <input
              type="text"
              value={defaultSsid}
              onChange={(e) => setDefaultSsid(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono text-white bg-[#132B52] border border-[#254578] rounded-lg"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {t.groups.defaultDashboard}
            </label>
            <input
              type="text"
              value={defaultDashboardTitle}
              onChange={(e) => setDefaultDashboardTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm text-white bg-[#132B52] border border-[#254578] rounded-lg"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Deskripsi / Catatan Daerah (Opsional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: TV area Ballroom, Meeting Room, atau Koridor Lantai 2"
              className="w-full px-3 py-2 text-sm text-white placeholder:text-slate-400 bg-[#132B52] border border-[#254578] rounded-lg"
            />
          </div>
          <div className="flex items-end justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-200 pb-2">
              <input
                type="checkbox"
                checked={enforceLock}
                onChange={(e) => setEnforceLock(e.target.checked)}
                className="rounded border-[#254578] accent-[#D4A853]"
              />
              {t.groups.lockPolicy}
            </label>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A]"
            >
              Simpan
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {groups.map((grp) => {
          const members = devices.filter((d) => d.groupId === grp.id);
          const online = members.filter((d) => d.status === 'online').length;
          const lockedCount = members.filter((d) => d.lockPolicy.settingsLocked).length;

          return (
            <div
              key={grp.id}
              className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5 flex flex-col justify-between"
            >
              <div>
                {editingGroupId === grp.id ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Nama daerah / group"
                      className="w-full px-2.5 py-1.5 text-xs text-white bg-[#132B52] border border-[#254578] rounded-lg"
                    />
                    <input
                      type="text"
                      value={editFloorZone}
                      onChange={(e) => setEditFloorZone(e.target.value)}
                      placeholder="Lantai / Zona"
                      className="w-full px-2.5 py-1.5 text-xs text-white bg-[#132B52] border border-[#254578] rounded-lg"
                    />
                    <input
                      type="text"
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder="Deskripsi daerah"
                      className="w-full px-2.5 py-1.5 text-xs text-white bg-[#132B52] border border-[#254578] rounded-lg"
                    />
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy || !editName.trim()}
                        onClick={async () => {
                          setBusy(true);
                          setGroupError(null);
                          try {
                            await onUpdateGroup(grp.id, {
                              name: editName.trim(),
                              floorZone: editFloorZone.trim() || editName.trim(),
                              description: editDescription.trim(),
                            });
                            setEditingGroupId(null);
                          } catch (err) {
                            setGroupError(err instanceof Error ? err.message : 'Gagal memperbarui group');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 text-xs font-bold text-[#081428] bg-[#D4A853] hover:bg-[#E2BA6A] rounded-lg cursor-pointer"
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingGroupId(null)}
                        className="px-3 py-1 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768] cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          <Layers className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
                          <span className="truncate">{grp.floorZone}</span>
                        </div>
                        <h3 className="font-display text-base font-bold text-white mt-1 truncate">
                          {grp.name}
                        </h3>
                      </div>
                      <span className="font-mono text-sm font-bold text-[#E7C675] tabular-nums shrink-0">
                        {members.length}{' '}
                        <span className="font-sans text-xs font-normal text-slate-400">
                          {t.groups.devicesCount}
                        </span>
                      </span>
                    </div>

                    {grp.description && (
                      <p className="text-xs text-slate-300 mt-2 leading-relaxed">{grp.description}</p>
                    )}
                  </>
                )}

                <div className="mt-4 pt-3 border-t border-[#1E3A63] space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t.status.online}</span>
                    <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                      {online} / {members.length}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t.groups.defaultSsid}</span>
                    <span className="font-mono text-white">{grp.defaultSsid}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400 shrink-0">{t.groups.defaultDashboard}</span>
                    <span className="text-white font-medium truncate text-right">
                      {grp.defaultDashboardTitle}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t.groups.lockPolicy}</span>
                    <span className="font-mono text-white tabular-nums">
                      {lockedCount}/{members.length} {t.status.locked}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-[#1E3A63] space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectGroupDevices(grp.id)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768]"
                  >
                    {t.groups.inspectGroupDevices}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onApplyGroupPolicy(grp.id, { enforceSettingsLock: !grp.enforceSettingsLock })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768]"
                  >
                    {grp.enforceSettingsLock ? (
                      <>
                        <Unlock className="w-3 h-3" />
                        {t.groups.unlockAllInGroup}
                      </>
                    ) : (
                      <>
                        <Lock className="w-3 h-3 text-[#E7C675]" />
                        {t.groups.lockAllInGroup}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEditName(grp.name);
                      setEditFloorZone(grp.floorZone);
                      setEditDescription(grp.description || '');
                      setEditingGroupId(editingGroupId === grp.id ? null : grp.id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#132B52] border border-[#254578] rounded-lg hover:bg-[#193768] cursor-pointer"
                  >
                    <Pencil className="w-3 h-3 text-[#E7C675]" />
                    Edit
                  </button>
                  {groups.length > 1 && (
                    confirmDeleteGroupId === grp.id ? (
                      <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-500/20 border border-red-400/50">
                        <span className="text-[11px] text-red-100">
                          {members.length > 0 ? `Hapus? (${members.length} TV dipindah)` : 'Hapus?'}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setGroupError(null);
                            try {
                              await onDeleteGroup(grp.id);
                              setConfirmDeleteGroupId(null);
                            } catch (err) {
                              setGroupError(err instanceof Error ? err.message : 'Gagal menghapus group');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-2 py-0.5 text-[11px] font-bold bg-red-600 hover:bg-red-500 text-white rounded cursor-pointer"
                        >
                          Ya
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteGroupId(null)}
                          className="px-2 py-0.5 text-[11px] bg-[#132B52] text-slate-200 rounded cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteGroupId(grp.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-200 bg-red-500/15 border border-red-400/35 rounded-lg hover:bg-red-500/25 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Hapus
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
