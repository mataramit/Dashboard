import type { Env } from './types';

const PMS_HOST = 'apse1.pms.sentec.io';
const PMS_URL = `https://${PMS_HOST}`;

const ALLOWED_LANGUAGES: Record<string, { name: string; ttsCode: string }> = {
  id: { name: 'Indonesian', ttsCode: 'id' },
  en: { name: 'English', ttsCode: 'en' },
  ja: { name: 'Japanese', ttsCode: 'ja' },
  ko: { name: 'Korean', ttsCode: 'ko' },
  'zh-CN': { name: 'Simplified Chinese (Mandarin)', ttsCode: 'zh-CN' },
  ar: { name: 'Arabic', ttsCode: 'ar' },
  nl: { name: 'Dutch', ttsCode: 'nl' },
  fr: { name: 'French', ttsCode: 'fr' },
  de: { name: 'German', ttsCode: 'de' },
  es: { name: 'Spanish', ttsCode: 'es' },
  ru: { name: 'Russian', ttsCode: 'ru' },
  ms: { name: 'Malay', ttsCode: 'ms' },
  th: { name: 'Thai', ttsCode: 'th' },
  vi: { name: 'Vietnamese', ttsCode: 'vi' },
  it: { name: 'Italian', ttsCode: 'it' },
  pt: { name: 'Portuguese', ttsCode: 'pt' },
  hi: { name: 'Hindi', ttsCode: 'hi' },
  tr: { name: 'Turkish', ttsCode: 'tr' },
};

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/webm;codecs=opus',
  'audio/mp4',
  'audio/ogg',
  'audio/ogg;codecs=opus',
  'audio/wav',
  'audio/mpeg',
]);

const translationCache = new Map<string, { translatedText: string; engine: string }>();
const MAX_CACHE_ENTRIES = 500;
let googlePublicBlockedUntil = 0;

function setCache(key: string, value: { translatedText: string; engine: string }): void {
  if (translationCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = translationCache.keys().next().value;
    if (firstKey) translationCache.delete(firstKey);
  }
  translationCache.set(key, value);
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function getGeminiApiKey(env: Env): string | null {
  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return apiKey;
}

function normalizeServerLangCode(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower === 'auto') return 'auto';
  if (lower === 'in' || lower.startsWith('id-') || lower.startsWith('in-')) {
    return 'id';
  }
  if (lower === 'zh' || lower.startsWith('zh-')) {
    return 'zh-CN';
  }
  if (ALLOWED_LANGUAGES[trimmed]) return trimmed;
  const base = lower.split('-')[0];
  const matchedKey = Object.keys(ALLOWED_LANGUAGES).find(
    (k) => k.toLowerCase() === lower || k.toLowerCase().split('-')[0] === base
  );
  return matchedKey ?? trimmed;
}

function resolveOppositeTarget(
  detectedLang: string,
  primaryTarget: string,
  fallbackTarget?: string
): string {
  const normDetected = normalizeServerLangCode(detectedLang) || 'en';
  const normPrimary = normalizeServerLangCode(primaryTarget) || 'id';
  const normFallback = normalizeServerLangCode(fallbackTarget);

  if (normDetected !== normPrimary) {
    return normPrimary;
  }
  if (normFallback && normFallback !== normDetected && ALLOWED_LANGUAGES[normFallback]) {
    return normFallback;
  }
  return normDetected === 'id' ? 'en' : 'id';
}

function formatGeminiErrorMessage(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  if (!raw) return fallback;
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return 'Server AI sedang sibuk sementara. Silakan coba lagi beberapa detik lagi.';
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return 'Batas permintaan layanan tercapai sementara. Silakan coba beberapa saat lagi.';
  }
  return raw;
}

interface GeminiRestOptions {
  contents: unknown;
  systemInstruction?: string;
  responseMimeType?: string;
  responseSchema?: Record<string, unknown>;
}

