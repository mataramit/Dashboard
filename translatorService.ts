import { normalizeBilingualCode } from '../constants/languages';

export interface TranslationResult {
  translatedText: string;
  engine: string;
  detectedSourceLang?: string;
}

export interface AutoPairTranslationResult {
  detectedLang: string;
  targetLang: string;
  translatedText: string;
  engine: string;
}

export interface VoiceTurnResult {
  empty: boolean;
  transcript?: string;
  detectedLang?: string;
  targetLang?: string;
  translatedText?: string;
  engine?: string;
}

const clientTranslationCache = new Map<string, TranslationResult>();

let sharedAudioEl: HTMLAudioElement | null = null;
let currentSpeechAbort: { cancelled: boolean } | null = null;

async function safeParseJson<T>(response: Response): Promise<T> {
  const rawText = await response.text();
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Server mengembalikan respons kosong.');
  }
  if (trimmed.startsWith('<')) {
    throw new Error('Koneksi ke server terputus sementara. Silakan coba lagi.');
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error('Format respons server tidak valid. Silakan coba lagi.');
  }
}

function getSharedAudio(): HTMLAudioElement {
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = 'auto';
  }
  return sharedAudioEl;
}

/**
 * Unlocks HTMLAudioElement playback on iOS Safari / Android Chrome
 * by playing a silent tiny WAV during a synchronous user tap gesture.
 */
export function unlockTranslatorAudioPlayback(): void {
  try {
    const audio = getSharedAudio();
    if (!audio.src || audio.paused) {
      audio.src =
        'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      audio.volume = 0;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Ignore unlock rejections on browsers that do not require it
        });
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // No-op
  }
}

export function stopSpeaking(): void {
  if (currentSpeechAbort) {
    currentSpeechAbort.cancelled = true;
    currentSpeechAbort = null;
  }
  if (sharedAudioEl) {
    sharedAudioEl.pause();
    sharedAudioEl.removeAttribute('src');
    sharedAudioEl.load();
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function splitTextForTTS(text: string, maxLen = 175): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.split(/(?<=[.!?。！？،\n])\s+/);
  const chunks: string[] = [];
  let buffer = '';

  for (const sentence of sentences) {
    if (!sentence) continue;
    if ((buffer + ' ' + sentence).trim().length <= maxLen) {
      buffer = (buffer ? buffer + ' ' : '') + sentence;
    } else {
      if (buffer) {
        chunks.push(buffer);
        buffer = '';
      }
      if (sentence.length <= maxLen) {
        buffer = sentence;
      } else {
        const words = sentence.split(/\s+/);
        for (const word of words) {
          if ((buffer + ' ' + word).trim().length <= maxLen) {
            buffer = (buffer ? buffer + ' ' : '') + word;
          } else {
            if (buffer) chunks.push(buffer);
            buffer = word.slice(0, maxLen);
          }
        }
      }
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

function speakWithBrowserFallback(
  text: string,
  speechCode: string
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = speechCode;
      utterance.rate = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const prefix = speechCode.split('-')[0].toLowerCase();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === speechCode.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      window.speechSynthesis.speak(utterance);
    } catch {
      resolve();
    }
  });
}

function playSingleAudioChunk(
  chunk: string,
  ttsCode: string,
  token: { cancelled: boolean }
): Promise<boolean> {
  return new Promise((resolve) => {
    if (token.cancelled) {
      resolve(false);
      return;
    }

    const audio = getSharedAudio();
    audio.volume = 1;
    const url = `/api/tts?tl=${encodeURIComponent(ttsCode)}&q=${encodeURIComponent(chunk)}`;

    const cleanup = () => {
      audio.onended = null;
      audio.onerror = null;
    };

    audio.onended = () => {
      cleanup();
      resolve(true);
    };
    audio.onerror = () => {
      cleanup();
      resolve(false);
    };

    audio.src = url;
    audio.play().catch(() => {
      cleanup();
      resolve(false);
    });
  });
}

export async function speakTranslatedText(
  text: string,
  ttsCode: string,
  speechCode: string,
  callbacks?: { onStart?: () => void; onEnd?: () => void }
): Promise<void> {
  stopSpeaking();
  const clean = text.trim();
  if (!clean) return;

  const token = { cancelled: false };
  currentSpeechAbort = token;
  callbacks?.onStart?.();

  try {
    const chunks = splitTextForTTS(clean);
    for (const chunk of chunks) {
      if (token.cancelled) break;
      const played = await playSingleAudioChunk(chunk, ttsCode, token);
      if (!played && !token.cancelled) {
        await speakWithBrowserFallback(chunk, speechCode);
      }
    }
  } finally {
    if (currentSpeechAbort === token) {
      currentSpeechAbort = null;
    }
    callbacks?.onEnd?.();
  }
}

async function queryBrowserGoogleTranslate(
  text: string,
  sl: string,
  tl: string,
  signal?: AbortSignal
): Promise<{ translatedText: string; detectedSourceLang?: string }> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
    sl
  )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;

  const timeoutController = new AbortController();
  const timer = window.setTimeout(() => timeoutController.abort(), 2800);
  const onParentAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onParentAbort);

  try {
    const response = await fetch(url, { signal: timeoutController.signal });
    if (!response.ok) {
      throw new Error(`Google Translate HTTP ${response.status}`);
    }
    const data = await safeParseJson<unknown[]>(response);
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
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

export async function translateText(
  text: string,
  sourceLang: string,
  targetLang: string,
  signal?: AbortSignal
): Promise<TranslationResult> {
  const clean = text.trim();
  if (!clean) {
    return { translatedText: '', engine: 'direct' };
  }
  if (sourceLang === targetLang) {
    return { translatedText: clean, engine: 'direct' };
  }

  const cacheKey = `${sourceLang}:${targetLang}:${clean}`;
  const cached = clientTranslationCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const direct = await queryBrowserGoogleTranslate(
      clean,
      sourceLang,
      targetLang,
      signal
    );
    const result: TranslationResult = {
      translatedText: direct.translatedText,
      engine: 'google-translate',
      detectedSourceLang: direct.detectedSourceLang,
    };
    clientTranslationCache.set(cacheKey, result);
    return result;
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  const response = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: clean, sourceLang, targetLang }),
    signal,
  });

  const payload = await safeParseJson<{
    translatedText?: string;
    engine?: string;
    detectedSourceLang?: string;
    error?: string;
  }>(response);

  if (!response.ok || !payload.translatedText) {
    throw new Error(payload.error || 'Terjemahan gagal diproses.');
  }

  const result: TranslationResult = {
    translatedText: payload.translatedText,
    engine: payload.engine || 'google-translate',
    detectedSourceLang: payload.detectedSourceLang,
  };

  if (clientTranslationCache.size >= 250) {
    const oldest = clientTranslationCache.keys().next().value;
    if (oldest) clientTranslationCache.delete(oldest);
  }
  clientTranslationCache.set(cacheKey, result);
  return result;
}

