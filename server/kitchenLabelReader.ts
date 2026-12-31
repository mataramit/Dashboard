import { GoogleGenAI } from '@google/genai';

export interface KitchenLabelScanResult {
  itemName: string;
  expiryDate: string | null;
  rawExpiryText: string;
  notes: string;
  confidence: 'high' | 'medium' | 'low';
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB decoded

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

function normalizeExpiryDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const dt = new Date(`${s}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime()) && dt.toISOString().startsWith(s)) {
      return s;
    }
  }
  // Handle DD/MM/YYYY or DD-MM-YYYY fallback
  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const iso = `${year}-${month}-${day}`;
    const dt = new Date(`${iso}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime()) && dt.toISOString().startsWith(iso)) {
      return iso;
    }
  }
  return null;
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
    `Baca foto label bahan makanan/bumbu (tulisan tangan maupun cetak).`,
    `Ekstrak:`,
    `- itemName: Nama bahan/bumbu/daging yang jelas dan rapi (bahasa asli di label, misalnya "Bumbu Dasar Merah", "Daging Sapi Sirloin", "Saus Tiram", "Ayam Fillet"). Jangan kosongkan jika terlihat.`,
    `- expiryDate: Tanggal kedaluwarsa / Expired Date / Best Before / Use By dalam format ISO YYYY-MM-DD. Jika tahun tidak tertulis, gunakan tahun ${params.todayDateWita.slice(0, 4)} (atau tahun berikutnya jika bulan sudah lewat jauh). Jika tidak terbaca sama sekali, isi string kosong "".`,
    `- rawExpiryText: Teks mentah tanggal expired persis seperti tertulis di label.`,
    `- notes: Keterangan tambahan singkat di label (misal tanggal produksi / berat / lokasi chiller), atau "" jika tidak ada.`,
    `- confidence: "high" jika nama dan tanggal jelas terbaca, "medium" jika agak samar/tulisan tangan sulit, "low" jika sangat tidak jelas.`,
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
          expiryDate: { type: 'string' },
          rawExpiryText: { type: 'string' },
          notes: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
        required: ['itemName', 'expiryDate', 'rawExpiryText', 'notes', 'confidence'],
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
      'Nama item tidak terbaca pada foto label. Pastikan tulisan nama & tanggal expired terlihat jelas.'
    );
  }

  const expiryDate = normalizeExpiryDate(parsed.expiryDate);
  const rawExpiryText = String(parsed.rawExpiryText || '').trim().slice(0, 80);
  const notes = String(parsed.notes || '').trim().slice(0, 200);
  const confRaw = String(parsed.confidence || 'medium').toLowerCase();
  const confidence: 'high' | 'medium' | 'low' =
    confRaw === 'high' || confRaw === 'low' ? confRaw : 'medium';

  return {
    itemName,
    expiryDate,
    rawExpiryText,
    notes,
    confidence,
  };
}