async function callGeminiModelRest(
  apiKey: string,
  model: string,
  opts: GeminiRestOptions,
  thinkingLevel: 'LOW' | 'MINIMAL' | null,
  timeoutMs: number
): Promise<string> {
  const generationConfig: Record<string, unknown> = {};
  if (thinkingLevel) {
    generationConfig.thinkingConfig = { thinkingLevel };
  }
  if (opts.responseMimeType) {
    generationConfig.responseMimeType = opts.responseMimeType;
  }
  if (opts.responseSchema) {
    generationConfig.responseSchema = opts.responseSchema;
  }

  const body: Record<string, unknown> = {
    contents: Array.isArray(opts.contents) ? opts.contents : [opts.contents],
    ...(opts.systemInstruction
      ? { systemInstruction: { parts: [{ text: opts.systemInstruction }] } }
      : {}),
    ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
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
        body: JSON.stringify(body),
        signal: controller.signal,
      }
    );

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
      error?: { message?: string; code?: number; status?: string };
    };

    if (!res.ok) {
      throw new Error(
        payload.error?.message || `Gemini HTTP ${res.status} (${payload.error?.status || 'ERROR'})`
      );
    }

    const parts = payload.candidates?.[0]?.content?.parts ?? [];
    return parts.map((p) => p.text || '').join('').trim();
  } finally {
    clearTimeout(timer);
  }
}

async function generateContentWithFallback(
  apiKey: string,
  opts: GeminiRestOptions,
  timeoutMs: number,
  label: string
): Promise<string> {
  try {
    return await callGeminiModelRest(apiKey, 'gemini-4-hydrogen', opts, 'LOW', timeoutMs);
  } catch (primaryErr) {
    try {
      return await callGeminiModelRest(apiKey, 'gemini-3.1-flash-lite', opts, 'MINIMAL', timeoutMs);
    } catch {
      throw new Error(formatGeminiErrorMessage(primaryErr, `${label} gagal diproses.`));
    }
  }
}

async function translateWithOfficialGoogleApi(
  text: string,
  sourceLang: string,
  targetLang: string,
  apiKey: string
): Promise<{ translatedText: string; detectedSourceLang?: string }> {
  const params = new URLSearchParams({
    key: apiKey,
    q: text,
    target: targetLang,
    format: 'text',
  });
  if (sourceLang !== 'auto') {
    params.set('source', sourceLang);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(
      'https://translation.googleapis.com/language/translate/v2',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: controller.signal,
      }
    );
    if (!response.ok) {
      throw new Error(`Google Cloud Translation status ${response.status}`);
    }
    const json = (await response.json()) as {
      data?: {
        translations?: Array<{
          translatedText?: string;
          detectedSourceLanguage?: string;
        }>;
      };
    };
    const item = json.data?.translations?.[0];
    if (!item?.translatedText) {
      throw new Error('Empty translation payload from Google Cloud Translation');
    }
    return {
      translatedText: item.translatedText,
      detectedSourceLang: item.detectedSourceLanguage,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function translateWithGooglePublic(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<{ translatedText: string; detectedSourceLang?: string }> {
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', sourceLang);
  url.searchParams.set('tl', targetLang);
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', text);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(url.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
      },
      signal: controller.signal,
    });
    if (response.status === 429 || response.status === 403) {
      googlePublicBlockedUntil = Date.now() + 5 * 60 * 1000;
      throw new Error(`Google Translate rate limited (${response.status})`);
    }
    if (!response.ok) {
      throw new Error(`Google Translate HTTP ${response.status}`);
    }
    const data = (await response.json()) as unknown[];
    const segments = Array.isArray(data?.[0]) ? (data[0] as unknown[][]) : [];
    const translatedText = segments
      .map((seg) => (typeof seg?.[0] === 'string' ? seg[0] : ''))
      .join('')
      .trim();
    if (!translatedText) {
      throw new Error('Empty Google Translate response');
    }
    const detectedSourceLang =
      typeof data?.[2] === 'string' ? data[2] : undefined;
    return { translatedText, detectedSourceLang };
  } finally {
    clearTimeout(timeout);
  }
}