function pickAlternateTarget(detectedLang: string, preferredFallback?: string): string {
  const normDetected = normalizeBilingualCode(detectedLang);
  const normFallback = preferredFallback ? normalizeBilingualCode(preferredFallback) : '';
  if (normFallback && normFallback !== normDetected) {
    return normFallback;
  }
  return normDetected === 'id' ? 'en' : 'id';
}

export async function translateAutoPairText(
  text: string,
  sourceLangOrA: string,
  targetLangOrB: string,
  fallbackTargetLang?: string,
  signal?: AbortSignal
): Promise<AutoPairTranslationResult> {
  const clean = text.trim();
  const normSource = normalizeBilingualCode(sourceLangOrA);
  const normTarget = normalizeBilingualCode(targetLangOrB);
  const normFallback = fallbackTargetLang
    ? normalizeBilingualCode(fallbackTargetLang)
    : undefined;

  if (!clean) {
    return {
      detectedLang: normSource,
      targetLang: normTarget,
      translatedText: '',
      engine: 'direct',
    };
  }

  const finalTarget =
    normSource === normTarget
      ? pickAlternateTarget(normSource, normFallback)
      : normTarget;

  const direct = await translateText(clean, normSource, finalTarget, signal);
  return {
    detectedLang: normSource,
    targetLang: finalTarget,
    translatedText: direct.translatedText,
    engine: direct.engine,
  };
}

export async function processVoiceTurn(
  blob: Blob,
  sourceLang: string,
  targetLang: string,
  fallbackTargetLang?: string,
  signal?: AbortSignal
): Promise<VoiceTurnResult> {
  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const audioBase64 = btoa(binary);

  const response = await fetch('/api/voice-turn', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      mimeType: blob.type || 'audio/webm',
      sourceLang: normalizeBilingualCode(sourceLang),
      targetLang: normalizeBilingualCode(targetLang),
      fallbackTargetLang: fallbackTargetLang
        ? normalizeBilingualCode(fallbackTargetLang)
        : undefined,
    }),
    signal,
  });

  const payload = await safeParseJson<VoiceTurnResult & { error?: string }>(
    response
  );
  if (!response.ok) {
    throw new Error(payload.error || 'Gagal menerjemahkan suara.');
  }
  return payload;
}
