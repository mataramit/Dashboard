import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import type { AuthUserSession } from '../../services/authClient';
import {
  createFbArticle,
  deleteFbArticle,
  deleteFbMovement,
  downloadFinanceCsvFile,
  fetchFinanceState,
  importFbArticlesCsv,
  pullFinanceFromSheets,
  recordFbAdjustment,
  recordFbStockIn,
  recordFbStockOut,
  syncFinanceSheetsNow,
  testFinanceSheetsConnection,
  updateFbArticle,
  updateFinanceSheetsConfig,
  type CsvImportSummary,
  type FbArticle,
  type FbMovement,
  type FinanceSnapshot,
} from '../../services/financeClient';
import type { SupportedLocale } from '../../types/fleet';
import { SpreadsheetSyncPanel } from '../SpreadsheetSyncPanel';

export type FinanceSubTab = 'stock' | 'in' | 'out' | 'adjust' | 'settings';

interface FinanceWorkspaceProps {
  user: AuthUserSession | null;
  locale?: SupportedLocale;
}

const DEFAULT_CATEGORIES = [
  'Food',
  'Beverage',
  'Dairy',
  'Dry Goods',
  'Bar',
  'Bakery',
  'Frozen',
  'Packaging',
  'Other',
];

const DEFAULT_UNITS = [
  'Pcs',
  'Kg',
  'Gram',
  'Liter',
  'Ml',
  'Botol',
  'Kaleng',
  'Pack',
  'Box',
  'Dus',
];

const DEFAULT_DEPARTMENTS = [
  'Kitchen',
  'Bar',
  'Restaurant',
  'Banquet',
  'Breakfast',
  'Room Service',
  'Pastry',
];

function formatNumber(n: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(n);
}

function formatRupiah(n: number): string {
  return `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Math.round(n))}`;
}

function movementTypeLabel(type: FbMovement['type']): string {
  if (type === 'in') return 'Barang Masuk';
  if (type === 'out') return 'Barang Keluar';
  return 'Adjustment';
}

function movementBadgeClass(type: FbMovement['type']): string {
  if (type === 'in') {
    return 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35';
  }
  if (type === 'out') {
    return 'bg-amber-500/15 text-amber-200 border-amber-400/35';
  }
  return 'bg-sky-500/15 text-sky-200 border-sky-400/35';
}

interface ArticlePickerProps {
  articles: FbArticle[];
  selectedId: string;
  onSelect: (id: string) => void;
  label: string;
  accent?: 'emerald' | 'amber' | 'sky';
}