async function translateWithGeminiFast(
  env: Env,
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string> {
  const apiKey = getGeminiApiKey(env);
  if (!apiKey) {
    throw new Error('Translation service unavailable: missing GEMINI_API_KEY');
  }

  const targetName = ALLOWED_LANGUAGES[targetLang]?.name ?? targetLang;
  const sourceName =
    sourceLang === 'auto'
      ? 'the detected source language'
      : (ALLOWED_LANGUAGES[sourceLang]?.name ?? sourceLang);

  const translated = await generateContentWithFallback(
    apiKey,
    {
      contents: {
        role: 'user',
        parts: [{ text: `Translate from ${sourceName} into ${targetName}:\n${text}` }],
      },
      systemInstruction:
        'You are a real-time professional voice translator for Aston Inn Mataram hotel. Translate the input accurately, naturally, and idiomatically into the target language. Output ONLY the final translated text with proper punctuation and zero commentary, quotes, or markdown.',
    },
    9000,
    'Terjemahan AI'
  );

  if (!translated) {
    throw new Error('Empty translation returned from Gemini');
  }
  return translated;
}

async function detectAnyAndTranslateSmart(
  env: Env,
  text: string,
  sourceLang: string,
  targetLang: string,
  fallbackTargetLang?: string
): Promise<{
  detectedLang: string;
  targetLang: string;
  translatedText: string;
  engine: string;
}> {
  const normSource = normalizeServerLangCode(sourceLang) || 'auto';
  const normPrimaryTarget = normalizeServerLangCode(targetLang) || 'id';
  const normFallback = normalizeServerLangCode(fallbackTargetLang);
  const officialKey = (env.GOOGLE_TRANSLATE_API_KEY || '').trim();

  if (normSource !== 'auto') {
    const finalTarget = resolveOppositeTarget(
      normSource,
      normPrimaryTarget,
      normFallback
    );
    if (officialKey) {
      try {
        const res = await translateWithOfficialGoogleApi(
          text,
          normSource,
          finalTarget,
          officialKey
        );
        return {
          detectedLang: normSource,
          targetLang: finalTarget,
          translatedText: res.translatedText,
          engine: 'google-translate',
        };
      } catch {
        // Fallback below
      }
    }
    if (Date.now() >= googlePublicBlockedUntil) {
      try {
        const res = await translateWithGooglePublic(text, normSource, finalTarget);
        return {
          detectedLang: normSource,
          targetLang: finalTarget,
          translatedText: res.translatedText,
          engine: 'google-translate',
        };
      } catch {
        // Fallback below
      }
    }
    const translated = await translateWithGeminiFast(env, text, normSource, finalTarget);
    return {
      detectedLang: normSource,
      targetLang: finalTarget,
      translatedText: translated,
      engine: 'google-neural',
    };
  }

  if (officialKey || Date.now() >= googlePublicBlockedUntil) {
    try {
      const probe = officialKey
        ? await translateWithOfficialGoogleApi(text, 'auto', normPrimaryTarget, officialKey)
        : await translateWithGooglePublic(text, 'auto', normPrimaryTarget);

      const detected = normalizeServerLangCode(probe.detectedSourceLang) || '';
      if (detected) {
        const finalTarget = resolveOppositeTarget(
          detected,
          normPrimaryTarget,
          normFallback
        );
        if (finalTarget !== normPrimaryTarget) {
          const flipped = officialKey
            ? await translateWithOfficialGoogleApi(text, detected, finalTarget, officialKey)
            : await translateWithGooglePublic(text, detected, finalTarget);
          return {
            detectedLang: detected,
            targetLang: finalTarget,
            translatedText: flipped.translatedText,
            engine: 'google-translate',
          };
        }
        return {
          detectedLang: detected,
          targetLang: normPrimaryTarget,
          translatedText: probe.translatedText,
          engine: 'google-translate',
        };
      }
    } catch {
      // Fall through to Gemini universal detector
    }
  }

  const apiKey = getGeminiApiKey(env);
  if (!apiKey) {
    throw new Error('Translation service unavailable: missing GEMINI_API_KEY');
  }

  const primaryName = ALLOWED_LANGUAGES[normPrimaryTarget]?.name ?? normPrimaryTarget;
  const altTarget = resolveOppositeTarget(normPrimaryTarget, normPrimaryTarget, normFallback);
  const altName = ALLOWED_LANGUAGES[altTarget]?.name ?? altTarget;
  const supportedList = Object.entries(ALLOWED_LANGUAGES)
    .map(([code, meta]) => `${code} (${meta.name})`)
    .join(', ');

  const rawJson = await generateContentWithFallback(
    apiKey,
    {
      contents: {
        role: 'user',
        parts: [
          {
            text: `Supported language codes: ${supportedList}\nPrimary Target: ${primaryName} (${normPrimaryTarget})\nFallback Target (ONLY if input is already ${primaryName}): ${altName} (${altTarget})\n\nInput text:\n${text}`,
          },
        ],
      },
      systemInstruction:
        'Detect the exact language of the input text and return its code in "detectedLang". Choose targetLang: use Primary Target UNLESS the input is already in Primary Target, in which case use Fallback Target. NEVER set targetLang equal to detectedLang. Translate the input naturally into targetLang. Output ONLY valid JSON.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          detectedLang: { type: 'STRING' },
          targetLang: { type: 'STRING' },
          translatedText: { type: 'STRING' },
        },
        required: ['detectedLang', 'targetLang', 'translatedText'],
      },
    },
    9000,
    'Deteksi bahasa'
  );

  const parsed = JSON.parse((rawJson || '{}').trim()) as {
    detectedLang?: string;
    targetLang?: string;
    translatedText?: string;
  };
  const detectedLang = normalizeServerLangCode(parsed.detectedLang) || 'en';
  const expectedTarget = resolveOppositeTarget(
    detectedLang,
    normPrimaryTarget,
    altTarget
  );

  let translatedText = parsed.translatedText?.trim() ?? '';
  if (
    !translatedText ||
    normalizeServerLangCode(parsed.targetLang) !== expectedTarget ||
    detectedLang === normalizeServerLangCode(parsed.targetLang)
  ) {
    translatedText = await translateWithGeminiFast(env, text, detectedLang, expectedTarget);
  }

  return {
    detectedLang,
    targetLang: expectedTarget,
    translatedText,
    engine: 'google-neural',
  };
}

