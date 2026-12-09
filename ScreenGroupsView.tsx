import { useState } from 'react';
import { Layers, Lock, Plus, Unlock, Wifi } from 'lucide-react';
import type { TranslationDict } from '../../i18n/translations';
import type { ScreenGroup, TVDevice } from '../../types/fleet';

interface ScreenGroupsViewProps {
  groups: ScreenGroup[];
  devices: TVDevice[];
  t: TranslationDict;
  onCreateGroup: (payload: Omit<ScreenGroup, 'id' | 'createdAt'>) => Promise<void>;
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

  const [wifiModalGroup, setWifiModalGroup] = useState<string | null>(null);
  const [groupSsid, setGroupSsid] = useState('Smart');
  const [groupBand, setGroupBand] = useState<'5 GHz' | '2.4 GHz'>('2.4 GHz');
  const [groupPassphrase, setGroupPassphrase] = useState('brilliant');
  const [busy, setBusy] = useState(false);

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
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-bold text-[#081428] bg-[#D4A853] rounded-xl hover:bg-[#E2BA6A] whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          {t.groups.createGroup}
        </button>
      </div>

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
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <Layers className="w-3.5 h-3.5 text-[#E7C675]" />
                      <span>{grp.floorZone}</span>
                    </div>
                    <h3 className="font-display text-base font-bold text-white mt-1">
                      {grp.name}
                    </h3>
                  </div>
                  <span className="font-mono text-sm font-bold text-[#E7C675] tabular-nums">
                    {members.length}{' '}
                    <span className="font-sans text-xs font-normal text-slate-400">
                      {t.groups.devicesCount}
                    </span>
                  </span>
                </div>

                {grp.description && (
                  <p className="text-xs text-slate-300 mt-2 leading-relaxed">{grp.description}</p>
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
                {wifiModalGroup === grp.id && (
                  <div className="space-y-2 pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={groupSsid}
                        onChange={(e) => setGroupSsid(e.target.value)}
                        placeholder="SSID (Smart)"
                        className="flex-1 min-w-[110px] px-2.5 py-1.5 text-xs font-mono text-white bg-[#132B52] border border-[#254578] rounded-lg"
                      />
                      <select
                        value={groupBand}
                        onChange={(e) => setGroupBand(e.target.value as '5 GHz' | '2.4 GHz')}
                        className="px-2 py-1.5 text-xs text-white bg-[#132B52] border border-[#254578] rounded-lg"
                      >
                        <option value="2.4 GHz" className="bg-[#0E2242] text-slate-100">2.4 GHz</option>
                        <option value="5 GHz" className="bg-[#0E2242] text-slate-100">5 GHz</option>
                      </select>
                      <input
                        type="text"
                        value={groupPassphrase}
                        onChange={(e) => setGroupPassphrase(e.target.value)}
                        placeholder="Password"
                        className="w-full sm:w-28 px-2 py-1.5 text-xs font-mono text-white bg-[#132B52] border border-[#254578] rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          await onApplyGroupPolicy(grp.id, {
                            ssid: groupSsid,
                            band: groupBand,
                            passphrase: groupPassphrase,
                          });
                          setWifiModalGroup(null);
                          setBusy(false);
                        }}
                        className="w-full sm:w-auto min-h-[36px] px-3 py-1.5 text-xs font-bold text-[#081428] bg-[#D4A853] hover:bg-[#E2BA6A] rounded-lg"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}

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
                    onClick={() => {
                      setGroupSsid(grp.defaultSsid);
                      setWifiModalGroup(wifiModalGroup === grp.id ? null : grp.id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#E7C675] bg-[#D4A853]/15 border border-[#D4A853]/35 rounded-lg hover:bg-[#D4A853]/25"
                  >
                    <Wifi className="w-3 h-3" />
                    {t.groups.applyGroupWifi}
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
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