const MobileArticlePicker: React.FC<ArticlePickerProps> = ({
  articles,
  selectedId,
  onSelect,
  label,
  accent = 'emerald',
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const selected = useMemo(
    () => articles.find((a) => a.id === selectedId) ?? null,
    [articles, selectedId]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const active = articles.filter((a) => a.active !== false);
    if (!q) return active.slice(0, 60);
    return active
      .filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.sku.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [articles, query]);

  const ringClass =
    accent === 'amber'
      ? 'border-amber-400/50 focus-within:border-amber-400'
      : accent === 'sky'
        ? 'border-sky-400/50 focus-within:border-sky-400'
        : 'border-emerald-400/50 focus-within:border-emerald-400';

  return (
    <div className="space-y-1.5 min-w-0">
      <label className="block text-xs font-semibold text-slate-200">
        {label}
      </label>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#0B1B36] border text-left flex items-center justify-between gap-2 transition-colors ${
          open ? ringClass : 'border-[#254578] hover:border-[#D4A853]/60'
        }`}
      >
        <div className="min-w-0 flex-1">
          {selected ? (
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {selected.name}
              </p>
              <p className="text-[11px] text-slate-300 tabular-nums truncate">
                {selected.sku} · {selected.category} · Stok:{' '}
                <span className="text-[#E7C675] font-bold">
                  {formatNumber(selected.currentStock)} {selected.unit}
                </span>
              </p>
            </div>
          ) : (
            <span className="text-sm text-slate-400">
              Ketuk untuk pilih artikel F&B...
            </span>
          )}
        </div>
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-2.5 space-y-2 shadow-xl">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama, SKU, atau kategori..."
              autoFocus
              className="w-full min-h-[40px] pl-9 pr-8 py-2 rounded-lg bg-[#0E2242] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-[#1E3A63] rounded-lg border border-[#1E3A63]">
            {filtered.length === 0 ? (
              <p className="p-3 text-xs text-slate-400 text-center">
                {articles.length === 0
                  ? 'Belum ada artikel. Tambahkan dulu di menu Pengaturan.'
                  : 'Artikel tidak ditemukan.'}
              </p>
            ) : (
              filtered.map((art) => {
                const isSelected = art.id === selectedId;
                const isLow = art.minStock > 0 && art.currentStock <= art.minStock;
                return (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => {
                      onSelect(art.id);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'bg-[#193768] text-white'
                        : 'hover:bg-[#132B52] text-slate-100'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate">{art.name}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {art.sku} · {art.category}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold tabular-nums shrink-0 ${
                        isLow ? 'text-rose-300' : 'text-[#E7C675]'
                      }`}
                    >
                      {formatNumber(art.currentStock)} {art.unit}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const FinanceWorkspace: React.FC<FinanceWorkspaceProps> = ({ user }) => {
  const isOwner = Boolean(user?.isOwner);
  const perms = useMemo(() => new Set(user?.permissions ?? []), [user?.permissions]);
  const canIn = isOwner || perms.has('finance-fb-in');
  const canOut = isOwner || perms.has('finance-fb-out');
  const canAdjust = isOwner || perms.has('finance-fb-adjust');
  const canSettings = isOwner || perms.has('finance-fb-settings');
  const canVoid = canAdjust || canSettings;

  const availableTabs = useMemo(() => {
    const list: Array<{
      id: FinanceSubTab;
      label: string;
      icon: typeof Package;
      activeClass: string;
    }> = [
      {
        id: 'stock',
        label: 'Stok FB',
        icon: Package,
        activeClass: 'bg-[#D4A853] text-[#081428] border-[#D4A853]',
      },
    ];
    if (canIn) {
      list.push({
        id: 'in',
        label: 'Barang Masuk',
        icon: ArrowDownToLine,
        activeClass: 'bg-emerald-500 text-[#081428] border-emerald-400',
      });
    }
    if (canOut) {
      list.push({
        id: 'out',
        label: 'Barang Keluar',
        icon: ArrowUpFromLine,
        activeClass: 'bg-amber-500 text-[#081428] border-amber-400',
      });
    }
    if (canAdjust) {
      list.push({
        id: 'adjust',
        label: 'Adjustment',
        icon: ClipboardCheck,
        activeClass: 'bg-sky-500 text-[#081428] border-sky-400',
      });
    }
    if (canSettings) {
      list.push({
        id: 'settings',
        label: 'Pengaturan',
        icon: Settings,
        activeClass: 'bg-[#D4A853] text-[#081428] border-[#D4A853]',
      });
    }
    return list;
  }, [canAdjust, canIn, canOut, canSettings]);

  const [activeTab, setActiveTab] = useState<FinanceSubTab>(() =>
    canIn ? 'in' : canOut ? 'out' : canAdjust ? 'adjust' : 'stock'
  );
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Stock filter
  const [stockSearch, setStockSearch] = useState('');
  const [stockCategory, setStockCategory] = useState('all');
  const [stockSortBy, setStockSortBy] = useState<'name-asc' | 'name-desc' | 'stock-asc' | 'stock-desc'>('name-asc');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [hideZeroStock, setHideZeroStock] = useState(false);

  // Stock IN form state
  const [inArticleId, setInArticleId] = useState('');
  const [inQty, setInQty] = useState('');
  const [inDate, setInDate] = useState('');
  const [inRef, setInRef] = useState('');
  const [inNote, setInNote] = useState('');
  const [savingIn, setSavingIn] = useState(false);

  // Stock OUT form state
  const [outArticleId, setOutArticleId] = useState('');
  const [outQty, setOutQty] = useState('');
  const [outDate, setOutDate] = useState('');
  const [outDept, setOutDept] = useState('Kitchen');
  const [outRef, setOutRef] = useState('');
  const [outNote, setOutNote] = useState('');
  const [savingOut, setSavingOut] = useState(false);

  // Adjustment form state
  const [adjArticleId, setAdjArticleId] = useState('');
  const [adjActualStock, setAdjActualStock] = useState('');
  const [adjDate, setAdjDate] = useState('');
  const [adjRef, setAdjRef] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const [savingAdj, setSavingAdj] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'in' | 'out' | 'adjust'>('all');
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);

  // Settings: Article CRUD state
  const [artSearch, setArtSearch] = useState('');
  const [artStatusFilter, setArtStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [editingArticleId, setEditingArticleId] = useState<string | null>(null);
  const [artSku, setArtSku] = useState('');
  const [artName, setArtName] = useState('');
  const [artCategory, setArtCategory] = useState('Food');
  const [artUnit, setArtUnit] = useState('Pcs');
  const [artStock, setArtStock] = useState('');
  const [artMinStock, setArtMinStock] = useState('');
  const [artUnitCost, setArtUnitCost] = useState('');
  const [artActive, setArtActive] = useState(true);
  const [savingArt, setSavingArt] = useState(false);
  const [togglingArtId, setTogglingArtId] = useState<string | null>(null);
  const [confirmDelArtId, setConfirmDelArtId] = useState<string | null>(null);

  // Settings: CSV Import
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [updateExistingStock, setUpdateExistingStock] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [csvSummary, setCsvSummary] = useState<CsvImportSummary | null>(null);

  // Settings: Google Sheets Sync
  const [sheetsEnabled, setSheetsEnabled] = useState(false);
  const [sheetsUrl, setSheetsUrl] = useState('');
  const [sheetsSecret, setSheetsSecret] = useState('');
  const [sheetsClearSecret, setSheetsClearSecret] = useState(false);
  const [savingSheets, setSavingSheets] = useState(false);
  const [testingSheets, setTestingSheets] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [pullingSheets, setPullingSheets] = useState(false);

  const hydrateSheetsForm = useCallback((snap: FinanceSnapshot) => {
    if (!snap.sheetsSync) return;
    setSheetsEnabled(Boolean(snap.sheetsSync.enabled));
    setSheetsUrl(snap.sheetsSync.scriptUrl || '');
    setSheetsSecret('');
    setSheetsClearSecret(false);
  }, []);

  const loadState = useCallback(
    async (quiet = false) => {
      if (quiet) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await fetchFinanceState();
        setSnapshot(data);
        hydrateSheetsForm(data);
        const today = data.stats.todayDateWita;
        setInDate((prev) => prev || today);
        setOutDate((prev) => prev || today);
        setAdjDate((prev) => prev || today);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat data Finance FB Store.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [hydrateSheetsForm]
  );

  useEffect(() => {
    void loadState(false);
  }, [loadState]);

  useEffect(() => {
    if (!availableTabs.some((t) => t.id === activeTab)) {
      setActiveTab(availableTabs[0]?.id ?? 'stock');
    }
  }, [activeTab, availableTabs]);

  const articles = useMemo(() => snapshot?.articles ?? [], [snapshot?.articles]);
  const movements = useMemo(() => snapshot?.movements ?? [], [snapshot?.movements]);
  const categories = useMemo(
    () => snapshot?.categories ?? DEFAULT_CATEGORIES,
    [snapshot?.categories]
  );

  const filteredStock = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    const list = articles.filter((a) => {
      if (stockCategory !== 'all' && a.category !== stockCategory) return false;
      if (hideZeroStock && Number(a.currentStock) === 0) return false;
      if (onlyLowStock && !(a.minStock > 0 && a.currentStock <= a.minStock)) {
        return false;
      }
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.sku.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (stockSortBy === 'stock-asc') {
        const diff = Number(a.currentStock) - Number(b.currentStock);
        return diff !== 0 ? diff : a.name.localeCompare(b.name, 'id');
      }
      if (stockSortBy === 'stock-desc') {
        const diff = Number(b.currentStock) - Number(a.currentStock);
        return diff !== 0 ? diff : a.name.localeCompare(b.name, 'id');
      }
      if (stockSortBy === 'name-desc') {
        return b.name.localeCompare(a.name, 'id');
      }
      return a.name.localeCompare(b.name, 'id');
    });
    return sorted;
  }, [articles, hideZeroStock, onlyLowStock, stockCategory, stockSearch, stockSortBy]);

  const filteredSettingsArticles = useMemo(() => {
    const q = artSearch.trim().toLowerCase();
    return articles.filter((a) => {
      const isAct = a.active !== false;
      if (artStatusFilter === 'active' && !isAct) return false;
      if (artStatusFilter === 'inactive' && isAct) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.sku.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [artSearch, artStatusFilter, articles]);

  const selectedOutArticle = useMemo(
    () => articles.find((a) => a.id === outArticleId) ?? null,
    [articles, outArticleId]
  );

  const selectedAdjArticle = useMemo(
    () => articles.find((a) => a.id === adjArticleId) ?? null,
    [adjArticleId, articles]
  );

  const adjDelta = useMemo(() => {
    if (!selectedAdjArticle || adjActualStock.trim() === '') return null;
    const parsed = Number(adjActualStock.replace(',', '.'));
    if (!Number.isFinite(parsed)) return null;
    return Math.round((parsed - selectedAdjArticle.currentStock) * 1000) / 1000;
  }, [adjActualStock, selectedAdjArticle]);

  const inMovements = useMemo(
    () => movements.filter((m) => m.type === 'in').slice(0, 40),
    [movements]
  );

  const outMovements = useMemo(
    () => movements.filter((m) => m.type === 'out').slice(0, 40),
    [movements]
  );

  const adjustHistoryMovements = useMemo(() => {
    if (historyFilter === 'all') return movements.slice(0, 80);
    return movements.filter((m) => m.type === historyFilter).slice(0, 80);
  }, [historyFilter, movements]);

  // Handlers
  const handleSubmitIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const qtyNum = Number(inQty.replace(',', '.'));
    if (!inArticleId) {
      setError('Pilih artikel F&B terlebih dahulu.');
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setError('Masukkan jumlah barang masuk yang valid (> 0).');
      return;
    }
    setSavingIn(true);
    try {
      const res = await recordFbStockIn({
        articleId: inArticleId,
        qty: qtyNum,
        movementDate: inDate || undefined,
        referenceNo: inRef.trim() || undefined,
        note: inNote.trim() || undefined,
      });
      setSnapshot(res.state);
      setInQty('');
      setInRef('');
      setInNote('');
      setNotice(
        `Barang Masuk tersimpan: +${formatNumber(res.movement.qty)} ${res.article.unit} ${res.article.name}. Stok sekarang: ${formatNumber(res.article.currentStock)} ${res.article.unit}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan barang masuk.');
    } finally {
      setSavingIn(false);
    }
  };

  const handleSubmitOut = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const qtyNum = Number(outQty.replace(',', '.'));
    if (!outArticleId) {
      setError('Pilih artikel F&B terlebih dahulu.');
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setError('Masukkan jumlah barang keluar yang valid (> 0).');
      return;
    }
    setSavingOut(true);
    try {
      const res = await recordFbStockOut({
        articleId: outArticleId,
        qty: qtyNum,
        movementDate: outDate || undefined,
        department: outDept,
        referenceNo: outRef.trim() || undefined,
        note: outNote.trim() || undefined,
      });
      setSnapshot(res.state);
      setOutQty('');
      setOutRef('');
      setOutNote('');
      setNotice(
        `Barang Keluar tersimpan: -${formatNumber(res.movement.qty)} ${res.article.unit} ${res.article.name} (${outDept}). Sisa stok: ${formatNumber(res.article.currentStock)} ${res.article.unit}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan barang keluar.');
    } finally {
      setSavingOut(false);
    }
  };

  const handleSubmitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!adjArticleId || !selectedAdjArticle) {
      setError('Pilih artikel F&B yang akan di-audit.');
      return;
    }
    const actualNum = Number(adjActualStock.replace(',', '.'));
    if (adjActualStock.trim() === '' || !Number.isFinite(actualNum) || actualNum < 0) {
      setError('Masukkan stok fisik hasil audit (angka 0 atau lebih).');
      return;
    }
    if (!adjNote.trim()) {
      setError('Alasan / catatan audit wajib diisi.');
      return;
    }
    setSavingAdj(true);
    try {
      const res = await recordFbAdjustment({
        articleId: adjArticleId,
        actualStock: actualNum,
        movementDate: adjDate || undefined,
        referenceNo: adjRef.trim() || undefined,
        note: adjNote.trim(),
      });
      setSnapshot(res.state);
      setAdjActualStock('');
      setAdjRef('');
      setAdjNote('');
      const sign = res.movement.qty > 0 ? '+' : '';
      setNotice(
        `Adjustment tersimpan untuk ${res.article.name}: ${formatNumber(res.movement.beforeStock)} → ${formatNumber(res.article.currentStock)} ${res.article.unit} (${sign}${formatNumber(res.movement.qty)}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan adjustment.');
    } finally {
      setSavingAdj(false);
    }
  };

  const handleVoidMovement = async (id: string) => {
    setVoidingId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await deleteFbMovement(id);
      setSnapshot(res.state);
      setConfirmVoidId(null);
      setNotice('Mutasi dibatalkan dan stok dikembalikan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membatalkan mutasi.');
    } finally {
      setVoidingId(null);
    }
  };

  const resetArticleForm = () => {
    setEditingArticleId(null);
    setArtSku('');
    setArtName('');
    setArtCategory('Food');
    setArtUnit('Pcs');
    setArtStock('');
    setArtMinStock('');
    setArtUnitCost('');
    setArtActive(true);
  };

  const handleStartEditArticle = (art: FbArticle) => {
    setEditingArticleId(art.id);
    setArtSku(art.sku);
    setArtName(art.name);
    setArtCategory(art.category);
    setArtUnit(art.unit);
    setArtStock(String(art.currentStock));
    setArtMinStock(String(art.minStock));
    setArtUnitCost(String(art.unitCost));
    setArtActive(art.active !== false);
  };

  const handleToggleArticleActive = async (art: FbArticle) => {
    setError(null);
    setNotice(null);
    setTogglingArtId(art.id);
    const nextActive = art.active === false;
    try {
      const res = await updateFbArticle(art.id, { active: nextActive });
      setSnapshot(res.state);
      setNotice(
        nextActive
          ? `Artikel "${res.article.name}" diaktifkan kembali.`
          : `Artikel "${res.article.name}" dinonaktifkan (tidak terpakai).`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengubah status artikel.'
      );
    } finally {
      setTogglingArtId(null);
    }
  };

  const handleSaveArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!artName.trim()) {
      setError('Nama artikel F&B wajib diisi.');
      return;
    }
    setSavingArt(true);
    try {
      if (editingArticleId) {
        const res = await updateFbArticle(editingArticleId, {
          sku: artSku.trim() || undefined,
          name: artName.trim(),
          category: artCategory.trim() || 'Food',
          unit: artUnit.trim() || 'Pcs',
          minStock: Number(artMinStock.replace(',', '.')) || 0,
          unitCost: Number(artUnitCost.replace(',', '.')) || 0,
          active: artActive,
        });
        setSnapshot(res.state);
        setNotice(`Artikel "${res.article.name}" diperbarui.`);
      } else {
        const res = await createFbArticle({
          sku: artSku.trim() || undefined,
          name: artName.trim(),
          category: artCategory.trim() || 'Food',
          unit: artUnit.trim() || 'Pcs',
          currentStock: Number(artStock.replace(',', '.')) || 0,
          minStock: Number(artMinStock.replace(',', '.')) || 0,
          unitCost: Number(artUnitCost.replace(',', '.')) || 0,
        });
        setSnapshot(res.state);
        setNotice(`Artikel baru "${res.article.name}" (${res.article.sku}) ditambahkan.`);
      }
      resetArticleForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan artikel.');
    } finally {
      setSavingArt(false);
    }
  };

  const handleDeleteArticle = async (id: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await deleteFbArticle(id);
      setSnapshot(res.state);
      setConfirmDelArtId(null);
      if (editingArticleId === id) resetArticleForm();
      setNotice('Artikel F&B dihapus.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus artikel.');
    }
  };

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setNotice(null);
    setCsvSummary(null);
    setImportingCsv(true);
    try {
      const csvText = await file.text();
      const res = await importFbArticlesCsv({
        csvText,
        updateExistingStock,
      });
      setSnapshot(res.state);
      setCsvSummary(res.summary);
      setNotice(
        `Import CSV selesai: ${res.summary.createdCount} artikel baru, ${res.summary.updatedCount} diperbarui${
          res.summary.skippedCount > 0 ? `, ${res.summary.skippedCount} dilewati` : ''
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor file CSV.');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleDownloadCsv = async (endpoint: string, filename: string) => {
    setError(null);
    try {
      await downloadFinanceCsvFile(endpoint, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunduh CSV.');
    }
  };

  const handleSaveSheets = async () => {
    setSavingSheets(true);
    setError(null);
    setNotice(null);
    try {
      const res = await updateFinanceSheetsConfig({
        enabled: sheetsEnabled,
        scriptUrl: sheetsUrl.trim(),
        scriptSecret: sheetsSecret.trim() || undefined,
        clearSecret: sheetsClearSecret,
      });
      setSnapshot(res.state);
      hydrateSheetsForm(res.state);
      setNotice('Konfigurasi Spreadsheet Finance FB Store berhasil disimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi.');
    } finally {
      setSavingSheets(false);
    }
  };

  const handleTestSheets = async () => {
    setTestingSheets(true);
    setError(null);
    setNotice(null);
    try {
      const res = await testFinanceSheetsConnection();
      setSnapshot(res.state);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menguji koneksi.');
    } finally {
      setTestingSheets(false);
    }
  };

  const handleSyncSheets = async () => {
    setSyncingSheets(true);
    setError(null);
    setNotice(null);
    try {
      const res = await syncFinanceSheetsNow();
      setSnapshot(res.state);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal sinkronisasi.');
    } finally {
      setSyncingSheets(false);
    }
  };

  const handlePullSheets = async () => {
    setPullingSheets(true);
    setError(null);
    setNotice(null);
    try {
      const res = await pullFinanceFromSheets();
      setSnapshot(res.state);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memulihkan data.');
    } finally {
      setPullingSheets(false);
    }
  };

  const renderMovementCard = (m: FbMovement, showVoidButton = false) => {
    const qtyText =
      m.type === 'in'
        ? `+${formatNumber(m.qty)}`
        : m.type === 'out'
          ? `-${formatNumber(m.qty)}`
          : `${m.qty > 0 ? '+' : ''}${formatNumber(m.qty)}`;
    const qtyColor =
      m.type === 'in'
        ? 'text-emerald-300'
        : m.type === 'out'
          ? 'text-amber-300'
          : 'text-sky-300';

    return (
      <div
        key={m.id}
        className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-3 space-y-1.5 min-w-0"
      >
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${movementBadgeClass(m.type)}`}
              >
                {movementTypeLabel(m.type)}
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {m.movementDate} · {m.movementTimeWita}
              </span>
            </div>
            <p className="text-sm font-bold text-white break-words">
              {m.nameSnapshot}
            </p>
            <p className="text-[11px] text-slate-400">
              {m.skuSnapshot}
              {m.department ? ` · ${m.department}` : ''}
              {m.referenceNo ? ` · Ref: ${m.referenceNo}` : ''}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className={`text-sm font-extrabold tabular-nums ${qtyColor}`}>
              {qtyText} {m.unitSnapshot}
            </p>
            <p className="text-[10px] text-slate-400 tabular-nums">
              {formatNumber(m.beforeStock)} → {formatNumber(m.afterStock)}
            </p>
          </div>
        </div>
        {m.note && (
          <p className="text-xs text-slate-300 break-words bg-[#0E2242] rounded-lg px-2.5 py-1.5">
            {m.note}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
          <span className="truncate">Oleh: {m.actorName}</span>
          {showVoidButton && canVoid && (
            confirmVoidId === m.id ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={voidingId === m.id}
                  onClick={() => void handleVoidMovement(m.id)}
                  className="px-2 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-bold"
                >
                  {voidingId === m.id ? 'Membatalkan...' : 'Ya, Batalkan'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmVoidId(null)}
                  className="px-2 py-1 rounded-lg bg-[#132B52] text-slate-200 text-[10px]"
                >
                  Tidak
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmVoidId(m.id)}
                className="text-rose-300 hover:text-rose-200 inline-flex items-center gap-1 font-semibold"
              >
                <Trash2 className="w-3 h-3" />
                <span>Batalkan</span>
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4 pb-8">
      {/* Header */}
      <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5 text-[#E7C675]" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                  Finance · FB Store
                </h1>
                <p className="text-xs text-slate-300">
                  Pencatatan stok barang F&amp;B (Masuk, Keluar &amp; Audit)
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadState(true)}
            disabled={refreshing}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-xs font-semibold text-[#E7C675] inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        {snapshot && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-3">
              <p className="text-[11px] text-slate-400">Total Artikel</p>
              <p className="text-lg font-extrabold text-white tabular-nums">
                {snapshot.stats.activeArticles}
              </p>
            </div>
            <div className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-3">
              <p className="text-[11px] text-slate-400">Stok Menipis</p>
              <p
                className={`text-lg font-extrabold tabular-nums ${
                  snapshot.stats.lowStockCount > 0
                    ? 'text-rose-300'
                    : 'text-emerald-300'
                }`}
              >
                {snapshot.stats.lowStockCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-3">
              <p className="text-[11px] text-slate-400">Masuk Hari Ini</p>
              <p className="text-lg font-extrabold text-emerald-300 tabular-nums">
                {snapshot.stats.todayInCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-3">
              <p className="text-[11px] text-slate-400">Keluar Hari Ini</p>
              <p className="text-lg font-extrabold text-amber-300 tabular-nums">
                {snapshot.stats.todayOutCount}
              </p>
            </div>
          </div>
        )}

        {/* Sub-menu Tabs (mobile-safe 2-column grid, never overflows) */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 pt-1">
          {availableTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setError(null);
                  setNotice(null);
                }}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center sm:justify-start gap-1.5 transition-colors min-w-0 ${
                  active
                    ? tab.activeClass
                    : 'bg-[#0B1B36] border-[#254578] text-slate-200 hover:bg-[#132B52]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Feedback banners */}
      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-100 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words flex-1">{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-200 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-emerald-100 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words flex-1">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-200 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading && !snapshot ? (
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-10 flex flex-col items-center gap-3 text-slate-300">
          <Loader2 className="w-6 h-6 animate-spin text-[#E7C675]" />
          <p className="text-xs">Memuat data Finance FB Store...</p>
        </div>
      ) : (
        <>
          {/* ===================== TAB 1: STOK FB ===================== */}
          {activeTab === 'stock' && (
            <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-white">
                    Daftar Stok Barang F&amp;B
                  </h2>
                  {snapshot && snapshot.stats.totalStockValue > 0 && (
                    <p className="text-xs text-[#E7C675] font-semibold tabular-nums">
                      Estimasi Nilai Stok: {formatRupiah(snapshot.stats.totalStockValue)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleDownloadCsv(
                      '/api/finance/fb/export/stock-csv',
                      'stok-fb-store.csv'
                    )
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-xs font-semibold text-[#E7C675] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Cari artikel atau SKU..."
                    className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                  />
                </div>
                <select
                  value={stockCategory}
                  onChange={(e) => setStockCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                >
                  <option value="all">Semua Kategori</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <select
                  value={stockSortBy}
                  onChange={(e) =>
                    setStockSortBy(
                      e.target.value as 'name-asc' | 'name-desc' | 'stock-asc' | 'stock-desc'
                    )
                  }
                  aria-label="Urutkan stok"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                >
                  <option value="name-asc">Urut: Nama A–Z</option>
                  <option value="name-desc">Urut: Nama Z–A</option>
                  <option value="stock-asc">Urut: Stok Terkecil</option>
                  <option value="stock-desc">Urut: Stok Terbesar</option>
                </select>
                <label className="min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideZeroStock}
                    onChange={(e) => setHideZeroStock(e.target.checked)}
                    className="w-4 h-4 accent-[#D4A853]"
                  />
                  <span>Sembunyikan stok 0</span>
                </label>
                <label className="min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyLowStock}
                    onChange={(e) => setOnlyLowStock(e.target.checked)}
                    className="w-4 h-4 accent-[#D4A853]"
                  />
                  <span>Hanya Stok Menipis</span>
                </label>
              </div>

              {filteredStock.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#254578] bg-[#0B1B36] p-6 text-center text-xs text-slate-400">
                  {articles.length === 0
                    ? 'Belum ada artikel F&B. Tambahkan artikel manual atau upload CSV di menu Pengaturan.'
                    : 'Tidak ada artikel yang cocok dengan filter.'}
                </div>
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="space-y-2 sm:hidden">
                    {filteredStock.map((art) => {
                      const isLow = art.minStock > 0 && art.currentStock <= art.minStock;
                      const isInactive = art.active === false;
                      return (
                        <div
                          key={art.id}
                          className={`rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-3 flex items-center justify-between gap-3 ${
                            isInactive ? 'opacity-65' : ''
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-white break-words">
                              {art.name}
                              {isInactive && (
                                <span className="ml-2 text-[10px] font-medium text-slate-400">
                                  · Nonaktif
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {art.sku} · {art.category}
                              {art.minStock > 0
                                ? ` · Min ${formatNumber(art.minStock)}`
                                : ''}
                            </p>
                            {art.unitCost > 0 && (
                              <p className="text-[11px] text-slate-300 tabular-nums">
                                {formatRupiah(art.unitCost)} / {art.unit}
                              </p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <p
                              className={`text-base font-extrabold tabular-nums ${
                                isInactive
                                  ? 'text-slate-400'
                                  : isLow
                                  ? 'text-rose-300'
                                  : 'text-[#E7C675]'
                              }`}
                            >
                              {formatNumber(art.currentStock)}
                            </p>
                            <p className="text-[10px] text-slate-300">{art.unit}</p>
                            {!isInactive && isLow && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 text-[9px] font-bold">
                                Menipis
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop/Tablet table */}
                  <div className="hidden sm:block overflow-x-auto rounded-xl border border-[#1E3A63]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#0B1B36] text-slate-300 uppercase text-[10px] tracking-wider">
                        <tr>
                          <th className="px-3 py-2.5">SKU</th>
                          <th className="px-3 py-2.5">Nama Artikel</th>
                          <th className="px-3 py-2.5">Kategori</th>
                          <th className="px-3 py-2.5 text-right">Stok</th>
                          <th className="px-3 py-2.5 text-right">Min</th>
                          <th className="px-3 py-2.5 text-right">Harga</th>
                          <th className="px-3 py-2.5 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E3A63]">
                        {filteredStock.map((art) => {
                          const isLow = art.minStock > 0 && art.currentStock <= art.minStock;
                          const isInactive = art.active === false;
                          return (
                            <tr
                              key={art.id}
                              className={`hover:bg-[#132B52]/60 ${isInactive ? 'opacity-65' : ''}`}
                            >
                              <td className="px-3 py-2.5 font-mono text-slate-300 whitespace-nowrap">
                                {art.sku}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-white">
                                {art.name}
                              </td>
                              <td className="px-3 py-2.5 text-slate-300 whitespace-nowrap">
                                {art.category}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-[#E7C675] tabular-nums whitespace-nowrap">
                                {formatNumber(art.currentStock)} {art.unit}
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-400 tabular-nums whitespace-nowrap">
                                {art.minStock > 0 ? formatNumber(art.minStock) : '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right text-slate-300 tabular-nums whitespace-nowrap">
                                {art.unitCost > 0 ? formatRupiah(art.unitCost) : '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                {isInactive ? (
                                  <span className="text-[11px] font-medium text-slate-400">
                                    Nonaktif
                                  </span>
                                ) : (
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      isLow ? 'text-rose-300' : 'text-emerald-300'
                                    }`}
                                  >
                                    {isLow ? 'Menipis' : 'Aman'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ===================== TAB 2: BARANG MASUK ===================== */}
          {activeTab === 'in' && canIn && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => void handleSubmitIn(e)}
                className="rounded-2xl border border-emerald-400/40 bg-[#0E2242] p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center gap-2 border-b border-emerald-400/25 pb-3">
                  <span className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                    <ArrowDownToLine className="w-4 h-4 text-emerald-300" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-white">
                      Input Barang Masuk (Stock In)
                    </h2>
                    <p className="text-[11px] text-emerald-200/90">
                      Menambah stok artikel F&amp;B dari penerimaan / pembelian.
                    </p>
                  </div>
                </div>

                <MobileArticlePicker
                  articles={articles}
                  selectedId={inArticleId}
                  onSelect={setInArticleId}
                  label="Pilih Artikel F&B *"
                  accent="emerald"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Jumlah Masuk *
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={inQty}
                      onChange={(e) => setInQty(e.target.value)}
                      placeholder="Contoh: 10"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Tanggal Masuk
                    </label>
                    <input
                      type="date"
                      value={inDate}
                      onChange={(e) => setInDate(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      No. PO / Surat Jalan (opsional)
                    </label>
                    <input
                      type="text"
                      value={inRef}
                      onChange={(e) => setInRef(e.target.value)}
                      placeholder="Contoh: PO-2026-001"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Catatan / Supplier (opsional)
                    </label>
                    <input
                      type="text"
                      value={inNote}
                      onChange={(e) => setInNote(e.target.value)}
                      placeholder="Contoh: Supplier Segar Jaya"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingIn}
                  className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-[#081428] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {savingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowDownToLine className="w-4 h-4" />
                  )}
                  <span>Simpan Barang Masuk</span>
                </button>
              </form>

              <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 space-y-3">
                <h3 className="text-sm font-bold text-white">
                  Riwayat Barang Masuk Terbaru
                </h3>
                {inMovements.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Belum ada pencatatan barang masuk.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {inMovements.map((m) => renderMovementCard(m, canVoid))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== TAB 3: BARANG KELUAR ===================== */}
          {activeTab === 'out' && canOut && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => void handleSubmitOut(e)}
                className="rounded-2xl border border-amber-400/40 bg-[#0E2242] p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center gap-2 border-b border-amber-400/25 pb-3">
                  <span className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                    <ArrowUpFromLine className="w-4 h-4 text-amber-300" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-white">
                      Input Barang Keluar (Stock Out)
                    </h2>
                    <p className="text-[11px] text-amber-200/90">
                      Mengurangi stok artikel F&amp;B untuk pemakaian operasional.
                    </p>
                  </div>
                </div>

                <MobileArticlePicker
                  articles={articles}
                  selectedId={outArticleId}
                  onSelect={setOutArticleId}
                  label="Pilih Artikel F&B *"
                  accent="amber"
                />

                {selectedOutArticle && (
                  <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-amber-100 font-medium">
                      Sisa stok tersedia:
                    </span>
                    <span className="text-base font-extrabold text-amber-300 tabular-nums">
                      {formatNumber(selectedOutArticle.currentStock)}{' '}
                      {selectedOutArticle.unit}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Jumlah Keluar *
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={outQty}
                      onChange={(e) => setOutQty(e.target.value)}
                      placeholder="Contoh: 2"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Tanggal Keluar
                    </label>
                    <input
                      type="date"
                      value={outDate}
                      onChange={(e) => setOutDate(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Tujuan / Bagian
                    </label>
                    <select
                      value={outDept}
                      onChange={(e) => setOutDept(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white focus:outline-none focus:border-amber-400"
                    >
                      {DEFAULT_DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      No. Request / Form (opsional)
                    </label>
                    <input
                      type="text"
                      value={outRef}
                      onChange={(e) => setOutRef(e.target.value)}
                      placeholder="Contoh: REQ-012"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-200">
                    Catatan / Keperluan (opsional)
                  </label>
                  <input
                    type="text"
                    value={outNote}
                    onChange={(e) => setOutNote(e.target.value)}
                    placeholder="Contoh: Persiapan Breakfast / Event Ballroom"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingOut}
                  className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-[#081428] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {savingOut ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUpFromLine className="w-4 h-4" />
                  )}
                  <span>Simpan Barang Keluar</span>
                </button>
              </form>

              <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 space-y-3">
                <h3 className="text-sm font-bold text-white">
                  Riwayat Barang Keluar Terbaru
                </h3>
                {outMovements.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Belum ada pencatatan barang keluar.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {outMovements.map((m) => renderMovementCard(m, canVoid))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== TAB 4: ADJUSTMENT (ACCOUNTING) ===================== */}
          {activeTab === 'adjust' && canAdjust && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => void handleSubmitAdjust(e)}
                className="rounded-2xl border border-sky-400/40 bg-[#0E2242] p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center gap-2 border-b border-sky-400/25 pb-3">
                  <span className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0">
                    <ClipboardCheck className="w-4 h-4 text-sky-300" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-white">
                      Adjustment Stok (Audit Accounting)
                    </h2>
                    <p className="text-[11px] text-sky-200/90">
                      Sesuaikan stok sistem agar cocok dengan hasil hitung fisik audit.
                    </p>
                  </div>
                </div>

                <MobileArticlePicker
                  articles={articles}
                  selectedId={adjArticleId}
                  onSelect={(id) => {
                    setAdjArticleId(id);
                    const found = articles.find((a) => a.id === id);
                    setAdjActualStock(found ? String(found.currentStock) : '');
                  }}
                  label="Pilih Artikel yang Diaudit *"
                  accent="sky"
                />

                {selectedAdjArticle && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Stok Sistem
                      </p>
                      <p className="text-lg font-extrabold text-white tabular-nums">
                        {formatNumber(selectedAdjArticle.currentStock)}{' '}
                        <span className="text-xs font-semibold text-slate-300">
                          {selectedAdjArticle.unit}
                        </span>
                      </p>
                    </div>
                    <div className="rounded-xl border border-sky-400/35 bg-sky-500/10 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-sky-200">
                        Selisih
                      </p>
                      <p
                        className={`text-lg font-extrabold tabular-nums ${
                          adjDelta === null || adjDelta === 0
                            ? 'text-slate-300'
                            : adjDelta > 0
                              ? 'text-emerald-300'
                              : 'text-rose-300'
                        }`}
                      >
                        {adjDelta === null
                          ? '—'
                          : `${adjDelta > 0 ? '+' : ''}${formatNumber(adjDelta)}`}{' '}
                        <span className="text-xs font-semibold text-slate-300">
                          {selectedAdjArticle.unit}
                        </span>
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Stok Fisik Hasil Audit *
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={adjActualStock}
                      onChange={(e) => setAdjActualStock(e.target.value)}
                      placeholder="Masukkan angka fisik..."
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Tanggal Audit
                    </label>
                    <input
                      type="date"
                      value={adjDate}
                      onChange={(e) => setAdjDate(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white focus:outline-none focus:border-sky-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      No. Berita Acara Audit (opsional)
                    </label>
                    <input
                      type="text"
                      value={adjRef}
                      onChange={(e) => setAdjRef(e.target.value)}
                      placeholder="Contoh: AUD-2026-12"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Alasan / Temuan Audit *
                    </label>
                    <input
                      type="text"
                      value={adjNote}
                      onChange={(e) => setAdjNote(e.target.value)}
                      placeholder="Contoh: Selisih stock opname akhir bulan / rusak"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B1B36] border border-[#254578] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingAdj}
                  className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 text-[#081428] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {savingAdj ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ClipboardCheck className="w-4 h-4" />
                  )}
                  <span>Simpan Adjustment Audit</span>
                </button>
              </form>

              <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white">
                    Riwayat Semua Mutasi &amp; Audit
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      void handleDownloadCsv(
                        `/api/finance/fb/export/movements-csv?type=${historyFilter}`,
                        'mutasi-fb-store.csv'
                      )
                    }
                    className="min-h-[34px] px-3 rounded-lg bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-[11px] font-semibold text-[#E7C675] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Mutasi CSV</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'in', label: 'Masuk' },
                      { id: 'out', label: 'Keluar' },
                      { id: 'adjust', label: 'Adjustment' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setHistoryFilter(f.id)}
                      className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold ${
                        historyFilter === f.id
                          ? 'bg-[#D4A853] text-[#081428] border-[#D4A853]'
                          : 'bg-[#0B1B36] text-slate-300 border-[#254578]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {adjustHistoryMovements.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Belum ada riwayat mutasi pada filter ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {adjustHistoryMovements.map((m) =>
                      renderMovementCard(m, true)
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== TAB 5: PENGATURAN ===================== */}
          {activeTab === 'settings' && canSettings && (
            <div className="space-y-4">
              {/* CSV Import / Template */}
              <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-3">
                <div className="space-y-1">
                  <h2 className="text-sm sm:text-base font-bold text-white">
                    Upload Artikel via CSV
                  </h2>
                  <p className="text-xs text-slate-300">
                    1) Download format CSV awal, 2) Isi daftar artikel di Excel /
                    Google Sheets lalu simpan sebagai CSV, 3) Upload kembali di sini.
                  </p>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={updateExistingStock}
                    onChange={(e) => setUpdateExistingStock(e.target.checked)}
                    className="w-4 h-4 accent-[#D4A853]"
                  />
                  <span>Perbarui stok saat ini jika SKU sudah ada</span>
                </label>

                <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      void handleDownloadCsv(
                        '/api/finance/fb/articles/template-csv',
                        'template-artikel-fb-store.csv'
                      )
                    }
                    className="min-h-[42px] px-4 rounded-xl bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-xs font-bold text-[#E7C675] inline-flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Format CSV Awal</span>
                  </button>

                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => void handleCsvFileSelected(e)}
                  />
                  <button
                    type="button"
                    disabled={importingCsv}
                    onClick={() => csvInputRef.current?.click()}
                    className="min-h-[42px] px-4 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] disabled:bg-slate-700 disabled:text-slate-400 text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-2"
                  >
                    {importingCsv ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>{importingCsv ? 'Mengimpor...' : 'Upload File CSV'}</span>
                  </button>
                </div>

                {csvSummary && (
                  <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3 text-xs space-y-1.5">
                    <p className="font-semibold text-white">
                      Hasil Import CSV:{' '}
                      <span className="text-emerald-300">
                        {csvSummary.createdCount} baru
                      </span>{' '}
                      ·{' '}
                      <span className="text-sky-300">
                        {csvSummary.updatedCount} diperbarui
                      </span>{' '}
                      ·{' '}
                      <span className="text-amber-300">
                        {csvSummary.skippedCount} dilewati
                      </span>
                    </p>
                    {csvSummary.errors.length > 0 && (
                      <ul className="list-disc list-inside text-[11px] text-rose-200 space-y-0.5">
                        {csvSummary.errors.slice(0, 8).map((er, idx) => (
                          <li key={idx}>
                            Baris {er.row}: {er.reason}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {/* Manual Add / Edit Article Form */}
              <form
                onSubmit={(e) => void handleSaveArticle(e)}
                className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-white">
                    {editingArticleId ? 'Edit Artikel F&B' : 'Tambah Artikel Manual'}
                  </h2>
                  {editingArticleId && (
                    <button
                      type="button"
                      onClick={resetArticleForm}
                      className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Batal Edit</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Kode SKU (opsional, otomatis jika kosong)
                    </label>
                    <input
                      type="text"
                      value={artSku}
                      onChange={(e) => setArtSku(e.target.value)}
                      placeholder="Contoh: FB-001"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Nama Artikel *
                    </label>
                    <input
                      type="text"
                      value={artName}
                      onChange={(e) => setArtName(e.target.value)}
                      placeholder="Contoh: Gula Pasir Kristal"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Kategori
                    </label>
                    <input
                      list="fb-categories-list"
                      value={artCategory}
                      onChange={(e) => setArtCategory(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                    />
                    <datalist id="fb-categories-list">
                      {categories.map((cat) => (
                        <option key={cat} value={cat} />
                      ))}
                    </datalist>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Satuan
                    </label>
                    <input
                      list="fb-units-list"
                      value={artUnit}
                      onChange={(e) => setArtUnit(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                    />
                    <datalist id="fb-units-list">
                      {DEFAULT_UNITS.map((u) => (
                        <option key={u} value={u} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {!editingArticleId && (
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-200">
                        Stok Awal
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        value={artStock}
                        onChange={(e) => setArtStock(e.target.value)}
                        placeholder="0"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Minimum Stok (alert)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={artMinStock}
                      onChange={(e) => setArtMinStock(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-200">
                      Harga Satuan (IDR)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={artUnitCost}
                      onChange={(e) => setArtUnitCost(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                    />
                  </div>
                </div>

                {editingArticleId && (
                  <label className="inline-flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={artActive}
                      onChange={(e) => setArtActive(e.target.checked)}
                      className="w-4 h-4 accent-[#D4A853]"
                    />
                    <span>
                      Status artikel: <strong className={artActive ? 'text-emerald-300' : 'text-slate-400'}>{artActive ? 'Aktif (digunakan)' : 'Nonaktif (tidak terpakai)'}</strong>
                    </span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={savingArt}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] disabled:bg-slate-700 disabled:text-slate-400 text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  {savingArt ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : editingArticleId ? (
                    <Save className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span>
                    {editingArticleId ? 'Simpan Perubahan' : 'Tambah Artikel'}
                  </span>
                </button>
              </form>

              {/* Article List for Edit/Delete */}
              <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white">
                    Daftar Artikel Terdaftar ({articles.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <select
                      value={artStatusFilter}
                      onChange={(e) =>
                        setArtStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
                      }
                      aria-label="Filter status artikel"
                      className="min-h-[38px] px-2.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                    >
                      <option value="all">Semua Status</option>
                      <option value="active">Aktif</option>
                      <option value="inactive">Nonaktif</option>
                    </select>
                    <div className="relative flex-1 sm:flex-none sm:w-56">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={artSearch}
                        onChange={(e) => setArtSearch(e.target.value)}
                        placeholder="Cari artikel..."
                        className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                      />
                    </div>
                  </div>
                </div>

                {filteredSettingsArticles.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {articles.length === 0
                      ? 'Belum ada artikel terdaftar.'
                      : 'Tidak ada artikel yang cocok dengan filter status/pencarian.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {filteredSettingsArticles.map((art) => {
                      const isActive = art.active !== false;
                      return (
                        <div
                          key={art.id}
                          className={`rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-3 flex flex-wrap items-center justify-between gap-2 ${
                            isActive ? '' : 'opacity-70'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-white break-words">
                              {art.name}
                              <span
                                className={`ml-2 text-[11px] font-medium ${
                                  isActive ? 'text-emerald-300' : 'text-slate-400'
                                }`}
                              >
                                · {isActive ? 'Aktif' : 'Nonaktif'}
                              </span>
                            </p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {art.sku} · {art.category} · Stok:{' '}
                              <span className="text-[#E7C675] font-semibold">
                                {formatNumber(art.currentStock)} {art.unit}
                              </span>
                              {art.minStock > 0
                                ? ` · Min ${formatNumber(art.minStock)}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={togglingArtId === art.id}
                              onClick={() => void handleToggleArticleActive(art)}
                              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold transition disabled:opacity-50 ${
                                isActive
                                  ? 'bg-[#132B52] hover:bg-amber-500/15 border-[#254578] hover:border-amber-400/40 text-slate-300 hover:text-amber-200'
                                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/35 text-emerald-200'
                              }`}
                            >
                              {togglingArtId === art.id
                                ? '...'
                                : isActive
                                ? 'Nonaktifkan'
                                : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartEditArticle(art)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-[11px] font-semibold text-[#E7C675] inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          {confirmDelArtId === art.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleDeleteArticle(art.id)}
                                className="min-h-[34px] px-2.5 rounded-lg bg-rose-500 text-white text-[11px] font-bold"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelArtId(null)}
                                className="min-h-[34px] px-2 rounded-lg bg-[#132B52] text-slate-300 text-[11px]"
                              >
                                Batal
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDelArtId(art.id)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-[11px] font-semibold text-rose-200 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Google Spreadsheet Sync Panel */}
              <SpreadsheetSyncPanel
                mode="finance"
                config={snapshot?.sheetsSync ?? null}
                enabled={sheetsEnabled}
                webAppUrl={sheetsUrl}
                secretInput={sheetsSecret}
                clearSecret={sheetsClearSecret}
                onEnabledChange={setSheetsEnabled}
                onWebAppUrlChange={setSheetsUrl}
                onSecretInputChange={setSheetsSecret}
                onClearSecretChange={setSheetsClearSecret}
                onSaveConfig={handleSaveSheets}
                onTestConnection={handleTestSheets}
                onSyncNow={handleSyncSheets}
                onPullFromSheets={handlePullSheets}
                savingConfig={savingSheets}
                testingConnection={testingSheets}
                syncingNow={syncingSheets}
                pullingNow={pullingSheets}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
};
