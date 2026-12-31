import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Loader2,
  Plus,
  Save,
  UserPlus,
  X,
} from 'lucide-react';
import {
  fetchWaNotificationRules,
  saveWaNotificationRules,
  type WaNotificationCategory,
  type WaNotificationRules,
  type WaSelectableUser,
} from '../../services/waGatewayClient';

interface CategoryMeta {
  key: WaNotificationCategory;
  label: string;
  desc: string;
  fallbackHint: string;
}

const CATEGORIES: CategoryMeta[] = [
  {
    key: 'hk_pa',
    label: 'HK · PA Approval',
    desc: 'Permintaan approval HK Public Area otomatis (end shift + 1 jam).',
    fallbackHint: 'Jika kosong: otomatis ke semua pemilik akses HK Leader / Owner.',
  },
  {
    key: 'hk_room',
    label: 'HK · Room Inspection Approval',
    desc: 'Permintaan approval inspeksi kamar HK.',
    fallbackHint: 'Jika kosong: otomatis ke pemilik akses HK Room Leader / Owner.',
  },
  {
    key: 'hr_permit_hr',
    label: 'HR Permit · Tahap HR Dept',
    desc: 'Approval tahap 2/3 EOP setelah disetujui Dept Head.',
    fallbackHint: 'Jika kosong: otomatis ke pemilik akses HR Approver / Owner.',
  },
  {
    key: 'hr_permit_security',
    label: 'HR Permit · Tahap Security',
    desc: 'Approval tahap 3/3 (Final) sebelum WA hasil dikirim ke pemohon.',
    fallbackHint: 'Jika kosong: otomatis ke pemilik akses HR Security / Owner.',
  },
  {
    key: 'kitchen_expiry',
    label: 'Kitchen Store · Pengingat Expired',
    desc: 'Peringatan otomatis item mendekati/melewati Use By beserta tautan 1-klik "Sudah Digunakan".',
    fallbackHint: 'Jika kosong: otomatis ke F&B / Kitchen Leader & Owner.',
  },
  {
    key: 'gstore_notice',
    label: 'Finance · GStore (19:00–08:00 / QR)',
    desc: 'Pemberitahuan WA & Email (tanpa perlu approval) saat ada barang keluar jam 19:00–08:00 WITA atau lewat QR.',
    fallbackHint: 'Jika kosong: otomatis ke pemilik akses Finance GStore & Owner.',
  },
];

const PRESET_DAYS = [7, 5, 3, 2, 1, 0];

const EMPTY_RECIPIENTS: Record<WaNotificationCategory, string[]> = {
  hk_pa: [],
  hk_room: [],
  hr_permit_hr: [],
  hr_permit_security: [],
  kitchen_expiry: [],
  gstore_notice: [],
};