export async function handlePmsStatus(): Promise<Response> {
  const checkedAt = new Date().toISOString();
  let httpLatencyMs: number | null = null;
  let httpStatus: number | null = null;
  let errorMsg: string | undefined;

  try {
    const httpStart = Date.now();
    const headRes = await fetch(PMS_URL, {
      method: 'HEAD',
      signal: AbortSignal.timeout(5000),
    });
    httpLatencyMs = Math.max(1, Math.round(Date.now() - httpStart));
    httpStatus = headRes.status;
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : 'HTTPS request failed';
  }

  const isReachable = httpLatencyMs !== null && (httpStatus === null || httpStatus < 500);
  let status: 'online' | 'degraded' | 'offline' = 'offline';
  if (isReachable && httpLatencyMs !== null) {
    status = httpLatencyMs <= 220 ? 'online' : 'degraded';
  }

  return jsonResponse({
    ok: status !== 'offline',
    host: PMS_HOST,
    status,
    latencyMs: httpLatencyMs,
    httpLatencyMs,
    httpStatus,
    checkedAt,
    ...(status === 'offline' && errorMsg ? { error: errorMsg } : {}),
  });
}

export async function handleTranslateAuto(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
    const sourceLang =
      normalizeServerLangCode(
        typeof body?.sourceLang === 'string'
          ? body.sourceLang
          : typeof body?.langA === 'string'
          ? body.langA
          : 'auto'
      ) || 'auto';
    const targetLang =
      normalizeServerLangCode(
        typeof body?.targetLang === 'string'
          ? body.targetLang
          : typeof body?.langB === 'string'
          ? body.langB
          : 'id'
      ) || 'id';
    const fallbackTargetLang = normalizeServerLangCode(
      typeof body?.fallbackTargetLang === 'string'
        ? body.fallbackTargetLang
        : typeof body?.langA === 'string' && body.langA !== 'auto'
        ? body.langA
        : ''
    );

    if (!rawText) {
      return jsonResponse({ error: 'Teks tidak boleh kosong.' }, 400);
    }
    if (rawText.length > 2500) {
      return jsonResponse({ error: 'Teks terlalu panjang (maksimal 2500 karakter).' }, 400);
    }
    if (!ALLOWED_LANGUAGES[targetLang]) {
      return jsonResponse({ error: 'Bahasa tujuan tidak valid.' }, 400);
    }

    const cacheKey = `smart:${sourceLang}:${targetLang}:${fallbackTargetLang}:${rawText}`;
    const cached = translationCache.get(cacheKey);
    if (cached) {
      try {
        const parsedCached = JSON.parse(cached.translatedText) as {
          detectedLang: string;
          targetLang: string;
          translatedText: string;
        };
        return jsonResponse({ ...parsedCached, engine: cached.engine, cached: true });
      } catch {
        // Ignore malformed cache
      }
    }

    const result = await detectAnyAndTranslateSmart(
      env,
      rawText,
      sourceLang,
      targetLang,
      fallbackTargetLang
    );
    setCache(cacheKey, {
      translatedText: JSON.stringify({
        detectedLang: result.detectedLang,
        targetLang: result.targetLang,
        translatedText: result.translatedText,
      }),
      engine: result.engine,
    });

    return jsonResponse(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Gagal menerjemahkan teks.';
    return jsonResponse({ error: message }, 502);
  }
}

