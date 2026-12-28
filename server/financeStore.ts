import fs from 'fs';
import path from 'path';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from './appsScriptSync.ts';

export type FbMovementType = 'in' | 'out' | 'adjust';

export interface FbArticle {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  minStock: number;
  unitCost: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FbMovement {
  id: string;
  type: FbMovementType;
  movementDate: string; // YYYY-MM-DD WITA
  movementTimeWita: string; // HH:mm WITA
  articleId: string;
  skuSnapshot: string;
  nameSnapshot: string;
  unitSnapshot: string;
  qty: number; // positive for in/out; signed delta (after - before) for adjust
  beforeStock: number;
  afterStock: number;
  referenceNo?: string;
  department?: string;
  note?: string;
  actorKey: string;
  actorName: string;
  actorDepartment: string;
  createdAt: string;
}

export interface FbActorInfo {
  userKey: string;
  displayName: string;
  department: string;
}

export interface FinanceDatabaseState {
  articles: FbArticle[];
  movements: FbMovement[];
  sheetsSync: SheetsSyncStoredConfig;
}

export interface FinanceSnapshotStats {
  totalArticles: number;
  activeArticles: number;
  lowStockCount: number;
  totalStockValue: number;
  todayDateWita: string;
  todayInCount: number;
  todayOutCount: number;
  totalMovements: number;
  totalAdjustments: number;
}

export interface FinanceSnapshot {
  articles: FbArticle[];
  movements: FbMovement[];
  categories: string[];
  stats: FinanceSnapshotStats;
  sheetsSync?: SheetsSyncPublicConfig;
}

export interface FinanceStoreOptions {
  skipDisk?: boolean;
  initialState?: unknown;
  onChange?: (state: FinanceDatabaseState) => void;
}

export interface CsvImportSummary {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  errors: Array<{ row: number; reason: string }>;
}

const MAX_MOVEMENTS = 2000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'finance_db.json');