export const WaNotificationRulesSection: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState<WaSelectableUser[]>([]);
  const [recipients, setRecipients] =
    useState<Record<WaNotificationCategory, string[]>>(EMPTY_RECIPIENTS);
  const [kitchenDays, setKitchenDays] = useState<number[]>([7, 3, 1, 0]);
  const [customDay, setCustomDay] = useState('');
  const [selectedToAdd, setSelectedToAdd] = useState<
    Record<WaNotificationCategory, string>
  >({
    hk_pa: '',
    hk_room: '',
    hr_permit_hr: '',
    hr_permit_security: '',
    kitchen_expiry: '',
    gstore_notice: '',
  });
  const [notice, setNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const loadRules = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    try {
      const data = await fetchWaNotificationRules();
      const loaded: WaNotificationRules = data.rules;
      setRecipients({
        hk_pa: [...(loaded.recipients.hk_pa || [])],
        hk_room: [...(loaded.recipients.hk_room || [])],
        hr_permit_hr: [...(loaded.recipients.hr_permit_hr || [])],
        hr_permit_security: [...(loaded.recipients.hr_permit_security || [])],
        kitchen_expiry: [...(loaded.recipients.kitchen_expiry || [])],
        gstore_notice: [...(loaded.recipients.gstore_notice || [])],
      });
      setKitchenDays(
        Array.isArray(loaded.kitchenExpiryDays) && loaded.kitchenExpiryDays.length > 0
          ? loaded.kitchenExpiryDays
          : [7, 3, 1, 0]
      );
      setUsers(data.users || []);
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memuat aturan penerima notifikasi WA.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const userByKey = (key: string): WaSelectableUser | undefined =>
    users.find((u) => u.key.toLowerCase() === key.toLowerCase());

  const handleAddUser = (cat: WaNotificationCategory) => {
    const key = (selectedToAdd[cat] || '').trim().toLowerCase();
    if (!key) return;
    setRecipients((prev) => {
      const existing = prev[cat] || [];
      if (existing.includes(key)) return prev;
      return { ...prev, [cat]: [...existing, key] };
    });
    setSelectedToAdd((prev) => ({ ...prev, [cat]: '' }));
    setNotice(null);
  };

  const handleRemoveUser = (cat: WaNotificationCategory, key: string) => {
    setRecipients((prev) => ({
      ...prev,
      [cat]: (prev[cat] || []).filter((k) => k !== key),
    }));
    setNotice(null);
  };

  const toggleDay = (day: number) => {
    setKitchenDays((prev) => {
      const exists = prev.includes(day);
      if (exists && prev.length === 1) return prev; // Keep at least 1 rule day
      const next = exists ? prev.filter((d) => d !== day) : [...prev, day];
      return next.sort((a, b) => b - a);
    });
    setNotice(null);
  };

  const handleAddCustomDay = () => {
    const parsed = Number.parseInt(customDay.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 60) {
      setNotice({
        type: 'err',
        text: 'Masukkan angka hari antara 0 (Hari H) sampai 60.',
      });
      return;
    }
    setKitchenDays((prev) => {
      if (prev.includes(parsed)) return prev;
      return [...prev, parsed].sort((a, b) => b - a).slice(0, 10);
    });
    setCustomDay('');
    setNotice(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const saved = await saveWaNotificationRules({
        recipients,
        kitchenExpiryDays: kitchenDays,
      });
      setRecipients({
        hk_pa: [...saved.recipients.hk_pa],
        hk_room: [...saved.recipients.hk_room],
        hr_permit_hr: [...saved.recipients.hr_permit_hr],
        hr_permit_security: [...saved.recipients.hr_permit_security],
        kitchen_expiry: [...saved.recipients.kitchen_expiry],
        gstore_notice: [...(saved.recipients.gstore_notice || [])],
      });
      setKitchenDays([...saved.kitchenExpiryDays]);
      setNotice({
        type: 'ok',
        text: 'Aturan penerima & jadwal pengingat WhatsApp berhasil disimpan.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan aturan notifikasi WhatsApp.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 text-[#E7C675] flex items-center justify-center shrink-0">
            <BellRing className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white leading-tight">
              Akses Penerima &amp; Aturan Notifikasi WhatsApp
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
              Pilih user tertentu untuk setiap jenis notifikasi WA. Jika daftar dikosongkan, sistem otomatis memakai akses jabatan/permission bawaan.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading || saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] disabled:opacity-60 text-[#081428] text-xs font-bold whitespace-nowrap cursor-pointer"
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          <span>Simpan Aturan WA</span>
        </button>
      </div>

      <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-3.5 py-2.5 text-[11px] text-slate-300 leading-relaxed">
        <strong className="text-[#E7C675]">Hemat WA Keluar:</strong> Approver tidak menerima WA balasan setelah klik Approve/Tolak, dan HK tidak mengirim WA hasil ke pemohon. Hanya pemohon <strong>HR Permit (EOP)</strong> yang mendapat WA hasil akhir (Disetujui Lengkap / Ditolak).
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
              : 'bg-red-500/15 border-red-400/35 text-red-200'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-300 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#E7C675]" />
          <span>Memuat daftar user &amp; aturan WA...</span>
        </div>
      ) : (
        <div className="space-y-3">
          {CATEGORIES.map((cat) => {
            const assigned = recipients[cat.key] || [];
            const availableUsers = users.filter(
              (u) => !assigned.includes(u.key.toLowerCase())
            );
            const isKitchen = cat.key === 'kitchen_expiry';

            return (
              <div
                key={cat.key}
                className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3.5 space-y-2.5"
              >
                <div>
                  <h4 className="text-xs font-bold text-white">{cat.label}</h4>
                  <p className="text-[11px] text-slate-300 mt-0.5">{cat.desc}</p>
                </div>

                {assigned.length === 0 ? (
                  <p className="text-[11px] italic text-slate-400">
                    {cat.fallbackHint}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {assigned.map((key) => {
                      const info = userByKey(key);
                      const label = info ? info.name : key;
                      const noWa = info && !info.hasWhatsapp;
                      return (
                        <span
                          key={key}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                            noWa
                              ? 'border-amber-400/40 bg-amber-500/15 text-amber-100'
                              : 'border-[#2E548E] bg-[#132B52] text-slate-100'
                          }`}
                        >
                          <span>
                            {label}
                            {info?.department ? ` · ${info.department}` : ''}
                            {noWa ? ' (No. WA kosong)' : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveUser(cat.key, key)}
                            className="text-slate-300 hover:text-rose-300 cursor-pointer"
                            title="Hapus penerima"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedToAdd[cat.key] || ''}
                    onChange={(e) =>
                      setSelectedToAdd((prev) => ({
                        ...prev,
                        [cat.key]: e.target.value,
                      }))
                    }
                    className="flex-1 min-h-[36px] px-3 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                  >
                    <option value="">-- Pilih user untuk ditambah --</option>
                    {availableUsers.map((u) => (
                      <option key={u.key} value={u.key}>
                        {u.name} ({u.department})
                        {u.hasWhatsapp ? ` · ${u.whatsappNumber}` : ' · Belum ada WA'}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedToAdd[cat.key]}
                    onClick={() => handleAddUser(cat.key)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-50 text-xs font-semibold text-[#E7C675] whitespace-nowrap cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Tambah User</span>
                  </button>
                </div>

                {isKitchen && (
                  <div className="pt-2 border-t border-[#1E3A63] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#E7C675]">
                        Jadwal Kirim Pengingat Expired (sebelum Use By):
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Item lewat tanggal tetap diingatkan 1x/hari sampai ditandai sudah digunakan.
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {Array.from(new Set([...PRESET_DAYS, ...kitchenDays]))
                        .sort((a, b) => b - a)
                        .map((day) => {
                          const active = kitchenDays.includes(day);
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => toggleDay(day)}
                              className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                                active
                                  ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                                  : 'bg-[#132B52] border-[#254578] text-slate-300 hover:bg-[#193768]'
                              }`}
                            >
                              {day === 0 ? 'Hari H' : `H-${day}`}
                            </button>
                          );
                        })}
                    </div>
                    <div className="flex items-center gap-2 max-w-xs">
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={customDay}
                        onChange={(e) => setCustomDay(e.target.value)}
                        placeholder="Hari kustom (0-60)"
                        className="flex-1 min-h-[34px] px-3 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomDay}
                        className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-white cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