export async function handleVoiceTurn(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const audioBase64 =
      typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const rawMime =
      typeof body?.mimeType === 'string'
        ? body.mimeType.trim().toLowerCase()
        : 'audio/webm';
    const sourceLang =
      normalizeServerLangCode(
        typeof body?.sourceLang === 'string'
          ? body.sourceLang
          : typeof body?.langA === 'string'
          ? body.langA
          : 'auto'
      ) || 'auto';
    const targetLang =
      normalizeServerLangCode(
        typeof body?.targetLang === 'string'
          ? body.targetLang
          : typeof body?.langB === 'string'
          ? body.langB
          : 'id'
      ) || 'id';
    const fallbackTargetLang = normalizeServerLangCode(
      typeof body?.fallbackTargetLang === 'string'
        ? body.fallbackTargetLang
        : typeof body?.langA === 'string' && body.langA !== 'auto'
        ? body.langA
        : ''
    );

    if (!audioBase64 || audioBase64.length > 8 * 1024 * 1024) {
      return jsonResponse({ error: 'Data audio tidak valid atau terlalu besar.' }, 400);
    }
    if (!ALLOWED_LANGUAGES[targetLang]) {
      return jsonResponse({ error: 'Bahasa tujuan tidak valid.' }, 400);
    }

    const normalizedMime = rawMime.split(';')[0];
    if (
      !ALLOWED_AUDIO_MIME_TYPES.has(rawMime) &&
      !ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)
    ) {
      return jsonResponse({ error: 'Format audio tidak didukung.' }, 400);
    }

    const apiKey = getGeminiApiKey(env);
    if (!apiKey) {
      return jsonResponse(
        { error: 'Layanan suara memerlukan GEMINI_API_KEY di Cloudflare Worker Secrets.' },
        503
      );
    }

    const primaryTargetName = ALLOWED_LANGUAGES[targetLang].name;
    const altTarget = resolveOppositeTarget(targetLang, targetLang, fallbackTargetLang);
    const altTargetName = ALLOWED_LANGUAGES[altTarget]?.name ?? 'English';
    const supportedList = Object.entries(ALLOWED_LANGUAGES)
      .map(([code, meta]) => `${code} (${meta.name})`)
      .join(', ');

    const isExplicitSource = sourceLang !== 'auto' && Boolean(ALLOWED_LANGUAGES[sourceLang]);
    const sourceName = isExplicitSource ? ALLOWED_LANGUAGES[sourceLang].name : '';

    const promptText = isExplicitSource
      ? `Listen carefully to this spoken ${sourceName} audio for Aston Inn Mataram hotel concierge.\n1. If there is only silence, breathing, clicks, or background noise with no clear spoken words, set hasSpeech to false and leave other fields empty.\n2. Otherwise set hasSpeech to true, transcribe ONLY the exact spoken ${sourceName} words into "transcript".\n3. Set "detectedLang" to "${sourceLang}" and "targetLang" to "${targetLang}".\n4. Translate "transcript" accurately, naturally, and concisely from ${sourceName} into ${primaryTargetName} and put it in "translatedText".`
      : `Listen carefully to this spoken audio for Aston Inn Mataram hotel concierge.\nAuto-detect ANY spoken language accurately (supported codes: ${supportedList}). Do NOT force words into Indonesian or English if another language like Japanese (ja), Korean (ko), Mandarin (zh-CN), Arabic (ar), etc. is spoken.\n\nTarget rules:\n- Primary Target: ${primaryTargetName} (${targetLang})\n- Fallback Target (use ONLY when speaker's detected language is ALREADY ${primaryTargetName}): ${altTargetName} (${altTarget})\n\nInstructions:\n1. If there is only silence, breathing, clicks, or background noise with no clear spoken words, set hasSpeech to false and leave other fields empty.\n2. Otherwise set hasSpeech to true, transcribe ONLY the exact spoken words in their original script/language into "transcript".\n3. Set "detectedLang" to the exact ISO code from the supported list.\n4. Set "targetLang" to Primary Target (${targetLang}) UNLESS detectedLang is ${targetLang}, in which case set "targetLang" to Fallback Target (${altTarget}). NEVER translate a language into itself!\n5. Translate "transcript" accurately and naturally into "targetLang" and put it in "translatedText".`;

    const rawJson = await generateContentWithFallback(
      apiKey,
      {
        contents: {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: audioBase64,
              },
            },
            { text: promptText },
          ],
        },
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            hasSpeech: { type: 'BOOLEAN' },
            detectedLang: { type: 'STRING' },
            targetLang: { type: 'STRING' },
            transcript: { type: 'STRING' },
            translatedText: { type: 'STRING' },
          },
          required: [
            'hasSpeech',
            'detectedLang',
            'targetLang',
            'transcript',
            'translatedText',
          ],
        },
      },
      11000,
      'Pemrosesan suara'
    );

    const parsed = JSON.parse((rawJson || '{}').trim()) as {
      hasSpeech?: boolean;
      detectedLang?: string;
      targetLang?: string;
      transcript?: string;
      translatedText?: string;
    };

    const hasSpeech = Boolean(parsed.hasSpeech);
    const transcript = (parsed.transcript ?? '').trim();
    const translatedText = (parsed.translatedText ?? '').trim();

    if (!hasSpeech || !transcript) {
      return jsonResponse({ empty: true });
    }

    const detectedLang = isExplicitSource
      ? sourceLang
      : normalizeServerLangCode(parsed.detectedLang) || 'en';
    const finalTarget = isExplicitSource
      ? targetLang
      : resolveOppositeTarget(detectedLang, targetLang, fallbackTargetLang);
    const returnedTarget = normalizeServerLangCode(parsed.targetLang);

    if (
      !translatedText ||
      (!isExplicitSource && returnedTarget !== finalTarget) ||
      detectedLang === finalTarget
    ) {
      try {
        const fixed = await detectAnyAndTranslateSmart(
          env,
          transcript,
          detectedLang,
          finalTarget,
          altTarget
        );
        return jsonResponse({
          empty: false,
          transcript,
          detectedLang: fixed.detectedLang,
          targetLang: fixed.targetLang,
          translatedText: fixed.translatedText,
          engine: fixed.engine,
        });
      } catch {
        if (!translatedText) {
          throw new Error('Gagal menerjemahkan ucapan.');
        }
      }
    }

    return jsonResponse({
      empty: false,
      transcript,
      detectedLang,
      targetLang: finalTarget,
      translatedText,
      engine: 'google-neural',
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Gagal memproses suara.';
    return jsonResponse({ error: message }, 502);
  }
}

