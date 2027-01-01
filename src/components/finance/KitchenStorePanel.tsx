import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  compressKitchenLabelImage,
  deleteKitchenItem,
  fetchKitchenStoreState,
  scanKitchenLabelInPreview,
  scanKitchenLabelOutPreview,
  submitKitchenManualIn,
  submitKitchenManualOut,
  updateKitchenItem,
  type KitchenStoreItemView,
  type KitchenStoreSnapshot,
} from '../../services/kitchenClient';
import { KitchenStoreReportPanel } from './KitchenStoreReportPanel';
import { useAppLocale } from '../../i18n/LocaleContext';

function formatExpiryBadge(item: KitchenStoreItemView): {
  label: string;
  className: string;
} {
  if (item.expiryStatus === 'expired') {
    const overdue = item.daysLeft !== null ? Math.abs(item.daysLeft) : 0;
    return {
      label: overdue > 0 ? `EXPIRED (${overdue}h lalu)` : 'EXPIRED',
      className: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
    };
  }
  if (item.expiryStatus === 'urgent') {
    return {
      label: item.daysLeft === 0 ? 'EXP HARI INI' : `H-${item.daysLeft}`,
      className: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
    };
  }
  if (item.expiryStatus === 'safe' && item.daysLeft !== null) {
    return {
      label: `Aman · ${item.daysLeft} hari`,
      className: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35',
    };
  }
  return {
    label: 'Tgl Exp belum terbaca',
    className: 'bg-slate-600/25 text-slate-300 border-slate-400/30',
  };
}

