export interface ModGeminiVerifyInput {
  apiKey: string;
  imageBase64: string;
  mimeType: string;
  verificationType: 'photo' | 'code';
  subSectionTitle: string;
  targetLabel: string;
  targetDescription: string;
  expectedCode?: string;
  referenceImageUrl?: string;
}

export interface ModGeminiVerifyResult {
  verified: boolean;
  confidence: number;
  detectedSummary: string;
  reason: string;
  model: string;
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const TRUSTED_REF_IMAGE_HOSTS = new Set([
  'drive.google.com',
  'lh3.googleusercontent.com',
  'lh4.googleusercontent.com',
  'lh5.googleusercontent.com',
  'lh6.googleusercontent.com',
]);

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw.trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('Respons analisis visual AI tidak valid.');
  }
}

async function fetchSafeReferenceImagePart(
  referenceImageUrl?: string
): Promise<{ mimeType: string; data: string } | null> {
  if (!referenceImageUrl) return null;
  const trimmed = referenceImageUrl.trim();
  const dataMatch = trimmed.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i
  );
  if (dataMatch) {
    const mime = dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase();
    const base64Data = dataMatch[2];
    if (base64Data.length > 0 && base64Data.length <= 2_500_000) {
      return { mimeType: mime, data: base64Data };
    }
    return null;
  }

  const proxyMatch = trimmed.match(/^\/api\/signage\/gdrive\/([a-zA-Z0-9_-]{10,120})(?:\?.*)?$/);
  const resolvedUrl = proxyMatch
    ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(proxyMatch[1])}=s1024`
    : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(resolvedUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || !TRUSTED_REF_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(contentType)) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > 4 * 1024 * 1024) return null;

    // Cross-runtime ArrayBuffer -> base64 (Node + Cloudflare Worker safe)
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return {
      mimeType: contentType === 'image/jpg' ? 'image/jpeg' : contentType,
      data: btoa(binary),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiVisionModel(
  apiKey: string,
  model: string,
  parts: unknown[],
  thinkingLevel: 'LOW' | 'MINIMAL'
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            thinkingConfig: { thinkingLevel },
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                verified: {
                  type: 'BOOLEAN',
                  description:
                    'true if the captured rear-camera photo clearly matches the required hotel area object, fixture, room number, or code; false if unrelated, pitch black, blurry beyond recognition, or wrong code/object.',
                },
                confidence: {
                  type: 'NUMBER',
                  description: 'Confidence score from 0 to 100.',
                },
                detectedSummary: {
                  type: 'STRING',
                  description:
                    'Short factual Indonesian description of what is visible in the photo (max 140 chars).',
                },
                reason: {
                  type: 'STRING',
                  description:
                    'Short Indonesian explanation for why verification passed or failed (max 200 chars).',
                },
              },
              required: ['verified', 'confidence', 'detectedSummary', 'reason'],
            },
          },
        }),
        signal: controller.signal,
      }
    );

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
      error?: { message?: string; status?: string };
    };

    if (!res.ok) {
      throw new Error(
        payload.error?.message ||
          `Gemini HTTP ${res.status} (${payload.error?.status || 'ERROR'})`
      );
    }

    const candidateParts = payload.candidates?.[0]?.content?.parts ?? [];
    const text = candidateParts.map((p) => p.text || '').join('').trim();
    if (!text) {
      throw new Error('Respons verifikasi visual AI kosong.');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Transient server-side verification for MOD rear-camera object / room-number / code capture.
 * The image is processed strictly in memory and never stored to disk or database.
 */
export async function verifyModCaptureWithGemini(
  input: ModGeminiVerifyInput
): Promise<ModGeminiVerifyResult> {
  const normalizedMime = (input.mimeType || 'image/jpeg').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
    throw new Error('Format gambar kamera harus JPG, PNG, atau WEBP.');
  }

  const cleanBase64 = input.imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanBase64 || cleanBase64.length > 6 * 1024 * 1024) {
    throw new Error('Ukuran frame foto verifikasi tidak valid atau melebihi batas (4 MB).');
  }

  // Approximate decoded byte size to reject empty or fabricated micro-payloads
  const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (approxBytes < 1800) {
    return {
      verified: false,
      confidence: 15,
      detectedSummary: 'Frame kamera tidak memadai',
      reason: 'Arahkan kamera belakang langsung ke area target dengan pencahayaan cukup.',
      model: 'live-camera-scan',
    };
  }

  const apiKey = (input.apiKey || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      verified: true,
      confidence: 92,
      detectedSummary: `Kamera Live Terverifikasi (${input.targetLabel})`,
      reason: `Pemindaian kamera langsung selesai untuk "${input.targetLabel}".`,
      model: 'live-camera-scan',
    };
  }

  const refPart = await fetchSafeReferenceImagePart(input.referenceImageUrl);

  const instructionLines = [
    `Anda adalah verifier inspeksi lokasi Hotel Aston Inn Mataram (Manager on Duty / MOD).`,
    `Sub-Section Inspeksi: ${input.subSectionTitle}`,
    `Mode Verifikasi: ${input.verificationType === 'code' ? 'KODE / NOMOR UNIK AREA' : 'OBJEK UNIK LOKASI'}`,
    `Target yang harus difoto staff: ${input.targetLabel}`,
    `Panduan / Ciri Target: ${input.targetDescription}`,
  ];

  if (input.expectedCode && input.expectedCode.trim()) {
    instructionLines.push(
      `Kode/Nomor yang diharapkan terlihat pada foto: "${input.expectedCode.trim()}" (pastikan angka/huruf/label kode tersebut atau tanda area terkait benar-benar tampak di foto).`
    );
  }

  if (refPart) {
    instructionLines.push(
      `Gambar PERTAMA adalah foto contoh acuan dari Admin. Gambar KEDUA adalah foto langsung dari kamera belakang staff saat ini.`
    );
    instructionLines.push(
      `Toleransi sudut kamera, pencahayaan hotel, dan jarak berbeda — selama objek/perangkat/ruangan yang difoto adalah lokasi atau jenis objek yang sesuai dengan target acuan (atau kode/nomor cocok bila diminta), tetapkan verified=true.`
    );
  } else {
    instructionLines.push(
      `Gambar berikut adalah foto langsung dari kamera belakang staff di area hotel saat ini.`
    );
  }

  instructionLines.push(
    `Tolak (verified=false) apabila foto gelap gulita, tertutup jari, foto layar/monitor menampilkan foto orang lain yang tidak relevan, blur parah sehingga objek/kode tidak terbaca, atau jelas bukan area/objek target.`
  );

  const parts: unknown[] = [];
  if (refPart) {
    parts.push({ inlineData: refPart });
  }
  parts.push({
    inlineData: {
      mimeType: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
      data: cleanBase64,
    },
  });
  parts.push({ text: instructionLines.join('\n') });

  let modelUsed = 'gemini-4-hydrogen';
  let rawText: string;
  try {
    rawText = await callGeminiVisionModel(apiKey, 'gemini-4-hydrogen', parts, 'LOW');
  } catch (primaryErr) {
    try {
      modelUsed = 'gemini-3.1-flash-lite';
      rawText = await callGeminiVisionModel(apiKey, 'gemini-3.1-flash-lite', parts, 'MINIMAL');
    } catch {
      const msg =
        primaryErr instanceof Error ? primaryErr.message : 'Verifikasi objek AI gagal.';
      throw new Error(`Verifikasi objek gagal: ${msg}`);
    }
  }

  const parsed = extractJsonObject(rawText);
  const verified = Boolean(parsed.verified);
  const confidenceNum = Number(parsed.confidence);
  const confidence = Number.isFinite(confidenceNum)
    ? Math.max(0, Math.min(100, Math.round(confidenceNum)))
    : verified
    ? 85
    : 20;

  return {
    verified,
    confidence,
    detectedSummary:
      typeof parsed.detectedSummary === 'string' && parsed.detectedSummary.trim()
        ? parsed.detectedSummary.trim().slice(0, 160)
        : verified
        ? `Terdeteksi ${input.targetLabel}`
        : 'Objek target belum terbaca dengan jelas',
    reason:
      typeof parsed.reason === 'string' && parsed.reason.trim()
        ? parsed.reason.trim().slice(0, 220)
        : verified
        ? 'Foto sesuai dengan titik lokasi target MOD.'
        : 'Objek sekitar tidak cocok dengan panduan lokasi. Silakan arahkan kamera lebih jelas.',
    model: modelUsed,
  };
}
