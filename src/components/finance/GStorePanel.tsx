import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  FileUp,
  History,
  Loader2,
  Package,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  deleteGStoreItem,
  fetchGStoreState,
  fileToGStoreDataUrl,
  scanGStoreDoc,
  submitGStoreIn,
  submitGStoreOut,
  submitGStoreQrCheckout,
  updateGStoreItem,
  type GStoreBatchEntry,
  type GStoreSnapshot,
} from '../../services/gstoreClient';

type DraftRow = {
  key: string;
  name: string;
  qty: string;
};

type GStoreViewTab = 'stock' | 'in' | 'out' | 'logs';

interface GStorePanelProps {
  canIn: boolean;
  canOut: boolean;
  canAdjust: boolean;
  qrCheckoutMode?: boolean;
  onExitQrMode?: () => void;
  userName?: string;
  userDept?: string;
}

function makeRowKey(): string {
  return `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function isAfterHoursWitaClient(): boolean {
  try {
    const hourStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit',
      hour12: false,
    }).format(new Date());
    const h = Number.parseInt(hourStr, 10) % 24;
    return h >= 19 || h < 8;
  } catch {
    return false;
  }
}

function formatLiveWita(date: Date = new Date()): string {
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date)} WITA`;
  } catch {
    return `${date.toLocaleString('id-ID')} WITA`;
  }
}

