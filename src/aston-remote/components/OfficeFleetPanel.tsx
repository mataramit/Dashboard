import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  Laptop,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { OfficeDeviceEntry, SavedBookmarkDevice } from '../types/remote';
import { formatDeskId, normalizeDeskId } from '../utils/format';

interface OfficeFleetPanelProps {
  currentDeskId: string;
  directoryDevices: OfficeDeviceEntry[];
  bookmarks: SavedBookmarkDevice[];
  onRefresh: () => void;
  onAddBookmark: (deskId: string, label: string) => void;
  onRemoveBookmark: (deskId: string) => void;
  onConnect: (deskId: string, passcode: string) => void;
}

type StatusFilter = 'all' | 'hosting' | 'online' | 'offline';

export const OfficeFleetPanel: React.FC<OfficeFleetPanelProps> = ({
  currentDeskId,
  directoryDevices,
  bookmarks,
  onRefresh,
  onAddBookmark,
  onRemoveBookmark,
  onConnect,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [newId, setNewId] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  const [selectedDevice, setSelectedDevice] = useState<OfficeDeviceEntry | null>(null);
  const [connectPasscode, setConnectPasscode] = useState('');

  const mergedDevices = useMemo(() => {
    const map = new Map<string, OfficeDeviceEntry>();
    for (const d of directoryDevices) {
      if (d.deskId === currentDeskId) continue;
      map.set(d.deskId, { ...d });
    }
    for (const b of bookmarks) {
      if (b.deskId === currentDeskId) continue;
      const existing = map.get(b.deskId);
      if (existing) {
        map.set(b.deskId, {
          ...existing,
          deviceName: b.label || existing.deviceName,
          isBookmarked: true,
        });
      } else {
        map.set(b.deskId, {
          deskId: b.deskId,
          deviceName: b.label,
          osName: 'Tersimpan',
          online: false,
          isHosting: false,
          autoAccept: false,
          lastSeen: b.addedAt,
          isBookmarked: true,
        });
      }
    }
    return Array.from(map.values());
  }, [bookmarks, currentDeskId, directoryDevices]);

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedDevices.filter((item) => {
      if (statusFilter === 'hosting' && !item.isHosting) return false;
      if (statusFilter === 'online' && !item.online) return false;
      if (statusFilter === 'offline' && item.online) return false;
      if (!q) return true;
      return (
        item.deviceName.toLowerCase().includes(q) ||
        item.deskId.includes(q.replace(/\s+/g, '')) ||
        item.osName.toLowerCase().includes(q)
      );
    });
  }, [mergedDevices, search, statusFilter]);

  const counts = useMemo(() => {
    let hosting = 0;
    let online = 0;
    for (const d of mergedDevices) {
      if (d.isHosting) hosting += 1;
      if (d.online) online += 1;
    }
    return { total: mergedDevices.length, hosting, online };
  }, [mergedDevices]);

  const handleBookmarkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeDeskId(newId);
    if (clean.length !== 9) return;
    onAddBookmark(clean, newLabel.trim() || `PC ${clean.slice(-3)}`);
    setNewId('');
    setNewLabel('');
    setShowAddForm(false);
  };

  return (
    <div className="max-w-5xl mx-auto w-full space-y-4">
      {/* Compact Header */}
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Perangkat Kantor</h2>
          <p className="text-xs text-slate-300 tabular-nums">
            {counts.hosting} siap · {counts.online} online · {counts.total} total
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah PC
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-medium border border-[#254578] bg-[#132B52] text-slate-100 hover:bg-[#193768] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#E7C675]" />
            Segarkan
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleBookmarkSubmit}
          className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <input
            type="text"
            inputMode="numeric"
            placeholder="ID 9 digit"
            value={newId}
            onChange={(e) => setNewId(formatDeskId(e.target.value))}
            className="sm:w-40 px-3 min-h-[42px] text-sm font-mono bg-[#132B52] border border-[#254578] rounded-xl text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853] tabular-nums"
          />
          <input
            type="text"
            placeholder="Nama PC (mis. Kasir-01)"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            maxLength={40}
            className="flex-1 px-3 min-h-[42px] text-sm bg-[#132B52] border border-[#254578] rounded-xl text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
          />
          <button
            type="submit"
            disabled={normalizeDeskId(newId).length !== 9}
            className="px-4 min-h-[42px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] disabled:bg-[#132B52] disabled:text-slate-500 whitespace-nowrap cursor-pointer"
          >
            Simpan
          </button>
        </form>
      )}

      {/* Search & Filter */}
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E3A63] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari PC atau ID…"
              className="w-full pl-9 pr-3 min-h-[38px] text-xs bg-[#132B52] border border-[#254578] rounded-xl text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#071122] rounded-xl border border-[#1E3A63] overflow-x-auto">
            {(
              [
                ['all', 'Semua'],
                ['hosting', 'Siap'],
                ['online', 'Online'],
                ['offline', 'Offline'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === key
                    ? 'bg-[#D4A853] text-[#081428] font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredDevices.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <Laptop className="w-7 h-7 text-slate-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-300">Belum ada perangkat</p>
          </div>
        ) : (
          <>
            {/* Mobile List View */}
            <div className="sm:hidden divide-y divide-[#1E3A63]">
              {filteredDevices.map((dev) => (
                <div key={dev.deskId} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-white truncate">{dev.deviceName}</div>
                    <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 tabular-nums">
                      <span className="font-mono text-[#E7C675]">{formatDeskId(dev.deskId)}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          dev.isHosting
                            ? 'text-emerald-400 font-medium'
                            : dev.online
                              ? 'text-[#E7C675]'
                              : 'text-slate-500'
                        }
                      >
                        {dev.isHosting ? 'Siap' : dev.online ? 'Online' : 'Offline'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!dev.isHosting}
                    onClick={() => {
                      setSelectedDevice(dev);
                      setConnectPasscode('');
                    }}
                    className="inline-flex items-center gap-1 px-4 min-h-[44px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] disabled:bg-[#132B52] disabled:text-slate-500 shrink-0"
                  >
                    Remote
                  </button>
                </div>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1E3A63] bg-[#071122] text-xs font-medium text-slate-400">
                    <th className="py-2.5 px-4">Perangkat</th>
                    <th className="py-2.5 px-4">ID Desk</th>
                    <th className="py-2.5 px-4">Sistem</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E3A63] text-sm">
                  {filteredDevices.map((dev) => (
                    <tr key={dev.deskId} className="hover:bg-[#132B52]/50 transition-colors">
                      <td className="py-2.5 px-4 font-medium text-white">{dev.deviceName}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-[#E7C675] tabular-nums">
                        {formatDeskId(dev.deskId)}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-300">{dev.osName}</td>
                      <td className="py-2.5 px-4 text-xs">
                        {dev.isHosting ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Siap
                          </span>
                        ) : dev.online ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#E7C675]">
                            <Wifi className="w-3.5 h-3.5" />
                            Online
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-slate-500">
                            <CircleDashed className="w-3.5 h-3.5" />
                            Offline
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {dev.isBookmarked && (
                            <button
                              type="button"
                              onClick={() => onRemoveBookmark(dev.deskId)}
                              className="p-1.5 text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
                              aria-label="Hapus perangkat"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!dev.isHosting}
                            onClick={() => {
                              setSelectedDevice(dev);
                              setConnectPasscode('');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] disabled:bg-[#132B52] disabled:text-slate-500 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
                          >
                            Remote
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Passcode Modal */}
      {selectedDevice && (
        <div className="fixed inset-0 z-50 bg-[#040B17]/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!connectPasscode.trim()) return;
              onConnect(selectedDevice.deskId, connectPasscode);
              setSelectedDevice(null);
              setConnectPasscode('');
            }}
            className="bg-[#0E2242] border border-[#254578] rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl text-slate-100"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">
                  {selectedDevice.deviceName}
                </h3>
                <p className="text-xs font-mono text-[#E7C675] mt-0.5 tabular-nums">
                  {formatDeskId(selectedDevice.deskId)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDevice(null)}
                className="text-slate-400 hover:text-white p-1"
                aria-label="Tutup dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="password"
              autoFocus
              required
              placeholder="Password PC atau Fix Password Admin"
              value={connectPasscode}
              onChange={(e) => setConnectPasscode(e.target.value)}
              className="w-full px-3.5 min-h-[44px] text-sm font-mono bg-[#132B52] border border-[#254578] rounded-xl text-white placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedDevice(null)}
                className="px-4 min-h-[42px] rounded-xl text-xs font-medium border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768]"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 min-h-[42px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A]"
              >
                Hubungkan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