export async function handleTranslate(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
    const sourceLang =
      typeof body?.sourceLang === 'string' ? body.sourceLang.trim() : 'auto';
    const targetLang =
      typeof body?.targetLang === 'string' ? body.targetLang.trim() : 'en';

    if (!rawText) {
      return jsonResponse({ error: 'Teks tidak boleh kosong.' }, 400);
    }
    if (rawText.length > 2500) {
      return jsonResponse({ error: 'Teks terlalu panjang (maksimal 2500 karakter).' }, 400);
    }
    if (sourceLang !== 'auto' && !ALLOWED_LANGUAGES[sourceLang]) {
      return jsonResponse({ error: 'Bahasa sumber tidak valid.' }, 400);
    }
    if (!ALLOWED_LANGUAGES[targetLang]) {
      return jsonResponse({ error: 'Bahasa tujuan tidak valid.' }, 400);
    }

    if (sourceLang !== 'auto' && sourceLang === targetLang) {
      return jsonResponse({ translatedText: rawText, engine: 'direct' });
    }

    const cacheKey = `${sourceLang}:${targetLang}:${rawText}`;
    const cached = translationCache.get(cacheKey);
    if (cached) {
      return jsonResponse({
        translatedText: cached.translatedText,
        engine: cached.engine,
        cached: true,
      });
    }

    const officialKey = (env.GOOGLE_TRANSLATE_API_KEY || '').trim();
    if (officialKey) {
      try {
        const result = await translateWithOfficialGoogleApi(
          rawText,
          sourceLang,
          targetLang,
          officialKey
        );
        setCache(cacheKey, {
          translatedText: result.translatedText,
          engine: 'google-translate',
        });
        return jsonResponse({
          translatedText: result.translatedText,
          detectedSourceLang: result.detectedSourceLang,
          engine: 'google-translate',
        });
      } catch {
        // Fall through
      }
    }

    if (Date.now() >= googlePublicBlockedUntil) {
      try {
        const result = await translateWithGooglePublic(rawText, sourceLang, targetLang);
        setCache(cacheKey, {
          translatedText: result.translatedText,
          engine: 'google-translate',
        });
        return jsonResponse({
          translatedText: result.translatedText,
          detectedSourceLang: result.detectedSourceLang,
          engine: 'google-translate',
        });
      } catch {
        // Fall through
      }
    }

    const translatedText = await translateWithGeminiFast(
      env,
      rawText,
      sourceLang,
      targetLang
    );
    setCache(cacheKey, { translatedText, engine: 'google-neural' });
    return jsonResponse({ translatedText, engine: 'google-neural' });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Gagal menerjemahkan teks.';
    return jsonResponse({ error: message }, 502);
  }
}