function formatItemUpdatedWita(iso?: string, storedWita?: string): string {
  if (storedWita && storedWita.trim()) return storedWita;
  if (!iso) return '-';
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso))} WITA`;
  } catch {
    return iso;
  }
}

function getTodayWitaIso(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

function formatDateIdShort(iso?: string): string {
  if (!iso) return '-';
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function sourceBadge(source: string): { label: string; className: string } {
  switch (source) {
    case 'doc_pr_po':
      return {
        label: 'PR/PO',
        className: 'bg-sky-500/20 text-sky-200 border-sky-400/35',
      };
    case 'doc_sr':
      return {
        label: 'SR',
        className: 'bg-amber-500/20 text-amber-200 border-amber-400/35',
      };
    case 'qr':
      return {
        label: 'QR Code',
        className: 'bg-purple-500/20 text-purple-200 border-purple-400/35',
      };
    default:
      return {
        label: 'Manual',
        className: 'bg-slate-600/30 text-slate-200 border-slate-400/30',
      };
  }
}

function cleanDraftRows(rows: DraftRow[]): GStoreBatchEntry[] {
  const out: GStoreBatchEntry[] = [];
  for (const row of rows) {
    const name = row.name.trim();
    const qty = Number.parseFloat(row.qty);
    if (!name || !Number.isFinite(qty) || qty <= 0) continue;
    out.push({ name, qty: Math.round(qty * 100) / 100 });
  }
  return out;
}

export const GStorePanel: React.FC<GStorePanelProps> = ({
  canIn,
  canOut,
  canAdjust,
  qrCheckoutMode = false,
  onExitQrMode,
  userName,
  userDept,
}) => {
  const [snapshot, setSnapshot] = useState<GStoreSnapshot | null>(null);
  const [loading, setLoading] = useState(!qrCheckoutMode);
  const [activeTab, setActiveTab] = useState<GStoreViewTab>('stock');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Draft rows for Barang Masuk (PR/PO or manual)
  const [inRows, setInRows] = useState<DraftRow[]>([{ key: makeRowKey(), name: '', qty: '1' }]);
  const [inSource, setInSource] = useState<'manual' | 'doc_pr_po'>('manual');
  const [inDate, setInDate] = useState<string>(() => getTodayWitaIso());
  const [inNote, setInNote] = useState('');
  const [scanningIn, setScanningIn] = useState(false);
  const [savingIn, setSavingIn] = useState(false);
  const inFileRef = useRef<HTMLInputElement | null>(null);

  // Draft rows for Barang Keluar / QR Checkout (SR or manual)
  const [outRows, setOutRows] = useState<DraftRow[]>([{ key: makeRowKey(), name: '', qty: '1' }]);
  const [outSource, setOutSource] = useState<'manual' | 'doc_sr'>('manual');
  const [outDate, setOutDate] = useState<string>(() => getTodayWitaIso());
  const [outNote, setOutNote] = useState('');
  const [scanningOut, setScanningOut] = useState(false);
  const [savingOut, setSavingOut] = useState(false);
  const [qrDoneSummary, setQrDoneSummary] = useState<{
    count: number;
    transactionDate: string;
    timeWita: string;
    waSent: number;
    emailSent: boolean;
  } | null>(null);
  const outFileRef = useRef<HTMLInputElement | null>(null);

  // Edit/Delete item (canAdjust)
  const [editingItem, setEditingItem] = useState<{
    id: string;
    name: string;
    qty: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // QR Modal
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedQrLink, setCopiedQrLink] = useState(false);
  const [liveWitaTime, setLiveWitaTime] = useState<string>(() => formatLiveWita());

  useEffect(() => {
    const id = window.setInterval(() => {
      setLiveWitaTime(formatLiveWita());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const cleanUserName = (userName || '').trim();
  const cleanUserDept = (userDept || '-').trim() || '-';
  const hasSubmitterIdentity = cleanUserName.length > 0;

  const qrCheckoutUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://astonim.my.id/?qr=gstore-out';
    return `${window.location.origin}/?qr=gstore-out`;
  }, []);

  const afterHoursNow = snapshot?.isAfterHoursNow ?? isAfterHoursWitaClient();

  const loadState = useCallback(async () => {
    if (qrCheckoutMode) return;
    setLoading(true);
    setError(null);
    try {
      const snap = await fetchGStoreState();
      setSnapshot(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data GStore.');
    } finally {
      setLoading(false);
    }
  }, [qrCheckoutMode]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  useEffect(() => {
    if (!qrModalOpen) return;
    void QRCode.toDataURL(qrCheckoutUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#0B1D39', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [qrModalOpen, qrCheckoutUrl]);

  const filteredItems = useMemo(() => {
    const list = snapshot?.items ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((it) => it.name.toLowerCase().includes(q));
  }, [snapshot?.items, search]);

  const handleScanFile = async (
    kind: 'in' | 'out',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setNotice(null);
    if (kind === 'in') setScanningIn(true);
    else setScanningOut(true);

    try {
      const dataUrl = await fileToGStoreDataUrl(file);
      const parsed = await scanGStoreDoc({ kind, dataUrl });
      const newRows: DraftRow[] = parsed.items.map((it) => ({
        key: makeRowKey(),
        name: it.name,
        qty: String(it.qty),
      }));

      if (kind === 'in') {
        if (newRows.length === 0) {
          setNotice(
            'Tidak ada item yang terbaca otomatis dari file. Silakan tambahkan secara manual di bawah.'
          );
        } else {
          setInRows(newRows);
          setInSource('doc_pr_po');
          setNotice(
            `${newRows.length} item berhasil dibaca dari ${parsed.docType}. Silakan periksa/koreksi lalu klik Simpan. File tidak disimpan.`
          );
        }
      } else {
        if (newRows.length === 0) {
          setNotice(
            'Tidak ada item yang terbaca otomatis dari file. Silakan tambahkan secara manual di bawah.'
          );
        } else {
          setOutRows(newRows);
          setOutSource('doc_sr');
          setNotice(
            `${newRows.length} item berhasil dibaca dari ${parsed.docType}. Silakan periksa/koreksi lalu klik Simpan. File tidak disimpan.`
          );
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca file dokumen.');
    } finally {
      if (kind === 'in') setScanningIn(false);
      else setScanningOut(false);
    }
  };

  const handleSubmitIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasSubmitterIdentity) {
      setError('Identitas user belum terbaca. Silakan login ulang sebelum menyimpan.');
      return;
    }
    const cleaned = cleanDraftRows(inRows);
    if (cleaned.length === 0) {
      setError('Isi minimal 1 item dengan nama barang dan qty lebih dari 0.');
      return;
    }
    setSavingIn(true);
    setError(null);
    setNotice(null);
    try {
      const res = await submitGStoreIn({
        items: cleaned,
        source: inSource,
        note: inNote.trim() || undefined,
        transactionDate: inDate || getTodayWitaIso(),
      });
      setSnapshot(res.snapshot);
      setInRows([{ key: makeRowKey(), name: '', qty: '1' }]);
      setInSource('manual');
      setInDate(getTodayWitaIso());
      setInNote('');
      setNotice(
        `${res.applied.length} item barang masuk (Tgl Masuk Fisik: ${formatDateIdShort(res.transactionDate)}) disimpan oleh ${res.actorName} (${res.actorDepartment}) pada ${res.timeWita}.`
      );
      setActiveTab('stock');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan barang masuk.');
    } finally {
      setSavingIn(false);
    }
  };

  const handleSubmitOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasSubmitterIdentity) {
      setError('Identitas user belum terbaca. Silakan login ulang sebelum menyimpan.');
      return;
    }
    const cleaned = cleanDraftRows(outRows);
    if (cleaned.length === 0) {
      setError('Isi minimal 1 item dengan nama barang dan qty lebih dari 0.');
      return;
    }
    setSavingOut(true);
    setError(null);
    setNotice(null);
    try {
      if (qrCheckoutMode) {
        const res = await submitGStoreQrCheckout({
          items: cleaned,
          note: outNote.trim() || undefined,
          transactionDate: outDate || getTodayWitaIso(),
        });
        setQrDoneSummary({
          count: res.applied.length,
          transactionDate: res.transactionDate,
          timeWita: res.timeWita,
          waSent: res.noticeStatus.waSent,
          emailSent: res.noticeStatus.emailSent,
        });
        setOutRows([{ key: makeRowKey(), name: '', qty: '1' }]);
        setOutDate(getTodayWitaIso());
        setOutNote('');
        setOutSource('manual');
      } else {
        const res = await submitGStoreOut({
          items: cleaned,
          source: outSource,
          note: outNote.trim() || undefined,
          transactionDate: outDate || getTodayWitaIso(),
        });
        setSnapshot(res.snapshot);
        setOutRows([{ key: makeRowKey(), name: '', qty: '1' }]);
        setOutDate(getTodayWitaIso());
        setOutNote('');
        setOutSource('manual');
        const extraNotice = res.isAfterHours
          ? ` Pemberitahuan otomatis terkirim (WA: ${res.noticeStatus.waSent}${res.noticeStatus.emailSent ? ', Email: ya' : ''}).`
          : '';
        setNotice(
          `${res.applied.length} item barang keluar (Tgl Keluar Fisik: ${formatDateIdShort(res.transactionDate)}) dicatat oleh ${res.actorName} (${res.actorDepartment}) pada ${res.timeWita}.${extraNotice}`
        );
        setActiveTab('stock');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan barang keluar.'
      );
    } finally {
      setSavingOut(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingItem) return;
    const name = editingItem.name.trim();
    const qty = Number.parseFloat(editingItem.qty);
    if (!name || !Number.isFinite(qty) || qty < 0) {
      setError('Nama item wajib diisi dan qty tidak boleh negatif.');
      return;
    }
    setSavingEdit(true);
    setError(null);
    try {
      const snap = await updateGStoreItem(editingItem.id, { name, qty });
      setSnapshot(snap);
      setEditingItem(null);
      setNotice('Data item GStore diperbarui.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui item.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    setError(null);
    try {
      const snap = await deleteGStoreItem(id);
      setSnapshot(snap);
      setConfirmDeleteId(null);
      setNotice('Item GStore dihapus.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus item.');
    }
  };

  const handleCopyQrLink = async () => {
    try {
      await navigator.clipboard.writeText(qrCheckoutUrl);
      setCopiedQrLink(true);
      setTimeout(() => setCopiedQrLink(false), 2000);
    } catch {
      setError('Gagal menyalin tautan QR.');
    }
  };

  const renderSubmitterBanner = (actionLabel: string) => (
    <div
      className={`rounded-xl border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
        hasSubmitterIdentity
          ? 'border-[#2C4E80] bg-[#091830]'
          : 'border-rose-400/45 bg-rose-500/15'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
            hasSubmitterIdentity
              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
              : 'border-rose-400/40 bg-rose-500/20 text-rose-200'
          }`}
        >
          <UserCheck className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Pelaku {actionLabel} (Tercatat Otomatis)
          </p>
          {hasSubmitterIdentity ? (
            <p className="text-xs font-bold text-white truncate">
              {cleanUserName}{' '}
              <span className="font-medium text-slate-300">({cleanUserDept})</span>
            </p>
          ) : (
            <p className="text-xs font-semibold text-rose-200">
              Identitas user belum terbaca — silakan login ulang.
            </p>
          )}
        </div>
      </div>

      <div className="sm:text-right shrink-0">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          Waktu Submit
        </p>
        <p className="text-xs font-mono font-semibold text-[#E5C158] inline-flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {liveWitaTime}
        </p>
      </div>
    </div>
  );

  const renderDraftEditor = (
    kind: 'in' | 'out',
    rows: DraftRow[],
    setRows: React.Dispatch<React.SetStateAction<DraftRow[]>>,
    scanning: boolean,
    fileRef: React.RefObject<HTMLInputElement | null>
  ) => (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-dashed border-[#2C4E80] bg-[#091830] p-3">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-white">
            {kind === 'in'
              ? 'Scan Foto / PDF Purchase Request atau Purchase Order'
              : 'Scan Foto / PDF Store Requisition (Opsional)'}
          </p>
          <p className="text-[11px] text-slate-300">
            Hanya mengambil <strong>nama item &amp; qty</strong>. File tidak disimpan dan semua baris bisa dikoreksi sebelum disimpan.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => void handleScanFile(kind, e)}
          />
          <button
            type="button"
            disabled={scanning}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C9A227] hover:bg-[#d8b33b] disabled:opacity-60 px-3 py-2 text-xs font-semibold text-[#0B1D39] cursor-pointer"
          >
            {scanning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Membaca...
              </>
            ) : (
              <>
                <FileUp className="w-3.5 h-3.5" />
                Upload Foto / PDF
              </>
            )}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-[#1E3A63] overflow-hidden">
        <div className="grid grid-cols-[1fr_88px_40px] gap-2 bg-[#0B1D39] px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
          <span>Nama Item / Artikel</span>
          <span className="text-right">Qty</span>
          <span />
        </div>
        <div className="divide-y divide-[#1E3A63]/70 bg-[#0E2242]">
          {rows.map((row, idx) => (
            <div
              key={row.key}
              className="grid grid-cols-[1fr_88px_40px] gap-2 items-center px-3 py-2"
            >
              <input
                type="text"
                value={row.name}
                onChange={(e) => {
                  const val = e.target.value;
                  setRows((prev) =>
                    prev.map((r) => (r.key === row.key ? { ...r, name: val } : r))
                  );
                }}
                placeholder={`Contoh item #${idx + 1}...`}
                className="w-full min-w-0 rounded-lg border border-[#244372] bg-[#091830] px-2.5 py-1.5 text-xs text-white placeholder-slate-400 focus:border-[#C9A227] focus:outline-none"
              />
              <input
                type="number"
                step="any"
                min="0.01"
                value={row.qty}
                onChange={(e) => {
                  const val = e.target.value;
                  setRows((prev) =>
                    prev.map((r) => (r.key === row.key ? { ...r, qty: val } : r))
                  );
                }}
                className="w-full rounded-lg border border-[#244372] bg-[#091830] px-2 py-1.5 text-right text-xs font-semibold text-white focus:border-[#C9A227] focus:outline-none"
              />
              <button
                type="button"
                aria-label="Hapus baris"
                onClick={() =>
                  setRows((prev) =>
                    prev.length > 1
                      ? prev.filter((r) => r.key !== row.key)
                      : [{ key: makeRowKey(), name: '', qty: '1' }]
                  )
                }
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/15 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() =>
          setRows((prev) => [...prev, { key: makeRowKey(), name: '', qty: '1' }])
        }
        className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C4E80] bg-[#0B1D39] hover:bg-[#132C52] px-3 py-1.5 text-xs font-semibold text-slate-100 cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5 text-[#C9A227]" />
        Tambah Baris Manual
      </button>
    </div>
  );

  // Streamlined QR Checkout view for ANY logged-in employee
  if (qrCheckoutMode) {
    return (
      <div className="w-full max-w-2xl mx-auto space-y-4 pb-8">
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-400/40 flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5 text-purple-300" />
              </div>
              <div>
                <h1 className="font-display text-lg font-bold text-white">
                  Ambil Barang GStore (Scan QR)
                </h1>
                <p className="text-xs text-slate-300">
                  Pengambil: <strong className="text-white">{userName || '-'}</strong> ({userDept || '-'})
                </p>
              </div>
            </div>
            {onExitQrMode && (
              <button
                type="button"
                onClick={onExitQrMode}
                className="rounded-lg border border-[#2C4E80] bg-[#0B1D39] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#14305A] cursor-pointer"
              >
                Kembali
              </button>
            )}
          </div>

          <div
            className={`rounded-xl border px-3 py-2 text-xs flex items-center gap-2 ${
              afterHoursNow
                ? 'border-amber-400/40 bg-amber-500/10 text-amber-100'
                : 'border-sky-400/35 bg-sky-500/10 text-sky-100'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              {afterHoursNow
                ? 'Waktu di luar jam kerja (19:00–08:00 WITA). Pengambilan langsung tercatat dan WA + Email pemberitahuan otomatis dikirim ke General Store tanpa perlu approval.'
                : 'Setiap pengambilan melalui QR otomatis mengirimkan WA & Email pemberitahuan ke General Store (tanpa perlu approval).'}
            </span>
          </div>
        </div>

        {qrDoneSummary ? (
          <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-5 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-300 mx-auto" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                Pengambilan Barang Tercatat
              </h2>
              <p className="text-xs text-emerald-100">
                {qrDoneSummary.count} item berhasil dicatat (Tgl Keluar Fisik:{' '}
                <strong>{formatDateIdShort(qrDoneSummary.transactionDate)}</strong>) pada{' '}
                {qrDoneSummary.timeWita}.
                <br />
                Notifikasi General Store terkirim (WA: {qrDoneSummary.waSent} penerima
                {qrDoneSummary.emailSent ? ', Email: terkirim' : ''}).
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setQrDoneSummary(null)}
                className="rounded-xl bg-[#C9A227] px-4 py-2 text-xs font-semibold text-[#0B1D39] cursor-pointer"
              >
                Ambil Barang Lagi
              </button>
              {onExitQrMode && (
                <button
                  type="button"
                  onClick={onExitQrMode}
                  className="rounded-xl border border-[#2C4E80] bg-[#0B1D39] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Ke Dashboard
                </button>
              )}
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmitOut(e)}
            className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-4"
          >
            {error && (
              <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
                {error}
              </div>
            )}
            {notice && (
              <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100">
                {notice}
              </div>
            )}

            {renderSubmitterBanner('Pengambilan QR')}

            <div className="rounded-xl border border-[#244372] bg-[#091830] p-3">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200 mb-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Tanggal Keluar Fisik
              </label>
              <input
                type="date"
                required
                value={outDate}
                onChange={(e) => setOutDate(e.target.value)}
                className="w-full sm:w-56 rounded-lg border border-[#2C4E80] bg-[#0E2242] px-3 py-1.5 text-xs font-semibold text-white focus:border-[#C9A227] focus:outline-none"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Sesuaikan jika tanggal fisik berbeda dari tanggal PR/PO/SR.
              </p>
            </div>

            {renderDraftEditor('out', outRows, setOutRows, scanningOut, outFileRef)}

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Catatan Tambahan (Opsional)
              </label>
              <input
                type="text"
                value={outNote}
                onChange={(e) => setOutNote(e.target.value)}
                placeholder="Contoh: Kebutuhan urgent banquet / malam"
                className="w-full rounded-xl border border-[#244372] bg-[#091830] px-3 py-2 text-xs text-white placeholder-slate-400 focus:border-[#C9A227] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingOut || scanningOut || !hasSubmitterIdentity}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#C9A227] hover:bg-[#d8b33b] disabled:opacity-60 px-4 py-2.5 text-sm font-bold text-[#0B1D39] cursor-pointer"
            >
              {savingOut ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Menyimpan &amp; Mengirim Pemberitahuan...
                </>
              ) : (
                <>
                  <ArrowUpFromLine className="w-4 h-4" />
                  Catat Pengambilan Barang
                </>
              )}
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4 pb-8">
      {/* Header */}
      <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#C9A227]/15 border border-[#C9A227]/40 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5 text-[#E5C158]" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                Finance · GStore (General Store)
              </h1>
              <p className="text-xs text-slate-300">
                Keluar-masuk barang (nama &amp; qty saja) via scan PR/PO/SR atau manual, plus QR pengambilan luar jam kerja
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-400/40 bg-purple-500/15 hover:bg-purple-500/25 px-3 py-2 text-xs font-semibold text-purple-100 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              QR Barang Keluar
            </button>
            <button
              type="button"
              onClick={() => void loadState()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C4E80] bg-[#0B1D39] hover:bg-[#14305A] px-3 py-2 text-xs font-semibold text-slate-100 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
          <div className="rounded-xl border border-[#1E3A63] bg-[#091830] px-3 py-2.5">
            <p className="text-[11px] text-slate-400">Jenis Artikel</p>
            <p className="text-lg font-bold text-white">{snapshot?.summary.totalItems ?? 0}</p>
          </div>
          <div className="rounded-xl border border-[#1E3A63] bg-[#091830] px-3 py-2.5">
            <p className="text-[11px] text-slate-400">Total Qty Stok</p>
            <p className="text-lg font-bold text-[#E5C158]">{snapshot?.summary.totalQty ?? 0}</p>
          </div>
          <div className="rounded-xl border border-[#1E3A63] bg-[#091830] px-3 py-2.5">
            <p className="text-[11px] text-slate-400">Masuk Hari Ini</p>
            <p className="text-lg font-bold text-emerald-300">+{snapshot?.summary.todayInQty ?? 0}</p>
          </div>
          <div className="rounded-xl border border-[#1E3A63] bg-[#091830] px-3 py-2.5">
            <p className="text-[11px] text-slate-400">Keluar Hari Ini</p>
            <p className="text-lg font-bold text-amber-300">-{snapshot?.summary.todayOutQty ?? 0}</p>
          </div>
        </div>
      </div>

      {/* Notices */}
      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-100 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-emerald-100 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('stock')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
            activeTab === 'stock'
              ? 'bg-[#C9A227] border-[#C9A227] text-[#0B1D39]'
              : 'bg-[#0E2242] border-[#1E3A63] text-slate-200 hover:bg-[#132C52]'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          Stok Barang
        </button>
        {(canIn || canAdjust) && (
          <button
            type="button"
            onClick={() => setActiveTab('in')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
              activeTab === 'in'
                ? 'bg-emerald-500 border-emerald-400 text-[#071915]'
                : 'bg-[#0E2242] border-[#1E3A63] text-slate-200 hover:bg-[#132C52]'
            }`}
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            Barang Masuk (PR/PO)
          </button>
        )}
        {(canOut || canAdjust) && (
          <button
            type="button"
            onClick={() => setActiveTab('out')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
              activeTab === 'out'
                ? 'bg-amber-400 border-amber-300 text-[#1C1202]'
                : 'bg-[#0E2242] border-[#1E3A63] text-slate-200 hover:bg-[#132C52]'
            }`}
          >
            <ArrowUpFromLine className="w-3.5 h-3.5" />
            Barang Keluar (SR)
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('logs')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
            activeTab === 'logs'
              ? 'bg-[#C9A227] border-[#C9A227] text-[#0B1D39]'
              : 'bg-[#0E2242] border-[#1E3A63] text-slate-200 hover:bg-[#132C52]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Riwayat Keluar-Masuk
        </button>
      </div>

      {/* Stock List */}
      {activeTab === 'stock' && (
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama barang / artikel..."
              className="w-full rounded-xl border border-[#244372] bg-[#091830] pl-9 pr-3 py-2 text-xs text-white placeholder-slate-400 focus:border-[#C9A227] focus:outline-none"
            />
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10 text-xs text-slate-300 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Memuat stok GStore...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Belum ada data barang di GStore. Gunakan tab <strong>Barang Masuk (PR/PO)</strong> untuk menambahkan.
            </div>
          ) : (
            <div className="rounded-xl border border-[#1E3A63] overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-[#0B1D39] text-slate-300">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-semibold">Nama Item / Artikel</th>
                    <th className="text-right px-3 py-2.5 font-semibold w-24">Qty</th>
                    <th className="text-left px-3 py-2.5 font-semibold hidden sm:table-cell w-52">
                      Terakhir Oleh &amp; Waktu
                    </th>
                    {canAdjust && (
                      <th className="text-right px-3 py-2.5 font-semibold w-28">Aksi</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E3A63]/70">
                  {filteredItems.map((item) => {
                    const isEditing = editingItem?.id === item.id;
                    const updatedWita = formatItemUpdatedWita(
                      item.updatedAt,
                      item.updatedAtWita
                    );
                    return (
                      <tr key={item.id} className="hover:bg-[#132C52]/50">
                        <td className="px-3 py-2.5 text-white font-medium">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editingItem.name}
                              onChange={(e) =>
                                setEditingItem({ ...editingItem, name: e.target.value })
                              }
                              className="w-full rounded-lg border border-[#C9A227] bg-[#091830] px-2 py-1 text-xs text-white"
                            />
                          ) : (
                            <div>
                              <p>{item.name}</p>
                              {(item.lastInDate || item.lastOutDate) && (
                                <p className="text-[10px] text-slate-300 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                                  {item.lastInDate && (
                                    <span className="text-emerald-300">
                                      Tgl Masuk: {formatDateIdShort(item.lastInDate)}
                                    </span>
                                  )}
                                  {item.lastOutDate && (
                                    <span className="text-amber-300">
                                      Tgl Keluar: {formatDateIdShort(item.lastOutDate)}
                                    </span>
                                  )}
                                </p>
                              )}
                              <p className="sm:hidden text-[10px] text-slate-400 mt-0.5">
                                {item.updatedByName || 'Tidak tercatat'} · {updatedWita}
                              </p>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-[#E5C158]">
                          {isEditing ? (
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={editingItem.qty}
                              onChange={(e) =>
                                setEditingItem({ ...editingItem, qty: e.target.value })
                              }
                              className="w-20 rounded-lg border border-[#C9A227] bg-[#091830] px-2 py-1 text-right text-xs text-white"
                            />
                          ) : (
                            item.qty
                          )}
                        </td>
                        <td className="px-3 py-2.5 hidden sm:table-cell">
                          <p className="text-[11px] font-semibold text-slate-100 truncate">
                            {item.updatedByName || 'Tidak tercatat'}
                            {item.updatedByDepartment && item.updatedByDepartment !== '-'
                              ? ` (${item.updatedByDepartment})`
                              : ''}
                          </p>
                          <p className="text-[10px] text-slate-400">Input: {updatedWita}</p>
                        </td>
                        {canAdjust && (
                          <td className="px-3 py-2.5 text-right">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={savingEdit}
                                  onClick={() => void handleSaveEdit()}
                                  className="rounded-lg bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-[#071915] cursor-pointer"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingItem(null)}
                                  className="rounded-lg border border-slate-500/40 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : confirmDeleteId === item.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteItem(item.id)}
                                  className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-slate-500/40 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label="Edit item"
                                  onClick={() =>
                                    setEditingItem({
                                      id: item.id,
                                      name: item.name,
                                      qty: String(item.qty),
                                    })
                                  }
                                  className="rounded-lg border border-[#2C4E80] p-1.5 text-slate-200 hover:bg-[#1A3866] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Hapus item"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  className="rounded-lg border border-rose-500/35 p-1.5 text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Barang Masuk Form */}
      {activeTab === 'in' && (canIn || canAdjust) && (
        <form
          onSubmit={(e) => void handleSubmitIn(e)}
          className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <ArrowDownToLine className="w-4 h-4 text-emerald-300" />
            <h2 className="text-sm font-bold text-white">Input Barang Masuk (PR / PO atau Manual)</h2>
          </div>

          {renderSubmitterBanner('Barang Masuk')}

          <div className="rounded-xl border border-[#244372] bg-[#091830] p-3">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300 mb-1.5">
              <Calendar className="w-3.5 h-3.5" />
              Tanggal Masuk Fisik
            </label>
            <input
              type="date"
              required
              value={inDate}
              onChange={(e) => setInDate(e.target.value)}
              className="w-full sm:w-56 rounded-lg border border-[#2C4E80] bg-[#0E2242] px-3 py-1.5 text-xs font-semibold text-white focus:border-[#C9A227] focus:outline-none"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Sesuaikan jika tanggal fisik berbeda dari tanggal PR/PO/SR.
            </p>
          </div>

          {renderDraftEditor('in', inRows, setInRows, scanningIn, inFileRef)}

          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              value={inNote}
              onChange={(e) => setInNote(e.target.value)}
              placeholder="Contoh: Penerimaan PO / barang datang"
              className="w-full rounded-xl border border-[#244372] bg-[#091830] px-3 py-2 text-xs text-white placeholder-slate-400 focus:border-[#C9A227] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={savingIn || scanningIn || !hasSubmitterIdentity}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 px-4 py-2.5 text-xs font-bold text-[#071915] cursor-pointer"
          >
            {savingIn ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Menyimpan...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Simpan Barang Masuk
              </>
            )}
          </button>
        </form>
      )}

      {/* Barang Keluar Form */}
      {activeTab === 'out' && (canOut || canAdjust) && (
        <form
          onSubmit={(e) => void handleSubmitOut(e)}
          className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowUpFromLine className="w-4 h-4 text-amber-300" />
              <h2 className="text-sm font-bold text-white">Input Barang Keluar (Store Requisition / Manual)</h2>
            </div>
            {afterHoursNow && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                <Clock className="w-3 h-3" />
                19:00–08:00 · Auto WA &amp; Email Notice
              </span>
            )}
          </div>

          {renderSubmitterBanner('Barang Keluar')}

          <div className="rounded-xl border border-[#244372] bg-[#091830] p-3">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200 mb-1.5">
              <Calendar className="w-3.5 h-3.5" />
              Tanggal Keluar Fisik
            </label>
            <input
              type="date"
              required
              value={outDate}
              onChange={(e) => setOutDate(e.target.value)}
              className="w-full sm:w-56 rounded-lg border border-[#2C4E80] bg-[#0E2242] px-3 py-1.5 text-xs font-semibold text-white focus:border-[#C9A227] focus:outline-none"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Sesuaikan jika tanggal fisik berbeda dari tanggal PR/PO/SR.
            </p>
          </div>

          {renderDraftEditor('out', outRows, setOutRows, scanningOut, outFileRef)}

          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              value={outNote}
              onChange={(e) => setOutNote(e.target.value)}
              placeholder="Contoh: Diambil oleh Pool Bar / Departemen"
              className="w-full rounded-xl border border-[#244372] bg-[#091830] px-3 py-2 text-xs text-white placeholder-slate-400 focus:border-[#C9A227] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={savingOut || scanningOut || !hasSubmitterIdentity}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 px-4 py-2.5 text-xs font-bold text-[#1C1202] cursor-pointer"
          >
            {savingOut ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Menyimpan...
              </>
            ) : (
              <>
                <ArrowUpFromLine className="w-4 h-4" />
                Simpan Barang Keluar
              </>
            )}
          </button>
        </form>
      )}

      {/* Activity Logs */}
      {activeTab === 'logs' && (
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 space-y-2.5">
          {!snapshot || snapshot.logs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Belum ada riwayat keluar-masuk barang GStore.
            </div>
          ) : (
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {snapshot.logs.map((lg) => {
                const badge = sourceBadge(lg.source);
                const isOut = lg.action === 'out';
                const isIn = lg.action === 'in';
                return (
                  <div
                    key={lg.id}
                    className="rounded-xl border border-[#1E3A63] bg-[#091830] px-3 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-white">{lg.itemName}</span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {lg.isAfterHours && (
                          <span className="inline-flex items-center rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                            19:00–08:00
                          </span>
                        )}
                      </div>
                      {(isIn || isOut) && lg.transactionDate && (
                        <p
                          className={`text-[11px] font-semibold ${
                            isIn ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          {isIn ? 'Tgl Masuk Fisik' : 'Tgl Keluar Fisik'}:{' '}
                          {formatDateIdShort(lg.transactionDate)}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-300">
                        {lg.actorName} ({lg.actorDepartment}) · Input: {lg.timeWita}
                        {lg.note ? ` · ${lg.note}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-bold ${
                          isIn
                            ? 'text-emerald-300'
                            : isOut
                              ? 'text-amber-300'
                              : 'text-slate-200'
                        }`}
                      >
                        {lg.delta > 0 ? `+${lg.delta}` : lg.delta}
                      </p>
                      <p className="text-[10px] text-slate-400">Sisa: {lg.qtyAfter}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* QR Code Modal */}
      {qrModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#2C4E80] bg-[#0E2242] p-5 space-y-4 text-center shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">QR Code Ambil Barang GStore</h3>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-white p-4 inline-flex flex-col items-center gap-2 mx-auto print:border print:border-slate-300">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="QR Code GStore Keluar" className="w-56 h-56" />
              ) : (
                <div className="w-56 h-56 flex items-center justify-center text-slate-500 text-xs">
                  Membuat QR...
                </div>
              )}
              <div className="text-[#0B1D39]">
                <p className="text-xs font-extrabold tracking-wide">ASTON INN MATARAM</p>
                <p className="text-[11px] font-semibold">Scan untuk Ambil Barang GStore</p>
                <p className="text-[10px] text-slate-600">Wajib Login · Notice otomatis ke GStore</p>
              </div>
            </div>

            <p className="text-[11px] text-slate-300 break-all bg-[#091830] rounded-lg px-2.5 py-1.5 border border-[#1E3A63]">
              {qrCheckoutUrl}
            </p>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyQrLink()}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#2C4E80] bg-[#0B1D39] px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-[#14305A] cursor-pointer"
              >
                {copiedQrLink ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedQrLink ? 'Disalin' : 'Salin'}
              </button>
              <a
                href={qrDataUrl || '#'}
                download="qr-gstore-keluar.png"
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#2C4E80] bg-[#0B1D39] px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-[#14305A]"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#C9A227] px-2.5 py-2 text-[11px] font-bold text-[#0B1D39] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