const IS_CLOUDFLARE_RUNTIME =
  typeof (globalThis as Record<string, unknown>).WebSocketPair !== 'undefined' ||
  (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers');

export const DEFAULT_FB_CATEGORIES = [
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

export const DEFAULT_FB_UNITS = [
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

export const DEFAULT_FB_DEPARTMENTS = [
  'Kitchen',
  'Bar',
  'Restaurant',
  'Banquet',
  'Breakfast',
  'Room Service',
  'Pastry',
];

function getWitaDateAndTime(date: Date = new Date()): {
  dateStr: string;
  timeShort: string;
  iso: string;
} {
  const witaMs = date.getTime() + 8 * 60 * 60 * 1000;
  const d = new Date(witaMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return {
    dateStr: `${yyyy}-${mm}-${dd}`,
    timeShort: `${hh}:${min} WITA`,
    iso: date.toISOString(),
  };
}

function randomId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function sanitizeSku(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function roundQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

function parseNumberLoose(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : fallback;
  }
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return fallback;

  // Support both "1,250.50" and Indonesian "1.250,50" or "2,5"
  let normalized = cleaned;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= 3) {
      normalized = cleaned.replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : fallback;
}

function sanitizeDateStr(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return fallback;
}

export const DEFAULT_FINANCE_SPREADSHEET_ID =
  '1MwNFzoq1eG1eyamZpY5NM5oeEoj1ggv90CiGEVQ522w';
export const DEFAULT_FINANCE_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbxK_HOq-jAnY2NGF-7Fzu97dEdLtziWK0EV5-ez2m5cmg5hAts43VqalqIGg1QAgcE4yg/exec';

function defaultSheetsConfig(): SheetsSyncStoredConfig {
  return {
    enabled: true,
    scriptUrl: DEFAULT_FINANCE_SHEETS_URL,
    scriptSecret: '',
  };
}

function parseCsvRows(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] || '';
  // Detect delimiter: semicolon (Indonesian Excel default) vs comma
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (next === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function escapeCsvCell(value: string | number | boolean | undefined): string {
  const str = value === undefined || value === null ? '' : String(value);
  // Mitigate formula injection when opened in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export class FinanceStore {
  private skipDisk: boolean;
  private onChange?: (state: FinanceDatabaseState) => void;
  private state: FinanceDatabaseState;

  constructor(options: FinanceStoreOptions = {}) {
    this.skipDisk = Boolean(options.skipDisk) || IS_CLOUDFLARE_RUNTIME;
    this.onChange = options.onChange;
    if (options.initialState) {
      this.state = this.normalizeState(options.initialState);
    } else if (!this.skipDisk) {
      this.state = this.loadFromDisk();
    } else {
      this.state = {
        articles: [],
        movements: [],
        sheetsSync: defaultSheetsConfig(),
      };
    }
  }

  private normalizeState(raw: unknown): FinanceDatabaseState {
    if (!raw || typeof raw !== 'object') {
      return {
        articles: [],
        movements: [],
        sheetsSync: defaultSheetsConfig(),
      };
    }
    const obj = raw as Partial<FinanceDatabaseState>;
    const articles = Array.isArray(obj.articles)
      ? obj.articles
          .filter((a): a is FbArticle => Boolean(a && typeof a === 'object' && a.id && a.name))
          .map((a) => ({
            id: sanitizeText(a.id, 100),
            sku: sanitizeSku(a.sku) || 'FB-ITEM',
            name: sanitizeText(a.name, 140),
            category: sanitizeText(a.category, 60) || 'Other',
            unit: sanitizeText(a.unit, 30) || 'Pcs',
            currentStock: Math.max(0, roundQty(parseNumberLoose(a.currentStock, 0))),
            minStock: Math.max(0, roundQty(parseNumberLoose(a.minStock, 0))),
            unitCost: Math.max(0, Math.round(parseNumberLoose(a.unitCost, 0))),
            active: a.active !== false,
            createdAt: sanitizeText(a.createdAt, 60) || new Date().toISOString(),
            updatedAt: sanitizeText(a.updatedAt, 60) || new Date().toISOString(),
            updatedBy: sanitizeText(a.updatedBy, 100) || 'System',
          }))
      : [];

    const movements = Array.isArray(obj.movements)
      ? obj.movements
          .filter(
            (m): m is FbMovement =>
              Boolean(
                m &&
                  typeof m === 'object' &&
                  m.id &&
                  (m.type === 'in' || m.type === 'out' || m.type === 'adjust')
              )
          )
          .slice(0, MAX_MOVEMENTS)
      : [];

    const parsedSync = sanitizeStoredSheetsSync(obj.sheetsSync);
    return {
      articles,
      movements,
      sheetsSync: parsedSync.scriptUrl
        ? parsedSync
        : defaultSheetsConfig(),
    };
  }

  private loadFromDisk(): FinanceDatabaseState {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        return this.normalizeState(raw);
      }
    } catch {
      // Fallback to empty state
    }
    return {
      articles: [],
      movements: [],
      sheetsSync: defaultSheetsConfig(),
    };
  }

  private commit(): void {
    if (!this.skipDisk) {
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(DATA_FILE, JSON.stringify(this.state, null, 2), 'utf8');
      } catch {
        // Non-fatal
      }
    }
    if (this.onChange) {
      this.onChange(this.state);
    }
  }

  private generateUniqueSku(name: string, preferred?: unknown): string {
    const cleaned = sanitizeSku(preferred);
    const existing = new Set(this.state.articles.map((a) => a.sku.toUpperCase()));
    if (cleaned && !existing.has(cleaned)) {
      return cleaned;
    }
    if (cleaned) {
      let n = 2;
      while (existing.has(`${cleaned}-${n}`)) n += 1;
      return `${cleaned}-${n}`;
    }
    const base = name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 3) || 'FB';
    let idx = this.state.articles.length + 1;
    while (existing.has(`FB-${base}-${String(idx).padStart(3, '0')}`)) {
      idx += 1;
    }
    return `FB-${base}-${String(idx).padStart(3, '0')}`;
  }

  getSnapshot(includeSheetsConfig = false): FinanceSnapshot {
    const now = getWitaDateAndTime();
    const articles = [...this.state.articles].sort((a, b) =>
      a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
    );
    const movements = [...this.state.movements]
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 500);

    const categorySet = new Set<string>(DEFAULT_FB_CATEGORIES);
    let activeArticles = 0;
    let lowStockCount = 0;
    let totalStockValue = 0;

    for (const a of articles) {
      if (a.category) categorySet.add(a.category);
      if (a.active !== false) {
        activeArticles += 1;
        if (a.minStock > 0 && a.currentStock <= a.minStock) {
          lowStockCount += 1;
        }
        totalStockValue += a.currentStock * a.unitCost;
      }
    }

    let todayInCount = 0;
    let todayOutCount = 0;
    let totalAdjustments = 0;
    for (const m of this.state.movements) {
      if (m.type === 'in' && m.movementDate === now.dateStr) todayInCount += 1;
      if (m.type === 'out' && m.movementDate === now.dateStr) todayOutCount += 1;
      if (m.type === 'adjust') totalAdjustments += 1;
    }

    return {
      articles,
      movements,
      categories: Array.from(categorySet),
      stats: {
        totalArticles: articles.length,
        activeArticles,
        lowStockCount,
        totalStockValue: Math.round(totalStockValue),
        todayDateWita: now.dateStr,
        todayInCount,
        todayOutCount,
        totalMovements: this.state.movements.length,
        totalAdjustments,
      },
      ...(includeSheetsConfig
        ? { sheetsSync: toPublicSheetsSync(this.state.sheetsSync) }
        : {}),
    };
  }

  // ============================================================================
  // Articles CRUD & CSV
  // ============================================================================
  createArticle(
    payload: {
      sku?: unknown;
      name?: unknown;
      category?: unknown;
      unit?: unknown;
      currentStock?: unknown;
      minStock?: unknown;
      unitCost?: unknown;
    },
    actor: FbActorInfo
  ): FbArticle {
    const name = sanitizeText(payload.name, 140);
    if (!name) {
      throw new Error('Nama artikel F&B wajib diisi.');
    }
    const rawSku = sanitizeSku(payload.sku);
    if (
      rawSku &&
      this.state.articles.some((a) => a.sku.toUpperCase() === rawSku)
    ) {
      throw new Error(`Kode SKU "${rawSku}" sudah digunakan artikel lain.`);
    }
    const now = getWitaDateAndTime();
    const sku = rawSku || this.generateUniqueSku(name);
    const currentStock = Math.max(0, roundQty(parseNumberLoose(payload.currentStock, 0)));
    const minStock = Math.max(0, roundQty(parseNumberLoose(payload.minStock, 0)));
    const unitCost = Math.max(0, Math.round(parseNumberLoose(payload.unitCost, 0)));

    const article: FbArticle = {
      id: randomId('fb-art'),
      sku,
      name,
      category: sanitizeText(payload.category, 60) || 'Food',
      unit: sanitizeText(payload.unit, 30) || 'Pcs',
      currentStock,
      minStock,
      unitCost,
      active: true,
      createdAt: now.iso,
      updatedAt: now.iso,
      updatedBy: actor.displayName,
    };

    this.state.articles.unshift(article);
    this.commit();
    return article;
  }

  updateArticle(
    articleId: string,
    payload: {
      sku?: unknown;
      name?: unknown;
      category?: unknown;
      unit?: unknown;
      minStock?: unknown;
      unitCost?: unknown;
      active?: unknown;
    },
    actor: FbActorInfo
  ): FbArticle {
    const target = this.state.articles.find((a) => a.id === articleId);
    if (!target) {
      throw new Error('Artikel F&B tidak ditemukan.');
    }
    if (payload.name !== undefined) {
      const name = sanitizeText(payload.name, 140);
      if (!name) throw new Error('Nama artikel F&B tidak boleh kosong.');
      target.name = name;
    }
    if (payload.sku !== undefined) {
      const nextSku = sanitizeSku(payload.sku);
      if (!nextSku) throw new Error('Kode SKU tidak boleh kosong.');
      if (
        nextSku !== target.sku.toUpperCase() &&
        this.state.articles.some((a) => a.id !== target.id && a.sku.toUpperCase() === nextSku)
      ) {
        throw new Error(`Kode SKU "${nextSku}" sudah dipakai artikel lain.`);
      }
      target.sku = nextSku;
    }
    if (payload.category !== undefined) {
      target.category = sanitizeText(payload.category, 60) || 'Other';
    }
    if (payload.unit !== undefined) {
      target.unit = sanitizeText(payload.unit, 30) || 'Pcs';
    }
    if (payload.minStock !== undefined) {
      target.minStock = Math.max(0, roundQty(parseNumberLoose(payload.minStock, target.minStock)));
    }
    if (payload.unitCost !== undefined) {
      target.unitCost = Math.max(0, Math.round(parseNumberLoose(payload.unitCost, target.unitCost)));
    }
    if (typeof payload.active === 'boolean') {
      target.active = payload.active;
    }
    target.updatedAt = new Date().toISOString();
    target.updatedBy = actor.displayName;
    this.commit();
    return target;
  }

  deleteArticle(articleId: string): FbArticle {
    const idx = this.state.articles.findIndex((a) => a.id === articleId);
    if (idx === -1) {
      throw new Error('Artikel F&B tidak ditemukan.');
    }
    const [removed] = this.state.articles.splice(idx, 1);
    this.commit();
    return removed;
  }

  buildArticleCsvTemplate(): string {
    const headers = [
      'sku',
      'name',
      'category',
      'unit',
      'currentStock',
      'minStock',
      'unitCost',
    ];
    const samples = [
      ['FB-001', 'Beras Premium', 'Dry Goods', 'Kg', 50, 10, 15000],
      ['FB-002', 'Susu UHT Full Cream', 'Dairy', 'Liter', 24, 6, 19500],
      ['FB-003', 'Sirup Vanilla', 'Bar', 'Botol', 8, 2, 110000],
    ];
    const lines = [
      headers.join(','),
      ...samples.map((r) => r.map(escapeCsvCell).join(',')),
    ];
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  exportStockCsv(): string {
    const headers = [
      'SKU',
      'Nama Artikel',
      'Kategori',
      'Satuan',
      'Stok Saat Ini',
      'Min Stok',
      'Harga Satuan (IDR)',
      'Nilai Stok (IDR)',
      'Status',
    ];
    const sorted = [...this.state.articles].sort((a, b) =>
      a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
    );
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...sorted.map((a) => {
        const value = Math.round(a.currentStock * a.unitCost);
        const status =
          a.active === false
            ? 'Nonaktif'
            : a.minStock > 0 && a.currentStock <= a.minStock
              ? 'Menipis'
              : 'Aman';
        return [
          a.sku,
          a.name,
          a.category,
          a.unit,
          a.currentStock,
          a.minStock,
          a.unitCost,
          value,
          status,
        ]
          .map(escapeCsvCell)
          .join(',');
      }),
    ];
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  exportMovementsCsv(opts?: {
    type?: string;
    dateFrom?: string;
    dateTo?: string;
  }): string {
    const headers = [
      'Tanggal',
      'Waktu',
      'Jenis',
      'SKU',
      'Nama Artikel',
      'Satuan',
      'Jumlah/Selisih',
      'Stok Sebelum',
      'Stok Sesudah',
      'No Referensi',
      'Departemen Tujuan',
      'Catatan',
      'Petugas',
    ];
    const rows = this.state.movements.filter((m) => {
      if (opts?.type && opts.type !== 'all' && m.type !== opts.type) return false;
      if (opts?.dateFrom && m.movementDate < opts.dateFrom) return false;
      if (opts?.dateTo && m.movementDate > opts.dateTo) return false;
      return true;
    });
    const labelType = (t: FbMovementType) =>
      t === 'in' ? 'Barang Masuk' : t === 'out' ? 'Barang Keluar' : 'Adjustment';
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((m) =>
        [
          m.movementDate,
          m.movementTimeWita,
          labelType(m.type),
          m.skuSnapshot,
          m.nameSnapshot,
          m.unitSnapshot,
          m.qty,
          m.beforeStock,
          m.afterStock,
          m.referenceNo || '',
          m.department || '',
          m.note || '',
          m.actorName,
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  importArticlesFromCsv(
    csvText: string,
    actor: FbActorInfo,
    opts?: { updateExistingStock?: boolean }
  ): CsvImportSummary {
    if (typeof csvText !== 'string' || !csvText.trim()) {
      throw new Error('Isi file CSV kosong.');
    }
    const rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      throw new Error('File CSV minimal harus berisi header dan 1 baris data artikel.');
    }

    const headerRow = rows[0].map(normalizeHeaderKey);
    const colIndex = (aliases: string[]): number =>
      headerRow.findIndex((h) => aliases.includes(h));

    const idxSku = colIndex(['sku', 'kode', 'code', 'kodebarang', 'kodeartikel']);
    const idxName = colIndex(['name', 'nama', 'namaartikel', 'namabarang', 'artikel', 'item']);
    const idxCat = colIndex(['category', 'kategori', 'group', 'grup']);
    const idxUnit = colIndex(['unit', 'satuan', 'uom']);
    const idxStock = colIndex(['currentstock', 'stok', 'stock', 'stokawal', 'qty', 'jumlah']);
    const idxMin = colIndex(['minstock', 'minstok', 'minimum', 'stokminimum', 'reorder']);
    const idxCost = colIndex(['unitcost', 'harga', 'hargasatuan', 'cost', 'hpp', 'price']);

    if (idxName === -1) {
      throw new Error(
        'Kolom "name" / "nama" tidak ditemukan di CSV. Silakan download format CSV awal terlebih dahulu.'
      );
    }

    const now = getWitaDateAndTime();
    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const errors: Array<{ row: number; reason: string }> = [];

    const bySku = new Map<string, FbArticle>();
    for (const art of this.state.articles) {
      bySku.set(art.sku.toUpperCase(), art);
    }

    for (let r = 1; r < rows.length; r += 1) {
      const cells = rows[r];
      const rowNum = r + 1;
      const name = sanitizeText(cells[idxName] ?? '', 140);
      if (!name) {
        skippedCount += 1;
        errors.push({ row: rowNum, reason: 'Nama artikel kosong.' });
        continue;
      }

      const rawSku = idxSku >= 0 ? sanitizeSku(cells[idxSku] ?? '') : '';
      const category = idxCat >= 0 ? sanitizeText(cells[idxCat] ?? '', 60) || 'Food' : 'Food';
      const unit = idxUnit >= 0 ? sanitizeText(cells[idxUnit] ?? '', 30) || 'Pcs' : 'Pcs';
      const stockRaw = idxStock >= 0 ? cells[idxStock] ?? '' : '';
      const stockVal = Math.max(0, roundQty(parseNumberLoose(stockRaw, 0)));
      const minStockVal =
        idxMin >= 0 ? Math.max(0, roundQty(parseNumberLoose(cells[idxMin] ?? '', 0))) : 0;
      const unitCostVal =
        idxCost >= 0 ? Math.max(0, Math.round(parseNumberLoose(cells[idxCost] ?? '', 0))) : 0;

      const existing = rawSku ? bySku.get(rawSku) : undefined;
      if (existing) {
        existing.name = name;
        if (idxCat >= 0 && cells[idxCat]) existing.category = category;
        if (idxUnit >= 0 && cells[idxUnit]) existing.unit = unit;
        if (idxMin >= 0 && cells[idxMin] !== '') existing.minStock = minStockVal;
        if (idxCost >= 0 && cells[idxCost] !== '') existing.unitCost = unitCostVal;
        if (opts?.updateExistingStock && idxStock >= 0 && stockRaw !== '') {
          existing.currentStock = stockVal;
        }
        existing.active = true;
        existing.updatedAt = now.iso;
        existing.updatedBy = actor.displayName;
        updatedCount += 1;
      } else {
        const sku = rawSku || this.generateUniqueSku(name);
        const article: FbArticle = {
          id: randomId('fb-art'),
          sku,
          name,
          category,
          unit,
          currentStock: stockVal,
          minStock: minStockVal,
          unitCost: unitCostVal,
          active: true,
          createdAt: now.iso,
          updatedAt: now.iso,
          updatedBy: actor.displayName,
        };
        this.state.articles.unshift(article);
        bySku.set(sku.toUpperCase(), article);
        createdCount += 1;
      }
    }

    if (createdCount > 0 || updatedCount > 0) {
      this.commit();
    }
    return { createdCount, updatedCount, skippedCount, errors };
  }

  // ============================================================================
  // Stock Movements (Barang Masuk, Barang Keluar, Adjustment)
  // ============================================================================
  recordStockIn(
    payload: {
      articleId?: unknown;
      qty?: unknown;
      movementDate?: unknown;
      referenceNo?: unknown;
      department?: unknown;
      note?: unknown;
    },
    actor: FbActorInfo
  ): { article: FbArticle; movement: FbMovement } {
    const articleId = sanitizeText(payload.articleId, 100);
    const article = this.state.articles.find((a) => a.id === articleId);
    if (!article) throw new Error('Pilih artikel F&B terlebih dahulu.');
    const qty = roundQty(parseNumberLoose(payload.qty, NaN));
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error('Jumlah barang masuk harus lebih dari 0.');
    }

    const now = getWitaDateAndTime();
    const movementDate = sanitizeDateStr(payload.movementDate, now.dateStr);
    const beforeStock = article.currentStock;
    const afterStock = roundQty(beforeStock + qty);
    article.currentStock = afterStock;
    article.updatedAt = now.iso;
    article.updatedBy = actor.displayName;

    const movement: FbMovement = {
      id: randomId('fb-in'),
      type: 'in',
      movementDate,
      movementTimeWita: now.timeShort,
      articleId: article.id,
      skuSnapshot: article.sku,
      nameSnapshot: article.name,
      unitSnapshot: article.unit,
      qty,
      beforeStock,
      afterStock,
      referenceNo: sanitizeText(payload.referenceNo, 80) || undefined,
      department: sanitizeText(payload.department, 60) || undefined,
      note: sanitizeText(payload.note, 300) || undefined,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'F&B',
      createdAt: now.iso,
    };

    this.state.movements.unshift(movement);
    if (this.state.movements.length > MAX_MOVEMENTS) {
      this.state.movements.length = MAX_MOVEMENTS;
    }
    this.commit();
    return { article, movement };
  }

  recordStockOut(
    payload: {
      articleId?: unknown;
      qty?: unknown;
      movementDate?: unknown;
      referenceNo?: unknown;
      department?: unknown;
      note?: unknown;
    },
    actor: FbActorInfo
  ): { article: FbArticle; movement: FbMovement } {
    const articleId = sanitizeText(payload.articleId, 100);
    const article = this.state.articles.find((a) => a.id === articleId);
    if (!article) throw new Error('Pilih artikel F&B terlebih dahulu.');
    const qty = roundQty(parseNumberLoose(payload.qty, NaN));
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error('Jumlah barang keluar harus lebih dari 0.');
    }
    if (qty > article.currentStock) {
      throw new Error(
        `Stok "${article.name}" tidak mencukupi. Sisa stok saat ini: ${article.currentStock} ${article.unit}.`
      );
    }

    const now = getWitaDateAndTime();
    const movementDate = sanitizeDateStr(payload.movementDate, now.dateStr);
    const beforeStock = article.currentStock;
    const afterStock = Math.max(0, roundQty(beforeStock - qty));
    article.currentStock = afterStock;
    article.updatedAt = now.iso;
    article.updatedBy = actor.displayName;

    const movement: FbMovement = {
      id: randomId('fb-out'),
      type: 'out',
      movementDate,
      movementTimeWita: now.timeShort,
      articleId: article.id,
      skuSnapshot: article.sku,
      nameSnapshot: article.name,
      unitSnapshot: article.unit,
      qty,
      beforeStock,
      afterStock,
      referenceNo: sanitizeText(payload.referenceNo, 80) || undefined,
      department: sanitizeText(payload.department, 60) || undefined,
      note: sanitizeText(payload.note, 300) || undefined,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'F&B',
      createdAt: now.iso,
    };

    this.state.movements.unshift(movement);
    if (this.state.movements.length > MAX_MOVEMENTS) {
      this.state.movements.length = MAX_MOVEMENTS;
    }
    this.commit();
    return { article, movement };
  }

  recordAdjustment(
    payload: {
      articleId?: unknown;
      actualStock?: unknown;
      movementDate?: unknown;
      referenceNo?: unknown;
      note?: unknown;
    },
    actor: FbActorInfo
  ): { article: FbArticle; movement: FbMovement } {
    const articleId = sanitizeText(payload.articleId, 100);
    const article = this.state.articles.find((a) => a.id === articleId);
    if (!article) throw new Error('Pilih artikel F&B terlebih dahulu.');
    const actualStock = roundQty(parseNumberLoose(payload.actualStock, NaN));
    if (!Number.isFinite(actualStock) || actualStock < 0) {
      throw new Error('Stok fisik hasil audit harus berupa angka 0 atau lebih.');
    }
    const note = sanitizeText(payload.note, 300);
    if (!note) {
      throw new Error('Catatan / alasan audit adjustment wajib diisi.');
    }
    const beforeStock = article.currentStock;
    const delta = roundQty(actualStock - beforeStock);
    if (delta === 0) {
      throw new Error(
        `Stok fisik sama dengan stok sistem (${beforeStock} ${article.unit}). Tidak perlu adjustment.`
      );
    }

    const now = getWitaDateAndTime();
    const movementDate = sanitizeDateStr(payload.movementDate, now.dateStr);
    article.currentStock = actualStock;
    article.updatedAt = now.iso;
    article.updatedBy = actor.displayName;

    const movement: FbMovement = {
      id: randomId('fb-adj'),
      type: 'adjust',
      movementDate,
      movementTimeWita: now.timeShort,
      articleId: article.id,
      skuSnapshot: article.sku,
      nameSnapshot: article.name,
      unitSnapshot: article.unit,
      qty: delta,
      beforeStock,
      afterStock: actualStock,
      referenceNo: sanitizeText(payload.referenceNo, 80) || undefined,
      department: 'Accounting Audit',
      note,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Accounting',
      createdAt: now.iso,
    };

    this.state.movements.unshift(movement);
    if (this.state.movements.length > MAX_MOVEMENTS) {
      this.state.movements.length = MAX_MOVEMENTS;
    }
    this.commit();
    return { article, movement };
  }

  deleteMovement(movementId: string): { removed: FbMovement } {
    const idx = this.state.movements.findIndex((m) => m.id === movementId);
    if (idx === -1) {
      throw new Error('Data mutasi tidak ditemukan.');
    }
    const removed = this.state.movements[idx];
    const article = this.state.articles.find((a) => a.id === removed.articleId);
    if (article) {
      let nextStock = article.currentStock;
      if (removed.type === 'in') nextStock = roundQty(article.currentStock - removed.qty);
      else if (removed.type === 'out') nextStock = roundQty(article.currentStock + removed.qty);
      else nextStock = roundQty(article.currentStock - removed.qty);
      if (nextStock < 0) {
        throw new Error(
          `Tidak dapat membatalkan mutasi karena stok "${article.name}" akan menjadi negatif (${nextStock}).`
        );
      }
      article.currentStock = nextStock;
      article.updatedAt = new Date().toISOString();
    }
    this.state.movements.splice(idx, 1);
    this.commit();
    return { removed };
  }

  // ============================================================================
  // Google Sheets Sync
  // ============================================================================
  updateSheetsSyncConfig(payload: {
    enabled?: unknown;
    scriptUrl?: unknown;
    scriptSecret?: unknown;
    clearSecret?: unknown;
  }): SheetsSyncPublicConfig {
    const current = sanitizeStoredSheetsSync(this.state.sheetsSync);
    const nextUrl =
      typeof payload.scriptUrl === 'string'
        ? payload.scriptUrl.trim() === ''
          ? ''
          : validateGoogleAppsScriptUrl(payload.scriptUrl).toString()
        : current.scriptUrl;
    let nextSecret = current.scriptSecret;
    if (payload.clearSecret === true) {
      nextSecret = '';
    } else if (typeof payload.scriptSecret === 'string' && payload.scriptSecret.trim() !== '') {
      nextSecret = payload.scriptSecret.trim().slice(0, 200);
    }
    const enabled =
      typeof payload.enabled === 'boolean' ? payload.enabled : current.enabled;
    if (enabled && !nextUrl) {
      throw new Error('Masukkan URL Web App Google Apps Script (/exec) terlebih dahulu.');
    }
    this.state.sheetsSync = {
      ...current,
      enabled,
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    };
    this.commit();
    return toPublicSheetsSync(this.state.sheetsSync);
  }

  private recordSyncOutcome(status: 'ok' | 'error', message: string, spreadsheetName?: string): void {
    const current = sanitizeStoredSheetsSync(this.state.sheetsSync);
    this.state.sheetsSync = {
      ...current,
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: status,
      lastSyncMessage: message.slice(0, 300),
      ...(spreadsheetName ? { lastSyncedSpreadsheetName: spreadsheetName.slice(0, 160) } : {}),
    };
    this.commit();
  }

  async testSheetsConnection(): Promise<{ message: string; spreadsheetName?: string }> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script belum diatur.');
    }
    const res = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'ping',
      payload: {},
    });
    const name = typeof res.spreadsheetName === 'string' ? res.spreadsheetName : undefined;
    const msg = name
      ? `Terhubung ke Google Spreadsheet "${name}".`
      : 'Koneksi Google Apps Script Finance FB Store berhasil.';
    this.recordSyncOutcome('ok', msg, name);
    return { message: msg, spreadsheetName: name };
  }

  async syncToGoogleSheetsNow(): Promise<{ message: string; spreadsheetName?: string }> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script belum diatur.');
    }
    const snap = this.getSnapshot(false);
    const res = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'sync_all',
      payload: {
        articles: this.state.articles,
        movements: this.state.movements.slice(0, 2000),
        meta: {
          id: 'finance-fb-meta',
          updatedAt: new Date().toISOString(),
          totalArticles: snap.stats.totalArticles,
          totalMovements: snap.stats.totalMovements,
          totalInCount: this.state.movements.filter((m) => m.type === 'in').length,
          totalOutCount: this.state.movements.filter((m) => m.type === 'out').length,
          totalAdjustments: snap.stats.totalAdjustments,
        },
      },
    });
    const name = typeof res.spreadsheetName === 'string' ? res.spreadsheetName : undefined;
    const msg = `Berhasil sinkronisasi ${this.state.articles.length} artikel & ${Math.min(this.state.movements.length, 2000)} mutasi ke Spreadsheet${name ? ` "${name}"` : ''}.`;
    this.recordSyncOutcome('ok', msg, name);
    return { message: msg, spreadsheetName: name };
  }

  async autoSyncToGoogleSheetsIfEnabled(): Promise<void> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      await this.syncToGoogleSheetsNow();
    } catch (err) {
      this.recordSyncOutcome(
        'error',
        err instanceof Error ? err.message : 'Auto-sync Finance FB Store gagal.'
      );
    }
  }

  async syncDeletionToSheetsIfEnabled(
    kind: 'article' | 'movement',
    id: string
  ): Promise<void> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.enabled || !cfg.scriptUrl || !id) return;
    try {
      await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: kind === 'article' ? 'delete_article' : 'delete_movement',
        payload: { id },
      });
    } catch {
      // Non-fatal
    }
  }

  async pullFromGoogleSheets(): Promise<{ message: string; spreadsheetName?: string }> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script belum diatur.');
    }
    const res = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'pull_all',
      payload: {},
    });
    const data = (res.data || {}) as {
      articles?: unknown[];
      movements?: unknown[];
    };
    const normalized = this.normalizeState({
      articles: Array.isArray(data.articles) ? data.articles : [],
      movements: Array.isArray(data.movements) ? data.movements : [],
      sheetsSync: this.state.sheetsSync,
    });
    this.state = normalized;
    const name = typeof res.spreadsheetName === 'string' ? res.spreadsheetName : undefined;
    const msg = `Berhasil memulihkan ${normalized.articles.length} artikel & ${normalized.movements.length} mutasi dari Spreadsheet${name ? ` "${name}"` : ''}.`;
    this.recordSyncOutcome('ok', msg, name);
    return { message: msg, spreadsheetName: name };
  }
}

export const financeStore = IS_CLOUDFLARE_RUNTIME
  ? (undefined as unknown as FinanceStore)
  : new FinanceStore();