export async function handleTts(url: URL): Promise<Response> {
  try {
    const tl = (url.searchParams.get('tl') || '').trim();
    const q = (url.searchParams.get('q') || '').trim();

    const langConfig = ALLOWED_LANGUAGES[tl];
    if (!langConfig) {
      return jsonResponse({ error: 'Kode bahasa TTS tidak valid.' }, 400);
    }
    if (!q || q.length > 220) {
      return jsonResponse({ error: 'Panjang teks TTS harus 1–220 karakter.' }, 400);
    }

    const ttsUrl = new URL('https://translate.google.com/translate_tts');
    ttsUrl.searchParams.set('ie', 'UTF-8');
    ttsUrl.searchParams.set('client', 'tw-ob');
    ttsUrl.searchParams.set('tl', langConfig.ttsCode);
    ttsUrl.searchParams.set('q', q);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const upstream = await fetch(ttsUrl.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
          Referer: 'https://translate.google.com/',
        },
        signal: controller.signal,
      });

      if (!upstream.ok) {
        return jsonResponse({ error: 'Layanan suara sedang sibuk.' }, 502);
      }

      const audioBuf = await upstream.arrayBuffer();
      return new Response(audioBuf, {
        status: 200,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return jsonResponse({ error: 'Gagal mengambil audio suara.' }, 502);
  }
}

export async function handleTranscribe(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const audioBase64 =
      typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const rawMime =
      typeof body?.mimeType === 'string'
        ? body.mimeType.trim().toLowerCase()
        : 'audio/webm';
    const sourceLang =
      typeof body?.sourceLang === 'string' ? body.sourceLang.trim() : 'id';

    if (!audioBase64 || audioBase64.length > 8 * 1024 * 1024) {
      return jsonResponse({ error: 'Data audio tidak valid atau terlalu besar.' }, 400);
    }

    const normalizedMime = rawMime.split(';')[0];
    if (
      !ALLOWED_AUDIO_MIME_TYPES.has(rawMime) &&
      !ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)
    ) {
      return jsonResponse({ error: 'Format audio tidak didukung.' }, 400);
    }

    const langName = ALLOWED_LANGUAGES[sourceLang]?.name ?? 'Indonesian';
    const apiKey = getGeminiApiKey(env);
    if (!apiKey) {
      return jsonResponse(
        { error: 'Transkripsi server memerlukan GEMINI_API_KEY di Cloudflare Worker Secrets.' },
        503
      );
    }

    const text = await callGeminiModelRest(
      apiKey,
      'gemini-3.5-transcribe',
      {
        contents: {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: audioBase64,
              },
            },
            {
              text: `Transcribe this spoken audio accurately in ${langName}. Return ONLY the exact spoken words without timestamps, labels, or commentary. If silent or unintelligible, return an empty string.`,
            },
          ],
        },
      },
      null,
      11000
    );

    return jsonResponse({ text });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Gagal mentranskripsi suara.';
    return jsonResponse({ error: message }, 502);
  }
}
