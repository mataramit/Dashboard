import { GoogleGenAI } from '@google/genai';

export interface KitchenLabelScanResult {
  itemName: string;
  prepDate: string | null;
  prepTime: string;
  rawPrepText: string;
  expiryDate: string | null;
  rawExpiryText: string;
  notes: string;
  confidence: 'high' | 'medium' | 'low';
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB decoded

const MONTH_NAME_MAP: Record<string, string> = {
  jan: '01', januari: '01', january: '01',
  feb: '02', februari: '02', february: '02',
  mar: '03', maret: '03', march: '03',
  apr: '04', april: '04',
  may: '05', mei: '05',
  jun: '06', juni: '06', june: '06',
  jul: '07', juli: '07', july: '07',
  aug: '08', agu: '08', agustus: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', okt: '10', oktober: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', des: '12', desember: '12', december: '12',
};

function decodeImageDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const clean = typeof dataUrl === 'string' ? dataUrl.trim() : '';
  const match = clean.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) {
    throw new Error('Foto label wajib berformat JPG, PNG, atau WEBP yang valid.');
  }
  const mimeType =
    match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  const approxBytes = Math.floor((base64.length * 3) / 4);
  if (approxBytes === 0) {
    throw new Error('Berkas foto label kosong.');
  }
  if (approxBytes > MAX_IMAGE_BYTES) {
    throw new Error('Ukuran foto terlalu besar. Ambil ulang atau kompres gambar.');
  }
  return { mimeType, base64 };
}

function validateIsoDate(iso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const dt = new Date(`${iso}T00:00:00Z`);
  if (!Number.isNaN(dt.getTime()) && dt.toISOString().startsWith(iso)) {
    return iso;
  }
  return null;
}

export function normalizeLabelDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  // 1. Direct YYYY-MM-DD (or starting with YYYY-MM-DD)
  const isoMatch = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const validated = validateIsoDate(`${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`);
    if (validated) return validated;
  }

  // 2. DD MMM YYYY or DD MMMM YYYY (e.g., "14 Nov 2026", "14 Jan 2026", "14 Nov 2026 3.17 PM")
  const textMonthMatch = s.match(/\b(\d{1,2})[\s./-]+([A-Za-z]+)[\s.,/-]+(\d{2,4})\b/);
  if (textMonthMatch) {
    const monthNum = MONTH_NAME_MAP[textMonthMatch[2].toLowerCase()];
    if (monthNum) {
      const day = textMonthMatch[1].padStart(2, '0');
      const year =
        textMonthMatch[3].length === 2 ? `20${textMonthMatch[3]}` : textMonthMatch[3];
      const validated = validateIsoDate(`${year}-${monthNum}-${day}`);
      if (validated) return validated;
    }
  }

  // 3. Handle DD/MM/YYYY or DD-MM-YYYY fallback
  const dmy = s.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const validated = validateIsoDate(`${year}-${month}-${day}`);
    if (validated) return validated;
  }

  return null;
}

function extractPrepTime(rawText: string, explicitTime: unknown): string {
  const fromModel = typeof explicitTime === 'string' ? explicitTime.trim() : '';
  if (fromModel) return fromModel.slice(0, 24);
  const m = rawText.match(/\b(\d{1,2}[:.]\d{2}\s*(?:AM|PM|WITA|WIB)?)\b/i);
  return m ? m[1].trim().slice(0, 24) : '';
}

