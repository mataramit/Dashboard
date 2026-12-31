import { GoogleGenAI } from '@google/genai';

export type GStoreDocType = 'PR' | 'PO' | 'SR' | 'OTHER';

export interface GStoreParsedLine {
  name: string;
  qty: number;
}

export interface GStoreDocScanResult {
  docType: GStoreDocType;
  items: GStoreParsedLine[];
}

const MAX_DOC_BYTES = 4 * 1024 * 1024; // 4 MB decoded

function decodeDocDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const clean = typeof dataUrl === 'string' ? dataUrl.trim() : '';
  const match = clean.match(
    /^data:(image\/(?:jpeg|jpg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) {
    throw new Error(
      'File wajib berformat foto (JPG, PNG, WEBP) atau PDF yang valid.'
    );
  }
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const base64 = match[2].replace(/\s+/g, '');
  const approxBytes = Math.floor((base64.length * 3) / 4);
  if (approxBytes === 0) {
    throw new Error('Berkas dokumen kosong.');
  }
  if (approxBytes > MAX_DOC_BYTES) {
    throw new Error('Ukuran file terlalu besar (maks. 4 MB). Kompres atau foto ulang.');
  }
  return { mimeType, base64 };
}

function parseQtyNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 0 ? Math.round(raw * 100) / 100 : 0;
  }
  const s = String(raw ?? '').trim();
  if (!s) return 0;
  // Handle "140.00", "36.00", "1,250.50", or "12,5"
  let normalized = s.replace(/[^\d.,-]/g, '');
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/,/g, '');
  } else if (normalized.includes(',') && !normalized.includes('.')) {
    const parts = normalized.split(',');
    normalized =
      parts.length === 2 && parts[1].length <= 2
        ? normalized.replace(',', '.')
        : normalized.replace(/,/g, '');
  }
  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

export async function readGStoreDocumentWithGemini(params: {
  apiKey: string;
  dataUrl: string;
  expectedKind: 'in' | 'out';
}): Promise<GStoreDocScanResult> {
  const apiKey = (params.apiKey || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Pembacaan file/foto dokumen membutuhkan GEMINI_API_KEY pada pengaturan server.'
    );
  }

  const decoded = decodeDocDataUrl(params.dataUrl);
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const hintLabel =
    params.expectedKind === 'in'
      ? 'Purchase Request (PR) atau Purchase Order (PO)'
      : 'Store Requisition (SR)';

  const prompt = [
    `Kamu adalah asisten pembaca dokumen gudang hotel (General Store / GStore).`,
    `Dokumen yang diunggah biasanya berupa ${hintLabel} (bisa foto kertas, tangkapan layar, atau PDF).`,
    `Contoh tabel Aston Inn Mataram:`,
    `- PURCHASE REQUEST: kolom Item Code | Description | Req.Date | Qty | Unit | Account No | Unit Amount | Total Amount`,
    `- PURCHASE ORDER: kolom No | Item Code | Description | Qty | Unit | Account No | Unit Amount | Total Amount`,
    `- STORE REQUISITION: kolom Item Code | Description | Qty | Unit | Account No | Unit Amount | Total Amount`,
    `ATURAN KETAT:`,
    `1. Ekstrak HANYA daftar item dari tabel barang:`,
    `   - name: isi dari kolom Description / Nama Item / Artikel yang bersih (gabungkan baris yang terlipat dalam satu sel, contoh: "Menu Restaurant (food menu 8 & bevrage menu 8)"). JANGAN sertakan Item Code, Unit, Account No, atau harga.`,
    `   - qty: angka kuantitas dari kolom Qty (contoh "140.00" -> 140, "36.00" -> 36, "4.00" -> 4).`,
    `2. Abaikan baris header, TOTAL, GRAND TOTAL, teks "Says Total...", alamat, vendor, tanggal, harga, dan catatan kaki.`,
    `3. Tentukan docType: "PR" (Purchase Request), "PO" (Purchase Order), "SR" (Store Requisition), atau "OTHER".`,
    `4. Jika tidak ada item yang terbaca, kembalikan items: [].`,
    `Kembalikan HANYA JSON sesuai schema.`,
  ].join('\n');

  const contentPart =
    decoded.mimeType === 'application/pdf'
      ? {
          type: 'document',
          mime_type: decoded.mimeType,
          data: decoded.base64,
        }
      : {
          type: 'image',
          mime_type: decoded.mimeType,
          data: decoded.base64,
        };

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: [
      {
        type: 'user_input',
        content: [contentPart, { type: 'text', text: prompt }],
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ] as any,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          docType: { type: 'string', enum: ['PR', 'PO', 'SR', 'OTHER'] },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                qty: { type: 'number' },
              },
              required: ['name', 'qty'],
            },
          },
        },
        required: ['docType', 'items'],
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    store: false,
  });

  const rawText = (interaction.output_text || '').trim();
  if (!rawText) {
    throw new Error(
      'AI tidak mengembalikan hasil pembacaan dokumen. Pastikan foto/PDF jelas.'
    );
  }

  let parsed: { docType?: unknown; items?: unknown };
  try {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    parsed = JSON.parse(cleaned) as { docType?: unknown; items?: unknown };
  } catch {
    throw new Error(
      'Gagal mengurai hasil pembacaan dokumen. Coba unggah ulang file yang lebih jelas.'
    );
  }

  const rawType = String(parsed.docType || 'OTHER').toUpperCase();
  const docType: GStoreDocType =
    rawType === 'PR' || rawType === 'PO' || rawType === 'SR' ? rawType : 'OTHER';

  const items: GStoreParsedLine[] = [];
  if (Array.isArray(parsed.items)) {
    for (const row of parsed.items) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as { name?: unknown; qty?: unknown };
      const name = String(obj.name ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);
      const qty = parseQtyNumber(obj.qty);
      if (!name || qty <= 0) continue;
      // Ignore accidental total rows
      if (/^(grand\s*)?total\b/i.test(name)) continue;
      items.push({ name, qty });
      if (items.length >= 150) break;
    }
  }

  return { docType, items };
}