function formatDateId(iso: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '-';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export const KitchenStorePanel: React.FC = () => {
  const { t } = useAppLocale();
  const [snapshot, setSnapshot] = useState<KitchenStoreSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanningMode, setScanningMode] = useState<'in' | 'out' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'active' | 'urgent' | 'all'>('active');
  const [showLogs, setShowLogs] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [previewImg, setPreviewImg] = useState<{ src: string; title: string } | null>(null);
  const [editingItem, setEditingItem] = useState<{
    id: string;
    itemName: string;
    prepDate: string;
    expiryDate: string;
    qty: string;
    notes: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Pending review/manual entry modal (used for both OCR verification before submit and direct manual input)
  const [entryModal, setEntryModal] = useState<{
    mode: 'in' | 'out';
    source: 'manual' | 'scan';
    itemName: string;
    expiryDate: string;
    prepDate: string;
    prepTime: string;
    rawPrepText: string;
    rawExpiryText: string;
    qty: string;
    notes: string;
    photoDataUrl: string;
    confidence?: 'high' | 'medium' | 'low';
  } | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);

  const inInputRef = useRef<HTMLInputElement | null>(null);
  const outInputRef = useRef<HTMLInputElement | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await fetchKitchenStoreState();
      setSnapshot(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat Kitchen Store.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handlePhotoSelected = async (
    mode: 'in' | 'out',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanningMode(mode);
    setError(null);
    setNotice(null);
    try {
      const dataUrl = await compressKitchenLabelImage(file);
      const res =
        mode === 'in'
          ? await scanKitchenLabelInPreview(dataUrl)
          : await scanKitchenLabelOutPreview(dataUrl);
      setEntryModal({
        mode,
        source: 'scan',
        itemName: res.scan.itemName || '',
        expiryDate: res.scan.expiryDate || '',
        prepDate: res.scan.prepDate || '',
        prepTime: res.scan.prepTime || '',
        rawPrepText: res.scan.rawPrepText || '',
        rawExpiryText: res.scan.rawExpiryText || '',
        qty: '1',
        notes: res.scan.notes || '',
        photoDataUrl: dataUrl,
        confidence: res.scan.confidence,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memproses foto label. Coba ulangi lebih jelas.'
      );
    } finally {
      setScanningMode(null);
    }
  };

  const openManualInputModal = (mode: 'in' | 'out' = 'in') => {
    setError(null);
    setNotice(null);
    setEntryModal({
      mode,
      source: 'manual',
      itemName: '',
      expiryDate: '',
      prepDate: '',
      prepTime: '',
      rawPrepText: '',
      rawExpiryText: '',
      qty: '1',
      notes: '',
      photoDataUrl: '',
      confidence: 'high',
    });
  };

  const handleConfirmEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryModal) return;
    const cleanName = entryModal.itemName.trim();
    if (!cleanName) {
      setError('Nama barang wajib diisi.');
      return;
    }
    const qtyNum = Math.max(1, Math.min(9999, Math.round(Number(entryModal.qty) || 1)));
    setSavingEntry(true);
    setError(null);
    setNotice(null);
    try {
      if (entryModal.mode === 'in') {
        const res = await submitKitchenManualIn({
          itemName: cleanName,
          expiryDate: entryModal.expiryDate.trim() || null,
          prepDate: entryModal.prepDate.trim() || null,
          prepTime: entryModal.prepTime || undefined,
          rawPrepText: entryModal.rawPrepText || undefined,
          rawExpiryText: entryModal.rawExpiryText || undefined,
          qty: qtyNum,
          notes: entryModal.notes.trim() || undefined,
          photoDataUrl: entryModal.photoDataUrl || undefined,
          confidence: entryModal.confidence,
          source: entryModal.source,
        });
        setSnapshot(res.snapshot);
        const prepTxt = res.item.prepDate
          ? ` · Prep: ${formatDateId(res.item.prepDate)}${res.item.prepTime ? ` ${res.item.prepTime}` : ''}`
          : '';
        setNotice(
          `✅ Masuk (+${qtyNum}): ${res.item.itemName}${prepTxt} · Exp: ${formatDateId(res.item.expiryDate)} · Stok: ${res.item.qty}`
        );
      } else {
        const res = await submitKitchenManualOut({
          itemName: cleanName,
          expiryDate: entryModal.expiryDate.trim() || null,
          qty: qtyNum,
          source: entryModal.source,
        });
        setSnapshot(res.snapshot);
        setNotice(
          `📤 Keluar (-${qtyNum}): ${res.item.itemName} · Exp: ${formatDateId(res.item.expiryDate)} · Sisa stok: ${res.item.qty}`
        );
      }
      setEntryModal(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan data Kitchen Store.'
      );
    } finally {
      setSavingEntry(false);
    }
  };

  const handleQuickQty = async (item: KitchenStoreItemView, delta: number) => {
    setError(null);
    try {
      const nextQty = Math.max(0, item.qty + delta);
      const snap = await updateKitchenItem(item.id, { qty: nextQty });
      setSnapshot(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah jumlah.');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSavingEdit(true);
    setError(null);
    try {
      const snap = await updateKitchenItem(editingItem.id, {
        itemName: editingItem.itemName.trim(),
        prepDate: editingItem.prepDate.trim() || null,
        expiryDate: editingItem.expiryDate.trim() || null,
        qty: Math.max(0, Number(editingItem.qty) || 0),
        notes: editingItem.notes.trim(),
      });
      setSnapshot(snap);
      setEditingItem(null);
      setNotice('Perubahan item Kitchen Store disimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (item: KitchenStoreItemView) => {
    setError(null);
    try {
      const snap = await deleteKitchenItem(item.id);
      setSnapshot(snap);
      setNotice(`Item "${item.itemName}" dihapus.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus item.');
    }
  };

  const filteredItems = useMemo(() => {
    if (!snapshot) return [];
    const q = search.trim().toLowerCase();
    return snapshot.items.filter((it) => {
      if (filterMode === 'active' && (it.status !== 'active' || it.qty <= 0)) return false;
      if (
        filterMode === 'urgent' &&
        (it.status !== 'active' ||
          it.qty <= 0 ||
          (it.expiryStatus !== 'expired' && it.expiryStatus !== 'urgent'))
      ) {
        return false;
      }
      if (q && !it.itemName.toLowerCase().includes(q) && !(it.expiryDate || '').includes(q)) {
        return false;
      }
      return true;
    });
  }, [snapshot, search, filterMode]);

  const urgentCount =
    (snapshot?.summary.expiredCount ?? 0) + (snapshot?.summary.expiringSoonCount ?? 0);

  return (
    <div className="space-y-4">
      {/* Hidden native camera/file inputs */}
      <input
        ref={inInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handlePhotoSelected('in', e)}
        className="hidden"
      />
      <input
        ref={outInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handlePhotoSelected('out', e)}
        className="hidden"
      />

      {/* Zero-Typing Camera Actions */}
      <section className="print:hidden rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              Kitchen Store — Scan Label &amp; Input Manual
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Foto label otomatis membaca <strong>Nama</strong>, <strong>Exp Date</strong>, dan <strong>Qty</strong> untuk Anda <strong>cek &amp; edit dulu sebelum submit</strong>. Tersedia juga input manual langsung.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadState()}
            disabled={loading || Boolean(scanningMode)}
            className="min-h-[36px] px-3 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-slate-200 hover:bg-[#193768] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            disabled={Boolean(scanningMode)}
            onClick={() => inInputRef.current?.click()}
            className="min-h-[76px] rounded-2xl border border-emerald-400/50 bg-emerald-600/20 hover:bg-emerald-600/30 disabled:opacity-60 px-4 py-3 flex items-center justify-center gap-3 text-left transition-colors cursor-pointer"
          >
            {scanningMode === 'in' ? (
              <Loader2 className="w-7 h-7 text-emerald-300 animate-spin shrink-0" />
            ) : (
              <span className="w-11 h-11 rounded-xl bg-emerald-500 text-[#081428] flex items-center justify-center shrink-0">
                <Camera className="w-5 h-5" />
              </span>
            )}
            <div>
              <p className="text-sm font-bold text-white">
                {scanningMode === 'in' ? 'Membaca Label Masuk...' : 'Foto Barang Masuk'}
              </p>
              <p className="text-[11px] text-emerald-200">
                Scan lalu cek &amp; edit sebelum simpan
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={Boolean(scanningMode)}
            onClick={() => outInputRef.current?.click()}
            className="min-h-[76px] rounded-2xl border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-60 px-4 py-3 flex items-center justify-center gap-3 text-left transition-colors cursor-pointer"
          >
            {scanningMode === 'out' ? (
              <Loader2 className="w-7 h-7 text-amber-300 animate-spin shrink-0" />
            ) : (
              <span className="w-11 h-11 rounded-xl bg-amber-400 text-[#081428] flex items-center justify-center shrink-0">
                <Camera className="w-5 h-5" />
              </span>
            )}
            <div>
              <p className="text-sm font-bold text-white">
                {scanningMode === 'out' ? 'Membaca Label Keluar...' : 'Foto Barang Keluar'}
              </p>
              <p className="text-[11px] text-amber-200">
                Scan lalu cek &amp; edit sebelum kurangi stok
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={Boolean(scanningMode)}
            onClick={() => openManualInputModal('in')}
            className="min-h-[76px] rounded-2xl border border-[#D4A853]/50 bg-[#D4A853]/15 hover:bg-[#D4A853]/25 disabled:opacity-60 px-4 py-3 flex items-center justify-center gap-3 text-left transition-colors cursor-pointer"
          >
            <span className="w-11 h-11 rounded-xl bg-[#D4A853] text-[#081428] flex items-center justify-center shrink-0">
              <Plus className="w-5 h-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-white">Input Manual</p>
              <p className="text-[11px] text-[#E7C675]">
                Isi nama, exp date &amp; qty langsung
              </p>
            </div>
          </button>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-emerald-100 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-100 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Summary KPI Bar */}
      {snapshot && !showReport && (
        <div className="print:hidden grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 p-3">
            <p className="text-[11px] text-rose-200 font-semibold">Expired</p>
            <p className="text-xl font-bold text-white tabular-nums mt-0.5">
              {snapshot.summary.expiredCount}
            </p>
          </div>
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3">
            <p className="text-[11px] text-amber-200 font-semibold">Reminder ≤ H-7</p>
            <p className="text-xl font-bold text-white tabular-nums mt-0.5">
              {snapshot.summary.expiringSoonCount}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3">
            <p className="text-[11px] text-emerald-200 font-semibold">Total Stok Aktif</p>
            <p className="text-xl font-bold text-white tabular-nums mt-0.5">
              {snapshot.summary.totalActiveQty}
            </p>
          </div>
        </div>
      )}

      {/* Filter & Search */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'active', label: `${t('Aktif', 'Active')} (${snapshot?.summary.totalActiveItems ?? 0})` },
              { id: 'urgent', label: `H-7 / Expired (${urgentCount})` },
              { id: 'all', label: t('Semua', 'All') },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setShowReport(false);
                setFilterMode(f.id);
              }}
              className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                !showReport && filterMode === f.id
                  ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
              }`}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setShowReport(false);
              setShowLogs((v) => !v);
            }}
            className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              !showReport && showLogs
                ? 'bg-sky-500 border-sky-400 text-[#081428]'
                : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>{t('Riwayat', 'History')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowReport((v) => !v)}
            className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              showReport
                ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('Laporan & Cetak', 'Print Report')}</span>
          </button>
        </div>

        {!showReport && (
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Cari nama bumbu / daging / tgl...', 'Search item / expiry date...')}
              className="w-full min-h-[36px] pl-9 pr-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
            />
          </div>
        )}
      </div>

      {/* Print Report View */}
      {showReport ? (
        <KitchenStoreReportPanel snapshot={snapshot} />
      ) : loading && !snapshot ? (
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-8 text-center text-xs text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#E7C675]" />
          {t('Memuat Kitchen Store...', 'Loading Kitchen Store...')}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-8 text-center space-y-1">
          <p className="text-sm font-semibold text-white">Belum ada item yang cocok</p>
          <p className="text-xs text-slate-400">
            Tekan tombol &ldquo;Foto Barang Masuk (+1)&rdquo; untuk mulai mencatat label bahan dapur secara otomatis.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredItems.map((item) => {
            const badge = formatExpiryBadge(item);
            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-3.5 flex gap-3 ${
                  item.status === 'used'
                    ? 'border-[#1E3A63] bg-[#0B1B36]/60 opacity-75'
                    : item.expiryStatus === 'expired'
                      ? 'border-rose-400/50 bg-rose-950/25'
                      : item.expiryStatus === 'urgent'
                        ? 'border-amber-400/50 bg-amber-950/20'
                        : 'border-[#1E3A63] bg-[#0E2242]'
                }`}
              >
                {item.photoDataUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewImg({
                        src: item.photoDataUrl,
                        title: `${item.itemName} (Exp: ${formatDateId(item.expiryDate)})`,
                      })
                    }
                    className="shrink-0 cursor-pointer"
                    title="Perbesar foto label"
                  >
                    <img
                      src={item.photoDataUrl}
                      alt={item.itemName}
                      className="w-20 h-20 rounded-xl object-cover border border-[#254578]"
                    />
                  </button>
                ) : (
                  <div className="w-20 h-20 rounded-xl border border-[#254578] bg-[#132B52] flex items-center justify-center text-slate-400 shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white truncate">
                        {item.itemName}
                      </h3>
                      <p className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
                        {item.prepDate ? (
                          <span>
                            Prep: <strong className="text-slate-100">{formatDateId(item.prepDate)}</strong>
                            {item.prepTime ? ` ${item.prepTime}` : ''} ·{' '}
                          </span>
                        ) : null}
                        Use By: <strong className="text-white">{formatDateId(item.expiryDate)}</strong>
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.className}`}
                    >
                      {item.status === 'used' ? 'Habis' : badge.label}
                    </span>
                  </div>

                  {item.notes && (
                    <p className="text-[11px] text-slate-300 truncate">{item.notes}</p>
                  )}

                  <p className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {item.updatedByName} · {item.updatedTimeWita}
                    </span>
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleQuickQty(item, -1)}
                        className="w-7 h-7 rounded-lg border border-[#254578] bg-[#132B52] text-slate-100 hover:bg-[#193768] flex items-center justify-center cursor-pointer"
                        title="Kurangi 1"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="min-w-[34px] text-center text-sm font-bold text-white tabular-nums">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleQuickQty(item, 1)}
                        className="w-7 h-7 rounded-lg border border-[#254578] bg-[#132B52] text-slate-100 hover:bg-[#193768] flex items-center justify-center cursor-pointer"
                        title="Tambah 1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingItem({
                            id: item.id,
                            itemName: item.itemName,
                            prepDate: item.prepDate || '',
                            expiryDate: item.expiryDate || '',
                            qty: String(item.qty),
                            notes: item.notes || '',
                          })
                        }
                        className="w-7 h-7 rounded-lg border border-[#254578] bg-[#132B52] text-[#E7C675] hover:bg-[#193768] flex items-center justify-center cursor-pointer"
                        title="Edit manual jika tulisan kurang jelas"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        className="w-7 h-7 rounded-lg border border-rose-500/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25 flex items-center justify-center cursor-pointer"
                        title="Hapus item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Activity Log */}
      {!showReport && showLogs && snapshot && (
        <section className="print:hidden rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 space-y-2.5">
          <h3 className="text-sm font-bold text-white">Riwayat Aktivitas Kitchen Store</h3>
          {snapshot.logs.length === 0 ? (
            <p className="text-xs text-slate-400">Belum ada aktivitas tercatat.</p>
          ) : (
            <div className="divide-y divide-[#1E3A63] max-h-72 overflow-y-auto">
              {snapshot.logs.map((log) => (
                <div key={log.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span
                      className={`font-bold ${
                        log.action === 'in'
                          ? 'text-emerald-300'
                          : log.action === 'out'
                            ? 'text-amber-300'
                            : log.action === 'delete'
                              ? 'text-rose-300'
                              : 'text-sky-300'
                      }`}
                    >
                      {log.action === 'in'
                        ? '+1 MASUK'
                        : log.action === 'out'
                          ? '-1 KELUAR'
                          : log.action === 'delete'
                            ? 'HAPUS'
                            : 'EDIT'}
                    </span>{' '}
                    <span className="font-semibold text-white">{log.itemName}</span>
                    {log.expiryDate && (
                      <span className="text-slate-400"> · Exp {formatDateId(log.expiryDate)}</span>
                    )}
                    <p className="text-[11px] text-slate-400">
                      {log.actorName} · {log.note || ''}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="text-[11px] font-mono text-slate-300">{log.timeWita}</span>
                    <p className="text-[10px] text-slate-400">Sisa: {log.qtyAfter}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Pre-Submit Review (OCR) & Manual Input Modal */}
      {entryModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleConfirmEntry(e)}
            className="w-full max-w-lg rounded-2xl border border-[#254578] bg-[#0E2242] p-5 space-y-3.5 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {entryModal.source === 'scan'
                    ? entryModal.mode === 'in'
                      ? 'Periksa Hasil Baca — Barang Masuk'
                      : 'Periksa Hasil Baca — Barang Keluar'
                    : entryModal.mode === 'in'
                      ? 'Input Manual Barang Masuk'
                      : 'Input Manual Barang Keluar'}
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  {entryModal.source === 'scan'
                    ? 'Cek terlebih dahulu sebelum submit. Ubah jika nama, tanggal exp, atau qty salah terbaca.'
                    : 'Masukkan nama barang, tanggal expired, dan jumlah stok.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEntryModal(null)}
                className="text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {entryModal.source === 'manual' && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEntryModal({ ...entryModal, mode: 'in' })}
                  className={`min-h-[36px] rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    entryModal.mode === 'in'
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                      : 'border-[#254578] bg-[#0B1B36] text-slate-300'
                  }`}
                >
                  Barang Masuk (+)
                </button>
                <button
                  type="button"
                  onClick={() => setEntryModal({ ...entryModal, mode: 'out' })}
                  className={`min-h-[36px] rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    entryModal.mode === 'out'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                      : 'border-[#254578] bg-[#0B1B36] text-slate-300'
                  }`}
                >
                  Barang Keluar (-)
                </button>
              </div>
            )}

            {entryModal.source === 'scan' && entryModal.photoDataUrl && (
              <div className="flex items-center gap-3 rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewImg({
                      src: entryModal.photoDataUrl,
                      title: entryModal.itemName || 'Foto Label',
                    })
                  }
                  className="shrink-0 cursor-pointer"
                  title="Perbesar foto"
                >
                  <img
                    src={entryModal.photoDataUrl}
                    alt="Preview label"
                    className="w-16 h-16 rounded-lg object-cover border border-[#254578]"
                  />
                </button>
                <div className="min-w-0 space-y-1 text-[11px]">
                  <span
                    className={`inline-block px-2 py-0.5 rounded border font-bold text-[10px] ${
                      entryModal.confidence === 'high'
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                        : entryModal.confidence === 'medium'
                          ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                          : 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                    }`}
                  >
                    Akurasi Baca:{' '}
                    {entryModal.confidence === 'high'
                      ? 'Tinggi'
                      : entryModal.confidence === 'medium'
                        ? 'Sedang — Cek Ulang'
                        : 'Rendah — Mohon Koreksi'}
                  </span>
                  {entryModal.rawExpiryText && (
                    <p className="text-slate-300 truncate">
                      Teks Exp terbaca: <strong className="text-white">{entryModal.rawExpiryText}</strong>
                    </p>
                  )}
                  {entryModal.rawPrepText && (
                    <p className="text-slate-400 truncate">
                      Teks Prep terbaca: {entryModal.rawPrepText}
                    </p>
                  )}
                </div>
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-xs text-slate-300 font-semibold">Nama Barang *</span>
              <input
                type="text"
                required
                placeholder="contoh: Beef Rendang / Chicken Stock"
                value={entryModal.itemName}
                onChange={(e) => setEntryModal({ ...entryModal, itemName: e.target.value })}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="text-xs text-slate-300 font-semibold">Exp Date (Use By)</span>
                <input
                  type="date"
                  value={entryModal.expiryDate}
                  onChange={(e) => setEntryModal({ ...entryModal, expiryDate: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-300 font-semibold">Qty *</span>
                <input
                  type="number"
                  required
                  min={1}
                  max={9999}
                  value={entryModal.qty}
                  onChange={(e) => setEntryModal({ ...entryModal, qty: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                />
              </label>
            </div>

            {entryModal.mode === 'in' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Tanggal PREP (Opsional)</span>
                  <input
                    type="date"
                    value={entryModal.prepDate}
                    onChange={(e) => setEntryModal({ ...entryModal, prepDate: e.target.value })}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Catatan (Opsional)</span>
                  <input
                    type="text"
                    placeholder="contoh: Chiller 2"
                    value={entryModal.notes}
                    onChange={(e) => setEntryModal({ ...entryModal, notes: e.target.value })}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                  />
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEntryModal(null)}
                className="min-h-[40px] px-4 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEntry || !entryModal.itemName.trim()}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 ${
                  entryModal.mode === 'in'
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-[#081428]'
                    : 'bg-amber-400 hover:bg-amber-300 text-[#081428]'
                }`}
              >
                {savingEntry && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {entryModal.mode === 'in' ? 'Simpan Barang Masuk' : 'Simpan Barang Keluar'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manual Edit Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            className="w-full max-w-md rounded-2xl border border-[#254578] bg-[#0E2242] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Koreksi Manual Item</h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-slate-300">Nama Item</span>
              <input
                type="text"
                required
                value={editingItem.itemName}
                onChange={(e) => setEditingItem({ ...editingItem, itemName: e.target.value })}
                className="w-full min-h-[38px] px-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">Tanggal PREP</span>
                <input
                  type="date"
                  value={editingItem.prepDate}
                  onChange={(e) => setEditingItem({ ...editingItem, prepDate: e.target.value })}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">Use By / Expired</span>
                <input
                  type="date"
                  value={editingItem.expiryDate}
                  onChange={(e) => setEditingItem({ ...editingItem, expiryDate: e.target.value })}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">Jumlah (Qty)</span>
                <input
                  type="number"
                  min={0}
                  value={editingItem.qty}
                  onChange={(e) => setEditingItem({ ...editingItem, qty: e.target.value })}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-slate-300">Catatan</span>
              <input
                type="text"
                value={editingItem.notes}
                onChange={(e) => setEditingItem({ ...editingItem, notes: e.target.value })}
                className="w-full min-h-[38px] px-3 rounded-xl border border-[#254578] bg-[#0B1B36] text-xs text-white"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="min-h-[38px] px-4 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="min-h-[38px] px-4 rounded-xl bg-[#D4A853] text-xs font-bold text-[#081428] cursor-pointer disabled:opacity-50"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Zoom Preview Modal */}
      {previewImg && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <div
            className="max-w-lg w-full rounded-2xl border border-[#254578] bg-[#0B1B36] p-3 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-xs font-semibold text-white truncate">{previewImg.title}</p>
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewImg.src}
              alt={previewImg.title}
              className="w-full max-h-[75vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};