export async function readKitchenLabelWithGemini(params: {
  apiKey: string;
  photoDataUrl: string;
  todayDateWita: string;
}): Promise<KitchenLabelScanResult> {
  const apiKey = (params.apiKey || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Pembacaan foto label membutuhkan GEMINI_API_KEY pada pengaturan server.'
    );
  }

  const decoded = decodeImageDataUrl(params.photoDataUrl);
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const prompt = [
    `Kamu adalah asisten pembaca label bahan dapur hotel (Kitchen Store).`,
    `Tanggal hari ini (WITA): ${params.todayDateWita}.`,
    `Foto bisa miring, terbalik, berputar 90 derajat, atau terbungkus plastik wrap (seperti label thermal PREPsafe). Fokus pada label utama yang paling jelas di tengah foto.`,
    `Contoh format label PREPsafe:`,
    `  fish & chips`,
    `  PREP   14 Nov 2026 3.17 PM CLERK`,
    `  Use By 14 Jan 2026 3.17 PM febri`,
    `Ekstrak TEPAT 3 data utama ini (+ raw text & catatan singkat jika ada):`,
    `1. itemName: Nama bahan/makanan/bumbu yang jelas dan rapi (misal "fish & chips", "Bumbu Dasar Merah", "Daging Sapi Sirloin").`,
    `2. prepDate: Tanggal dibuat/disiapkan dari baris "PREP" / "PRD" / "PROD" / "Prepared" dalam format ISO YYYY-MM-DD (misal "14 Nov 2026" -> "2026-11-14"). Kosongkan "" jika tidak ada.`,
    `   prepTime: Jam pada baris "PREP" jika tertulis (misal "3.17 PM"), atau "".`,
    `   rawPrepText: Teks mentah baris tanggal PREP persis seperti tertulis di label.`,
    `3. expiryDate: Tanggal kedaluwarsa dalam format ISO YYYY-MM-DD. PRIORITASKAN baris "Use By" sebagai expired date (juga terima "EXP" / "Expired" / "Best Before"). Misal "Use By 14 Jan 2026" -> "2026-01-14". Jika tahun tidak tertulis, gunakan tahun ${params.todayDateWita.slice(0, 4)}. Jangan tertukar dengan tanggal PREP. Kosongkan "" jika tidak terbaca.`,
    `   rawExpiryText: Teks mentah baris tanggal Use By / Expired persis seperti tertulis di label.`,
    `4. notes: Keterangan tambahan singkat (misal nama staff/CLERK atau berat), atau "" jika tidak ada.`,
    `5. confidence: "high" jika nama, prep, dan use by jelas terbaca, "medium" jika agak samar, "low" jika sangat tidak jelas.`,
    `Kembalikan HANYA JSON sesuai schema.`,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: [
      {
        type: 'user_input',
        content: [
          {
            type: 'image',
            mime_type: decoded.mimeType,
            data: decoded.base64,
          },
          { type: 'text', text: prompt },
        ],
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
          itemName: { type: 'string' },
          prepDate: { type: 'string' },
          prepTime: { type: 'string' },
          rawPrepText: { type: 'string' },
          expiryDate: { type: 'string' },
          rawExpiryText: { type: 'string' },
          notes: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
        required: [
          'itemName',
          'prepDate',
          'prepTime',
          'rawPrepText',
          'expiryDate',
          'rawExpiryText',
          'notes',
          'confidence',
        ],
      },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    store: false,
  });

  const rawText = (interaction.output_text || '').trim();
  if (!rawText) {
    throw new Error('AI tidak mengembalikan hasil pembacaan label. Coba foto ulang lebih dekat & terang.');
  }

  let parsed: Record<string, unknown>;
  try {
    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    throw new Error('Gagal mengurai hasil pembacaan label dari AI. Coba foto ulang lebih jelas.');
  }

  const itemName = String(parsed.itemName || '').trim().slice(0, 120);
  if (!itemName) {
    throw new Error(
      'Nama item tidak terbaca pada foto label. Pastikan tulisan nama, PREP & Use By terlihat jelas.'
    );
  }

  const rawPrepText = String(parsed.rawPrepText || '').trim().slice(0, 100);
  const rawExpiryText = String(parsed.rawExpiryText || '').trim().slice(0, 100);
  const prepDate = normalizeLabelDate(parsed.prepDate) || normalizeLabelDate(rawPrepText);
  const prepTime = extractPrepTime(rawPrepText, parsed.prepTime);
  const expiryDate = normalizeLabelDate(parsed.expiryDate) || normalizeLabelDate(rawExpiryText);
  const notes = String(parsed.notes || '').trim().slice(0, 200);
  const confRaw = String(parsed.confidence || 'medium').toLowerCase();
  const confidence: 'high' | 'medium' | 'low' =
    confRaw === 'high' || confRaw === 'low' ? confRaw : 'medium';

  return {
    itemName,
    prepDate,
    prepTime,
    rawPrepText,
    expiryDate,
    rawExpiryText,
    notes,
    confidence,
  };
}
