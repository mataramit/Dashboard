import dotenv from 'dotenv';
import { execFile } from 'child_process';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import net from 'net';
import path from 'path';
import { Readable } from 'stream';
import type { ReadableStream as NodeReadableStream } from 'stream/web';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import { WebSocket, WebSocketServer } from 'ws';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { fleetStore, isForceLogoutExcludedPackage } from './server/fleetStore.ts';
import { toPublicSheetsSync } from './server/appsScriptSync.ts';
import { proxyGoogleDriveMedia } from './server/gdriveMediaProxy.ts';
import {
  UPLOADS_DIR,
  createEvent,
  createScreen,
  deleteEvent,
  deleteScreen,
  getPublicScreenPayload,
  getSignageSnapshotForSync,
  getSignageState,
  registerSseClient,
  restoreSignageFromSync,
  safeDeleteUnreferencedUploads,
  unregisterSseClient,
  updateEvent,
  updateScreen,
} from './server/signageStore.ts';
import { buildZipBuffer, collectDirectoryEntries } from './server/zipArchive.ts';
import {
  buildAndroidKioskProjectZip,
  buildLgWebOsPackageZip,
  buildSignageManifestJson,
} from './server/signagePackageBuilder.ts';
import {
  isValidWhatsAppNumber,
  normalizeEmail,
  normalizeWhatsAppNumber,
  sanitizeDepartment,
  sanitizePermissions,
  usersStore,
  type MenuPermissionKey,
  type UserAccessRecord,
  type UserAuthType,
} from './server/usersStore.ts';
import {
  BiometricChallengeStore,
  deriveWebAuthnRpInfo,
  verifyAndroidNativeAssertion,
  verifyAndroidNativeRegistration,
  verifyWebAuthnAssertion,
  verifyWebAuthnRegistration,
} from './server/biometricUtils.ts';
import {
  foStore,
  type CarLogDirection,
  type FoActorInfo,
  type OfferHandleStatus,
  type WaNotificationCategory,
  type WorkOrderStatus,
} from './server/foStore.ts';
import {
  mealStore,
  type MealActorInfo,
  type MealFeedbackQuestionType,
} from './server/mealStore.ts';
import {
  modStore,
  type ModActorInfo,
  type ModAnswerEntry,
} from './server/modStore.ts';
import {
  buildHkRoomCaptureBlock,
  getHkWitaDateAndTime,
  hkStore,
  type HkActorInfo,
} from './server/hkStore.ts';
import {
  financeStore,
  type FbActorInfo,
} from './server/financeStore.ts';
import {
  buildKitchenExpiryWaMessage,
  getKitchenWitaHour,
  getKitchenWitaNow,
  isKitchenReminderLeader,
  kitchenStore,
} from './server/kitchenStore.ts';
import {
  buildGStoreOutNoticeHtml,
  buildGStoreOutNoticeMessage,
  gstoreStore,
  isGStoreDefaultNoticeUser,
  type GStoreActor,
  type GStoreBatchEntry,
} from './server/gstoreStore.ts';
import { readGStoreDocumentWithGemini } from './server/gstoreDocReader.ts';
import {
  arcadeStore,
  type ArcadeGameType,
  type ArcadePlayerRef,
} from './server/arcadeStore.ts';
import {
  buildPermitCaptureBlock,
  hrStageLabel,
  hrStore,
  type HrPermitActorInfo,
  type HrPermitRecord,
  type HrPermitStage,
} from './server/hrStore.ts';
import { readKitchenLabelWithGemini } from './server/kitchenLabelReader.ts';
import {
  encodeBytesToBase64,
  reverseGeocodeCoordinates,
  salesStore,
} from './server/salesStore.ts';
import type {
  ModPhotoConditionMode,
  ModQuestionType,
  ModVerificationType,
} from './src/data/modTemplate.ts';
import { verifyModCaptureWithGemini } from './server/modVisionVerifier.ts';
import {
  buildPersonalizedSuggestions,
  decodeAstonPhotoDataUrl,
  isValidAstonPhotoId,
  runAstonChat,
  type AstonActionType,
  type AstonChatMessageInput,
  type AstonReportCard,
} from './server/astonAssistant.ts';
import {
  dispatchWorkOrderWhatsApp,
  sendDirectWhatsAppText,
  testWhatsAppGateway,
} from './server/waNotifier.ts';
import { buildUserNotifications } from './server/notificationsBuilder.ts';
import { getDailyGoldPrices } from './server/goldPriceService.ts';
import { getDailyExchangeRates } from './server/exchangeRateService.ts';
import { getMataramWeather } from './server/weatherService.ts';
import { PresenceTracker, type OnlinePresenceStatus } from './server/presenceCore.ts';
import { ArcadeInviteStore, type ArcadeRoomInvite } from './server/arcadeInvites.ts';
import { APP_UPDATES } from './src/shared/appUpdates.ts';
import {
  buildApprovalEmailHtml,
  buildApprovalWaMessage,
  isValidAppsScriptUrl,
  parseEmailList,
  renderApprovalResultPage,
  renderKitchenUsedConfirmPage,
  sendViaApprovalAppsScript,
  signApprovalToken,
  verifyApprovalToken,
  type ApprovalEmailTargetType,
} from './server/approvalEmailService.ts';
import {
  doesDepartmentMatch,
  getPushActorKey,
  sendWebPushBroadcast,
  type PushSubscriptionRecord,
  type WebPushMessagePayload,
  type WebPushSendResult,
} from './server/webPush.ts';
import type { SignageMediaItem, SignageTransitionType } from './src/types';

const execFileAsync = promisify(execFile);

const PROVISION_SCRIPT = `#!/usr/bin/env bash
# DisplayGrid Hotel Google TV Bulk Provisioning Script (ADB over LAN)
# Usage: ./provision-hotel-tv.sh <TV_IP_ADDRESS> <PAIRING_CODE>
# Example: ./provision-hotel-tv.sh 192.168.50.101 A8K2P9

set -e
TV_IP="$1"
PAIRING_CODE="$2"
APK_PATH="./DisplayGridAgent.apk"

if [ -z "$TV_IP" ]; then
  echo "Usage: $0 <TV_IP_ADDRESS> [PAIRING_CODE]"
  exit 1
fi

echo "[1/4] Connecting to Google TV via ADB ($TV_IP:5555)..."
adb connect "\${TV_IP}:5555"

echo "[2/4] Installing DisplayGrid TV Agent APK..."
if [ -f "$APK_PATH" ]; then
  adb -s "\${TV_IP}:5555" install -r "$APK_PATH"
else
  echo "Notice: Place compiled DisplayGridAgent.apk next to this script for APK install."
fi

echo "[3/4] Granting Device Owner privilege (enables silent uninstall, Wi-Fi lock, settings lock)..."
adb -s "\${TV_IP}:5555" shell dpm set-device-owner com.displaygrid.agent/.DisplayGridDeviceAdmin || true

echo "[4/4] Launching DisplayGrid Kiosk Player..."
adb -s "\${TV_IP}:5555" shell am start -n com.displaygrid.agent/.MainActivity --es pairingCode "$PAIRING_CODE"
echo "Done. Check DisplayGrid Console to verify live heartbeat."
`;

function parseValidIpv4Target(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?$/);
  if (!match) return null;
  for (let i = 1; i <= 4; i++) {
    const octet = Number(match[i]);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
  }
  const port = match[5] ? Number(match[5]) : 5555;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}.${Number(match[4])}:${port}`;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();
const keyEnvPath = path.resolve(__dirname, 'Key.env');
if (fs.existsSync(keyEnvPath)) {
  dotenv.config({ path: keyEnvPath });
}
const sasongkoEnvPath = path.resolve(__dirname, 'sasongko.env');
if (fs.existsSync(sasongkoEnvPath)) {
  dotenv.config({ path: sasongkoEnvPath });
}

const PORT = Number(process.env.PORT) || 3000;
const PMS_HOST = 'apse1.pms.sentec.io';
const PMS_URL = `https://${PMS_HOST}`;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} melebihi batas waktu (${ms}ms).`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// Allowlisted languages mapped to human-readable English names and Google TTS codes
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

// Bounded in-memory translation cache for instant repeat responses
const translationCache = new Map<string, { translatedText: string; engine: string }>();
const MAX_CACHE_ENTRIES = 500;

function setCache(key: string, value: { translatedText: string; engine: string }) {
  if (translationCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = translationCache.keys().next().value;
    if (firstKey) translationCache.delete(firstKey);
  }
  translationCache.set(key, value);
}

// Track Google public gtx cooldown when egress IP is rate-limited (429)
let googlePublicBlockedUntil = 0;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function measureTcpLatency(host: string, port: number, timeoutMs = 4500): Promise<number> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const socket = net.createConnection({ host, port });

    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('TCP connection timeout'));
    }, timeoutMs);

    socket.once('connect', () => {
      const elapsed = Math.max(1, Math.round(performance.now() - start));
      clearTimeout(timer);
      socket.destroy();
      resolve(elapsed);
    });

    socket.once('error', (err) => {
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    });
  });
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

async function generateContentWithFallback(
  ai: GoogleGenAI,
  request: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    systemInstruction?: string;
    responseMimeType?: string;
    responseSchema?: NonNullable<
      Parameters<GoogleGenAI['models']['generateContent']>[0]['config']
    >['responseSchema'];
  },
  timeoutMs: number,
  label: string
) {
  const buildConfig = (thinkingLevel: ThinkingLevel) => ({
    thinkingConfig: { thinkingLevel },
    ...(request.systemInstruction ? { systemInstruction: request.systemInstruction } : {}),
    ...(request.responseMimeType ? { responseMimeType: request.responseMimeType } : {}),
    ...(request.responseSchema ? { responseSchema: request.responseSchema } : {}),
  });

  try {
    return await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: request.contents,
        config: buildConfig(ThinkingLevel.LOW),
      }),
      timeoutMs,
      label
    );
  } catch (primaryErr) {
    try {
      return await withTimeout(
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: request.contents,
          config: buildConfig(ThinkingLevel.MINIMAL),
        }),
        timeoutMs,
        label
      );
    } catch {
      throw new Error(formatGeminiErrorMessage(primaryErr, `${label} gagal diproses.`));
    }
  }
}

async function translateWithGeminiFast(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Translation service unavailable: missing GEMINI_API_KEY');
  }

  const targetName = ALLOWED_LANGUAGES[targetLang]?.name ?? targetLang;
  const sourceName =
    sourceLang === 'auto'
      ? 'the detected source language'
      : (ALLOWED_LANGUAGES[sourceLang]?.name ?? sourceLang);

  const response = await generateContentWithFallback(
    ai,
    {
      contents: `Translate from ${sourceName} into ${targetName}:\n${text}`,
      systemInstruction:
        'You are a real-time professional voice translator for Aston Inn Mataram hotel. Translate the input accurately, naturally, and idiomatically into the target language. Output ONLY the final translated text with proper punctuation and zero commentary, quotes, or markdown.',
    },
    9000,
    'Terjemahan AI'
  );

  const translated = response.text?.trim();
  if (!translated) {
    throw new Error('Empty translation returned from Gemini');
  }
  return translated;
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

async function detectAnyAndTranslateSmart(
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

  // If fixed source language matches primary target, switch target so we never echo same language
  if (normSource !== 'auto') {
    const finalTarget = resolveOppositeTarget(
      normSource,
      normPrimaryTarget,
      normFallback
    );
    const officialKey = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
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
    const translated = await translateWithGeminiFast(text, normSource, finalTarget);
    return {
      detectedLang: normSource,
      targetLang: finalTarget,
      translatedText: translated,
      engine: 'google-neural',
    };
  }

  // Auto-detect source language cleanly across ALL languages
  const officialKey = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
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

  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Translation service unavailable: missing GEMINI_API_KEY');
  }

  const primaryName = ALLOWED_LANGUAGES[normPrimaryTarget]?.name ?? normPrimaryTarget;
  const altTarget = resolveOppositeTarget(normPrimaryTarget, normPrimaryTarget, normFallback);
  const altName = ALLOWED_LANGUAGES[altTarget]?.name ?? altTarget;
  const supportedList = Object.entries(ALLOWED_LANGUAGES)
    .map(([code, meta]) => `${code} (${meta.name})`)
    .join(', ');

  const response = await generateContentWithFallback(
    ai,
    {
      contents: `Supported language codes: ${supportedList}\nPrimary Target: ${primaryName} (${normPrimaryTarget})\nFallback Target (ONLY if input is already ${primaryName}): ${altName} (${altTarget})\n\nInput text:\n${text}`,
      systemInstruction:
        'Detect the exact language of the input text and return its code in "detectedLang". Choose targetLang: use Primary Target UNLESS the input is already in Primary Target, in which case use Fallback Target. NEVER set targetLang equal to detectedLang. Translate the input naturally into targetLang. Output ONLY valid JSON.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLang: { type: Type.STRING },
          targetLang: { type: Type.STRING },
          translatedText: { type: Type.STRING },
        },
        required: ['detectedLang', 'targetLang', 'translatedText'],
      },
    },
    9000,
    'Deteksi bahasa'
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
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
    translatedText = await translateWithGeminiFast(text, detectedLang, expectedTarget);
  }

  return {
    detectedLang,
    targetLang: expectedTarget,
    translatedText,
    engine: 'google-neural',
  };
}

async function detectPairAndTranslateText(
  text: string,
  langA: string,
  langB: string
): Promise<{
  detectedLang: string;
  targetLang: string;
  translatedText: string;
  engine: string;
}> {
  if (langA === 'auto') {
    return detectAnyAndTranslateSmart(text, 'auto', langB);
  }
  return detectAnyAndTranslateSmart(text, 'auto', langB, langA);
}

// ============================================================================
// HMAC Sessions, Password Auth & Per-Menu Access Control
// ============================================================================
const SESSION_COOKIE_NAME = 'aston_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function resolveNodeSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const dataDir = path.resolve(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const secretFile = path.join(dataDir, '.session_secret');
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = resolveNodeSessionSecret();

interface SessionTokenPayload {
  email: string;
  name: string;
  picture?: string;
  authType?: UserAuthType;
  username?: string;
  exp: number;
}

function signSessionToken(payload: SessionTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifySessionToken(token: string): SessionTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<SessionTokenPayload>;
    if (
      typeof parsed.email !== 'string' ||
      !parsed.email ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      email: normalizeEmail(parsed.email),
      name: typeof parsed.name === 'string' && parsed.name ? parsed.name : parsed.email,
      picture: typeof parsed.picture === 'string' ? parsed.picture : undefined,
      authType: 'staff',
      username: typeof parsed.username === 'string' ? parsed.username : undefined,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function parseCookieHeader(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  const result: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function parseCookies(req: express.Request): Record<string, string> {
  return parseCookieHeader(req.headers.cookie);
}

function extractSessionAuth(req: express.Request): {
  payload: SessionTokenPayload | null;
  viaCookie: boolean;
} {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = verifySessionToken(token);
    if (verified) {
      return { payload: verified, viaCookie: false };
    }
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const verified = verifySessionToken(cookieToken);
    if (verified) {
      return { payload: verified, viaCookie: true };
    }
  }
  return { payload: null, viaCookie: false };
}

function isRequestHttps(req: express.Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return req.secure || req.protocol === 'https';
}

function resolveRequestOrigin(req: express.Request): string {
  const proto = isRequestHttps(req) ? 'https' : 'http';
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : req.get('host')) || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function setSessionCookie(
  res: express.Response,
  token: string,
  req?: express.Request
): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const isHttps = req ? isRequestHttps(req) : true;
  if (isHttps) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`
    );
    return;
  }
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`
  );
}

function clearSessionCookie(
  res: express.Response,
  req?: express.Request
): void {
  const isHttps = req ? isRequestHttps(req) : true;
  if (isHttps) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
    );
    return;
  }
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

function passesCsrfCheck(req: express.Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  const xRequestedWith = req.headers['x-requested-with'];
  if (typeof xRequestedWith === 'string' && xRequestedWith.trim().length > 0) {
    return true;
  }
  const expectedHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : req.get('host')) || '';
  const origin = req.get('origin') || req.get('referer');
  if (!origin) return false;
  try {
    return new URL(origin).host === expectedHost;
  } catch {
    return false;
  }
}

interface ResolvedSessionUser {
  email: string;
  contactEmail?: string;
  name: string;
  picture?: string;
  authType: UserAuthType;
  username?: string;
  department?: string;
  whatsappNumber?: string;
  isDepartmentAdmin?: boolean;
  isRegistered: boolean;
  isActive: boolean;
  isOwner: boolean;
  permissions: MenuPermissionKey[];
}

function resolveSessionUser(payload: SessionTokenPayload): ResolvedSessionUser {
  const dbUser = usersStore.findUserByIdentity({
    authType: payload.authType,
    email: payload.email,
    username: payload.username,
  });
  if (!dbUser) {
    return {
      email: payload.email,
      name: payload.name,
      picture: payload.picture,
      authType: 'staff',
      username: payload.username,
      isRegistered: false,
      isActive: false,
      isOwner: false,
      permissions: [],
    };
  }
  const activePerms = dbUser.isActive ? dbUser.permissions : [];
  return {
    email: dbUser.email,
    contactEmail: dbUser.contactEmail,
    name: dbUser.displayName || payload.name,
    picture: dbUser.profileUpdatedAt
      ? dbUser.avatarUrl
      : dbUser.avatarUrl || payload.picture,
    authType: 'staff',
    username: dbUser.username,
    department: dbUser.department,
    whatsappNumber: dbUser.whatsappNumber,
    isDepartmentAdmin: Boolean(dbUser.isDepartmentAdmin),
    isRegistered: true,
    isActive: dbUser.isActive,
    isOwner: dbUser.isOwner,
    permissions: activePerms,
  };
}

function getActorKeyForUser(user: {
  username?: string;
  email?: string;
}): string {
  if (user.username && user.username.trim()) {
    return `staff:${user.username.trim().toLowerCase()}`;
  }
  return `staff:${(user.email || 'user').trim().toLowerCase()}`;
}

function toFoActor(user: ResolvedSessionUser): FoActorInfo {
  return {
    key: getActorKeyForUser(user),
    name: user.name,
    department: user.department || '-',
    whatsappNumber: user.whatsappNumber,
    isOwner: user.isOwner,
  };
}

const requireRegisteredUser: express.RequestHandler = (req, res, next) => {
  const { payload, viaCookie } = extractSessionAuth(req);
  if (!payload) {
    res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    return;
  }
  if (viaCookie && !passesCsrfCheck(req)) {
    res.status(403).json({ error: 'Validasi keamanan permintaan gagal.' });
    return;
  }
  const user = resolveSessionUser(payload);
  if (!user.isRegistered || !user.isActive) {
    res.status(403).json({
      error: 'Akun Anda belum terdaftar atau sedang dinonaktifkan oleh admin.',
    });
    return;
  }
  (req as express.Request & { authUser?: ResolvedSessionUser }).authUser = user;
  next();
};

function requireMenuPermission(permission: MenuPermissionKey): express.RequestHandler {
  return requireAnyMenuPermission([permission]);
}

function requireAnyMenuPermission(permissions: MenuPermissionKey[]): express.RequestHandler {
  return (req, res, next) => {
    const { payload, viaCookie } = extractSessionAuth(req);
    if (!payload) {
      res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
      return;
    }
    if (viaCookie && !passesCsrfCheck(req)) {
      res.status(403).json({ error: 'Validasi keamanan permintaan gagal.' });
      return;
    }
    const user = resolveSessionUser(payload);
    if (!user.isRegistered || !user.isActive) {
      res.status(403).json({
        error: 'Akun Anda belum terdaftar atau sedang dinonaktifkan oleh admin.',
      });
      return;
    }
    if (!permissions.some((perm) => user.permissions.includes(perm))) {
      res.status(403).json({
        error: `Anda tidak memiliki izin akses untuk menu ${permissions[0]}.`,
      });
      return;
    }
    (req as express.Request & { authUser?: ResolvedSessionUser }).authUser = user;
    next();
  };
}

async function startServer() {
  const dashboardBootSyncProvider = {
    getSignage: getSignageSnapshotForSync,
    restoreSignage: restoreSignageFromSync,
    getSalesCalls: () => salesStore.getRawState().calls,
    restoreSalesCalls: (calls: Parameters<typeof salesStore.restoreCalls>[0]) =>
      salesStore.restoreCalls(calls),
  };
  if (usersStore.isUnseededDatabase()) {
    try {
      await usersStore.pullFromGoogleSheets(dashboardBootSyncProvider, 8000);
    } catch {
      // Non-fatal if offline or Sheets unavailable at boot
    }
  }
  await usersStore.applyEnvDefaultAdminPasswordIfNeeded(
    process.env.ADMIN_DEFAULT_USERNAME,
    process.env.ADMIN_DEFAULT_PASSWORD
  );
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '20mb' }));

  // Real-time PMS connection latency check to apse1.pms.sentec.io
  app.get('/api/pms-status', async (_req, res) => {
    const checkedAt = new Date().toISOString();
    let tcpLatencyMs: number | null = null;
    let httpLatencyMs: number | null = null;
    let httpStatus: number | null = null;
    let errorMsg: string | undefined;

    try {
      tcpLatencyMs = await measureTcpLatency(PMS_HOST, 443, 4500);
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'TCP connection failed';
    }

    try {
      const httpStart = performance.now();
      const headRes = await fetch(PMS_URL, {
        method: 'HEAD',
        signal: AbortSignal.timeout(5000),
      });
      httpLatencyMs = Math.max(1, Math.round(performance.now() - httpStart));
      httpStatus = headRes.status;
    } catch (err) {
      if (!errorMsg) {
        errorMsg = err instanceof Error ? err.message : 'HTTPS request failed';
      }
    }

    const effectiveLatency = tcpLatencyMs ?? httpLatencyMs;
    const isReachable = effectiveLatency !== null && (httpStatus === null || httpStatus < 500);

    let status: 'online' | 'degraded' | 'offline' = 'offline';
    if (isReachable && effectiveLatency !== null) {
      status = effectiveLatency <= 220 ? 'online' : 'degraded';
    }

    res.json({
      ok: status !== 'offline',
      host: PMS_HOST,
      status,
      latencyMs: effectiveLatency,
      httpLatencyMs,
      httpStatus,
      checkedAt,
      ...(status === 'offline' && errorMsg ? { error: errorMsg } : {}),
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const raw = String(process.env.ANDROID_APP_SHA256_FINGERPRINTS || '').trim();
    const fingerprints = raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(
      fingerprints.length > 0
        ? [
            {
              relation: ['delegate_permission/common.handle_all_urls'],
              target: {
                namespace: 'android_app',
                package_name: 'com.astonmataram.wifi',
                sha256_cert_fingerprints: fingerprints,
              },
            },
          ]
        : []
    );
  });

  // Stateless Speedtest endpoints (zero storage/logging)
  const SPEEDTEST_MAX_BYTES = 25 * 1024 * 1024;
  const speedtestChunk = (() => {
    const buf = Buffer.allocUnsafe(64 * 1024);
    let state = 0x9e3779b9;
    for (let i = 0; i < buf.length; i++) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      buf[i] = state & 0xff;
    }
    return buf;
  })();

  app.get('/api/speedtest/ping', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
      ok: true,
      runtime: 'node',
      serverTime: Date.now(),
      colo: null,
      city: null,
      country: null,
      asn: null,
      isp: null,
      clientIp:
        (req.headers['x-forwarded-for'] as string | undefined)
          ?.split(',')[0]
          ?.trim() ||
        req.ip ||
        null,
    });
  });

  app.get('/api/speedtest/download', (req, res) => {
    const requested = Number(req.query.bytes);
    const totalBytes = Number.isFinite(requested)
      ? Math.max(0, Math.min(SPEEDTEST_MAX_BYTES, Math.floor(requested)))
      : 4 * 1024 * 1024;

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(totalBytes));
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Pragma', 'no-cache');

    if (totalBytes === 0) {
      res.status(200).end();
      return;
    }

    let remaining = totalBytes;
    let aborted = false;
    req.on('close', () => {
      aborted = true;
    });

    const writeMore = () => {
      while (!aborted && remaining > 0) {
        const nextLen = Math.min(remaining, speedtestChunk.length);
        const slice =
          nextLen === speedtestChunk.length
            ? speedtestChunk
            : speedtestChunk.subarray(0, nextLen);
        remaining -= nextLen;
        const ok = res.write(slice);
        if (!ok) {
          res.once('drain', writeMore);
          return;
        }
      }
      if (!aborted && remaining <= 0) {
        res.end();
      }
    };

    writeMore();
  });

  app.post('/api/speedtest/upload', (req, res) => {
    let receivedBytes = 0;
    let settled = false;

    const finish = (status: number, body: Record<string, unknown>) => {
      if (settled) return;
      settled = true;
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.status(status).json(body);
    };

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      receivedBytes += chunk.length;
      if (receivedBytes > SPEEDTEST_MAX_BYTES) {
        req.pause();
        finish(413, { error: 'Ukuran payload melebihi batas 25 MB.' });
      }
    });

    req.on('end', () => {
      finish(200, {
        ok: true,
        receivedBytes,
        serverTime: Date.now(),
      });
    });

    req.on('error', () => {
      finish(400, { error: 'Koneksi upload terputus.' });
    });
  });

  const dashboardSignageSyncProvider = {
    getSignage: getSignageSnapshotForSync,
    restoreSignage: restoreSignageFromSync,
    getSalesCalls: () => salesStore.getRawState().calls,
    restoreSalesCalls: (calls: Parameters<typeof salesStore.restoreCalls>[0]) =>
      salesStore.restoreCalls(calls),
    readSalesPhotoBase64: (photoId: string) => {
      const bytes = salesStore.readDiskPhoto(photoId);
      return bytes ? encodeBytesToBase64(bytes) : null;
    },
    onSalesDrivePhotoUploaded: (
      callId: string,
      driveFileId: string,
      driveUrl: string
    ) => {
      salesStore.setDriveFileInfo(callId, driveFileId, driveUrl);
    },
  };
  const autoSyncDashboardSheets = () => {
    void usersStore.autoSyncToGoogleSheetsIfEnabled(dashboardSignageSyncProvider);
  };

  // ============================================================================
  // Username & Password Authentication & Users Access Control API
  // ============================================================================
  const presenceTracker = new PresenceTracker();

  app.get('/api/auth/session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const { payload } = extractSessionAuth(req);
    const user = payload ? resolveSessionUser(payload) : null;
    if (user?.isRegistered && user?.isActive) {
      presenceTracker.touch({
        userKey: getActorKeyForUser(user),
        displayName: user.name || user.username || 'Staff',
        department: user.department,
        isOwner: user.isOwner,
        isDepartmentAdmin: user.isDepartmentAdmin,
        state: 'active',
      });
    }
    const needsSetup = usersStore.needsOwnerPasswordSetup();
    const canSeeUsers = Boolean(
      user?.isRegistered && user?.isActive && user.permissions.includes('users')
    );
    const refreshedToken =
      payload && user
        ? signSessionToken({
            ...payload,
            exp: Date.now() + SESSION_TTL_MS,
          })
        : undefined;
    if (refreshedToken) {
      setSessionCookie(res, refreshedToken, req);
    }
    res.json({
      authenticated: Boolean(user),
      ownerNeedsPasswordSetup: needsSetup,
      ...(refreshedToken ? { token: refreshedToken } : {}),
      user,
      ...(canSeeUsers
        ? {
            pendingAccessRequestsCount:
              usersStore.getPendingAccessRequestsCount(),
          }
        : {}),
    });
  });

  let lastFallbackSheetsPullAt = 0;

  app.post('/api/auth/staff-login', async (req, res) => {
    const username =
      typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Username dan password wajib diisi.' });
      return;
    }

    let verifiedUser = await usersStore.verifyStaffCredentials(username, password);
    if (!verifiedUser) {
      const candidateUser = usersStore.findUserByUsername(username);
      const candidateNeedsSync =
        usersStore.isUnseededDatabase() ||
        !candidateUser ||
        !candidateUser.passwordHash ||
        !candidateUser.passwordSalt;
      if (candidateNeedsSync) {
        const nowMs = Date.now();
        if (nowMs - lastFallbackSheetsPullAt >= 15_000) {
          lastFallbackSheetsPullAt = nowMs;
          try {
            await usersStore.pullFromGoogleSheets(dashboardSignageSyncProvider, 8000);
          } catch {
            // Ignore network errors during fallback pull
          }
        }
        await usersStore.applyEnvDefaultAdminPasswordIfNeeded(
          process.env.ADMIN_DEFAULT_USERNAME,
          process.env.ADMIN_DEFAULT_PASSWORD
        );
        verifiedUser = await usersStore.verifyStaffCredentials(username, password);
      }
    }
    if (!verifiedUser) {
      if (usersStore.needsOwnerPasswordSetup()) {
        res.status(401).json({
          error:
            'Kata sandi admin belum tersedia di server ini maupun di Google Sheet. Isi ADMIN_DEFAULT_PASSWORD di Secrets/.env atau sinkronkan data user ber-password ke Google Sheet.',
        });
        return;
      }
      res.status(401).json({ error: 'Username atau password salah.' });
      return;
    }
    if (!verifiedUser.isActive) {
      res.status(403).json({
        error: 'Akun Anda sedang dinonaktifkan oleh admin.',
      });
      return;
    }

    const tokenPayload: SessionTokenPayload = {
      email: verifiedUser.email,
      name: verifiedUser.displayName,
      authType: 'staff',
      username: verifiedUser.username,
      exp: Date.now() + SESSION_TTL_MS,
    };
    const sessionToken = signSessionToken(tokenPayload);
    setSessionCookie(res, sessionToken, req);
    const user = resolveSessionUser(tokenPayload);

    res.json({
      authenticated: true,
      ownerNeedsPasswordSetup: usersStore.needsOwnerPasswordSetup(),
      token: sessionToken,
      user,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const { payload } = extractSessionAuth(req);
    const user = payload ? resolveSessionUser(payload) : null;
    if (user) {
      presenceTracker.remove(getActorKeyForUser(user));
    }
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  // ============================================================================
  // Biometric / Passkey Login (WebAuthn + Android Keystore ECDSA)
  // ============================================================================
  const biometricChallengeStore = new BiometricChallengeStore();

  const getBiometricRpInfo = (req: express.Request) => {
    const originHeader =
      typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const forwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host']
        : '';
    const hostHeader = forwardedHost || req.headers.host || '';
    return deriveWebAuthnRpInfo(originHeader, hostHeader);
  };

  app.get('/api/auth/biometric/status', requireRegisteredUser, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    const credentials = usersStore.listUserBiometrics({
      authType: authUser.authType,
      email: authUser.email,
      username: authUser.username,
    });
    res.json({ ok: true, credentials });
  });

  app.post(
    '/api/auth/biometric/register/options',
    requireRegisteredUser,
    (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
        .authUser;
      const dbUser = usersStore.findUserByIdentity({
        authType: authUser.authType,
        email: authUser.email,
        username: authUser.username,
      });
      if (!dbUser || !dbUser.isActive) {
        res.status(403).json({ error: 'Akun tidak aktif.' });
        return;
      }
      const rp = getBiometricRpInfo(req);
      if (!rp.isAllowed) {
        res.status(400).json({
          error: 'Login biometrik memerlukan koneksi HTTPS atau localhost.',
        });
        return;
      }
      const existing = usersStore.listUserBiometrics({
        authType: dbUser.authType,
        email: dbUser.email,
        username: dbUser.username,
      });
      const challenge = biometricChallengeStore.issue({
        purpose: 'register',
        rpId: rp.rpId,
        origin: rp.origin,
        userId: dbUser.id,
      });
      res.json({
        ok: true,
        challengeId: challenge.id,
        challenge: challenge.challenge,
        rpId: rp.rpId,
        rpName: 'Aston Inn Mataram Dashboard',
        user: {
          id: dbUser.id,
          name: dbUser.username || dbUser.email,
          displayName: dbUser.displayName || dbUser.username || 'Pengguna',
        },
        excludeCredentialIds: existing
          .filter((c) => c.mode === 'webauthn')
          .map((c) => c.id),
      });
    }
  );

  app.post(
    '/api/auth/biometric/register/verify',
    requireRegisteredUser,
    async (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
        .authUser;
      const dbUser = usersStore.findUserByIdentity({
        authType: authUser.authType,
        email: authUser.email,
        username: authUser.username,
      });
      if (!dbUser || !dbUser.isActive) {
        res.status(403).json({ error: 'Akun tidak aktif.' });
        return;
      }
      try {
        const challengeId =
          typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
        const mode = req.body?.mode === 'android-native' ? 'android-native' : 'webauthn';
        const deviceLabel =
          typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel : undefined;

        const challenge = biometricChallengeStore.consume(
          challengeId,
          'register',
          dbUser.id
        );

        const credentialRecord =
          mode === 'android-native'
            ? await verifyAndroidNativeRegistration({
                challenge,
                credentialId:
                  typeof req.body?.credentialId === 'string'
                    ? req.body.credentialId
                    : '',
                publicKeySpki:
                  typeof req.body?.publicKeySpki === 'string'
                    ? req.body.publicKeySpki
                    : '',
                signature:
                  typeof req.body?.signature === 'string' ? req.body.signature : '',
                deviceLabel,
              })
            : await verifyWebAuthnRegistration({
                challenge,
                credentialId:
                  typeof req.body?.credentialId === 'string'
                    ? req.body.credentialId
                    : '',
                clientDataJSON:
                  typeof req.body?.clientDataJSON === 'string'
                    ? req.body.clientDataJSON
                    : '',
                attestationObject:
                  typeof req.body?.attestationObject === 'string'
                    ? req.body.attestationObject
                    : '',
                deviceLabel,
              });

        const credentials = usersStore.addUserBiometric(
          {
            authType: dbUser.authType,
            email: dbUser.email,
            username: dbUser.username,
          },
          credentialRecord
        );
        res.json({
          ok: true,
          credentialId: credentialRecord.id,
          mode: credentialRecord.mode,
          username: dbUser.username || '',
          displayName: dbUser.displayName || dbUser.username || 'Pengguna',
          credentials,
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal mengaktifkan login biometrik.',
        });
      }
    }
  );

  app.delete(
    '/api/auth/biometric/:credentialId',
    requireRegisteredUser,
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
        .authUser;
      try {
        const credentials = usersStore.removeUserBiometric(
          {
            authType: authUser.authType,
            email: authUser.email,
            username: authUser.username,
          },
          String(req.params.credentialId || '')
        );
        res.json({ ok: true, credentials });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghapus perangkat biometrik.',
        });
      }
    }
  );

  app.post('/api/auth/biometric/login/options', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rp = getBiometricRpInfo(req);
    if (!rp.isAllowed) {
      res.status(400).json({
        error: 'Login biometrik memerlukan koneksi HTTPS atau localhost.',
      });
      return;
    }
    const hintCredentialId =
      typeof req.body?.credentialId === 'string'
        ? req.body.credentialId.trim()
        : '';
    const challenge = biometricChallengeStore.issue({
      purpose: 'login',
      rpId: rp.rpId,
      origin: rp.origin,
    });
    res.json({
      ok: true,
      challengeId: challenge.id,
      challenge: challenge.challenge,
      rpId: rp.rpId,
      allowCredentialIds: hintCredentialId ? [hintCredentialId] : [],
    });
  });

  app.post('/api/auth/biometric/login/verify', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const challengeId =
        typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
      const credentialId =
        typeof req.body?.credentialId === 'string'
          ? req.body.credentialId.trim()
          : '';
      const mode =
        req.body?.mode === 'android-native' ? 'android-native' : 'webauthn';

      const challenge = biometricChallengeStore.consume(challengeId, 'login');
      const found = usersStore.findUserByBiometricCredentialId(credentialId);
      if (!found) {
        res.status(401).json({
          error:
            'Perangkat biometrik belum terdaftar atau sudah dihapus. Login dengan username & password lalu aktifkan ulang.',
        });
        return;
      }
      if (!found.user.isActive) {
        res.status(403).json({
          error: 'Akun Anda sedang dinonaktifkan oleh admin.',
        });
        return;
      }

      let nextSignCount: number | undefined;
      if (mode === 'android-native') {
        await verifyAndroidNativeAssertion({
          challenge,
          credential: found.credential,
          signature:
            typeof req.body?.signature === 'string' ? req.body.signature : '',
        });
      } else {
        const result = await verifyWebAuthnAssertion({
          challenge,
          credential: found.credential,
          clientDataJSON:
            typeof req.body?.clientDataJSON === 'string'
              ? req.body.clientDataJSON
              : '',
          authenticatorData:
            typeof req.body?.authenticatorData === 'string'
              ? req.body.authenticatorData
              : '',
          signature:
            typeof req.body?.signature === 'string' ? req.body.signature : '',
        });
        nextSignCount = result.nextSignCount;
      }

      usersStore.recordBiometricLoginSuccess(
        found.user.id,
        found.credential.id,
        nextSignCount
      );

      const tokenPayload: SessionTokenPayload = {
        email: found.user.email,
        name: found.user.displayName,
        authType: 'staff',
        username: found.user.username,
        exp: Date.now() + SESSION_TTL_MS,
      };
      const sessionToken = signSessionToken(tokenPayload);
      setSessionCookie(res, sessionToken, req);
      const user = resolveSessionUser(tokenPayload);

      res.json({
        authenticated: true,
        ownerNeedsPasswordSetup: usersStore.needsOwnerPasswordSetup(),
        token: sessionToken,
        user,
      });
    } catch (err) {
      res.status(401).json({
        error:
          err instanceof Error
            ? err.message
            : 'Verifikasi sidik jari gagal. Gunakan username & password.',
      });
    }
  });

  app.put('/api/auth/profile', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    try {
      const updatedRecord = usersStore.updateSelfProfile(
        {
          authType: authUser.authType,
          email: authUser.email,
          username: authUser.username,
        },
        {
          displayName:
            typeof req.body?.displayName === 'string'
              ? req.body.displayName
              : undefined,
          department:
            req.body?.department !== undefined
              ? typeof req.body.department === 'string'
                ? req.body.department
                : ''
              : undefined,
          whatsappNumber:
            req.body?.whatsappNumber !== undefined
              ? typeof req.body.whatsappNumber === 'string'
                ? req.body.whatsappNumber
                : ''
              : undefined,
          contactEmail:
            req.body?.contactEmail !== undefined
              ? typeof req.body.contactEmail === 'string'
                ? req.body.contactEmail
                : ''
              : undefined,
          avatarUrl:
            req.body?.avatarUrl !== undefined
              ? (req.body.avatarUrl as string)
              : undefined,
        }
      );
      const resolvedUser = resolveSessionUser({
        email: updatedRecord.email,
        name: updatedRecord.displayName,
        picture: updatedRecord.avatarUrl,
        authType: 'staff',
        username: updatedRecord.username,
        exp: Date.now() + SESSION_TTL_MS,
      });
      autoSyncDashboardSheets();
      res.json({ ok: true, user: resolvedUser });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memperbarui profil pengguna.',
      });
    }
  });

  app.post('/api/auth/password', requireRegisteredUser, async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    const currentPassword =
      typeof req.body?.currentPassword === 'string'
        ? req.body.currentPassword
        : '';
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!currentPassword || !newPassword) {
      res.status(400).json({
        error: 'Kata sandi saat ini dan kata sandi baru wajib diisi.',
      });
      return;
    }
    try {
      await usersStore.changeSelfPassword(
        {
          authType: authUser.authType,
          email: authUser.email,
          username: authUser.username,
        },
        currentPassword,
        newPassword
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.',
      });
    }
  });

  const buildNotificationsResponseForUser = (authUser: ResolvedSessionUser) => {
    const actorKey = getActorKeyForUser(authUser);
    const canMeal =
      authUser.permissions.includes('meal') ||
      authUser.permissions.includes('meal-canteen') ||
      authUser.permissions.includes('meal-hr');
    const canMod =
      authUser.isOwner ||
      authUser.permissions.includes('mod') ||
      authUser.permissions.includes('mod-settings');
    const canHk =
      authUser.isOwner ||
      authUser.permissions.includes('hk-pa') ||
      authUser.permissions.includes('hk-leader') ||
      authUser.permissions.includes('hk-room') ||
      authUser.permissions.includes('hk-room-leader') ||
      authUser.permissions.includes('hk-settings');
    const canSalesAdmin =
      authUser.isOwner || authUser.permissions.includes('sales-admin');
    const canTv =
      authUser.isOwner || authUser.permissions.includes('dashboard-tv');

    return buildUserNotifications({
      actor: {
        actorKey,
        department: authUser.department,
        isDepartmentAdmin: authUser.isDepartmentAdmin,
        isOwner: authUser.isOwner,
        permissions: authUser.permissions,
      },
      accessRequests: usersStore.listAccessRequests(),
      foState: foStore.getRawState(),
      mealSnapshot: canMeal
        ? mealStore.getSnapshotForActor(
            {
              userKey: actorKey,
              displayName: authUser.name,
              department: authUser.department || '-',
            },
            {
              isStaff: authUser.permissions.includes('meal'),
              isCanteen: authUser.permissions.includes('meal-canteen'),
              isHr: authUser.permissions.includes('meal-hr'),
            }
          )
        : null,
      modSnapshot: canMod
        ? modStore.getSnapshot(
            undefined,
            authUser.isOwner || authUser.permissions.includes('mod-settings')
          )
        : null,
      hkSnapshot: canHk ? hkStore.getSnapshot() : null,
      salesCalls: canSalesAdmin ? salesStore.getRawState().calls : null,
      fleetSnapshot: canTv ? fleetStore.getSnapshot() : null,
      kitchenSnapshot: kitchenStore.getSnapshot(),
      readState: usersStore.getNotificationReadState(actorKey),
    });
  };

  app.get('/api/notifications', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    res.json({ ok: true, ...buildNotificationsResponseForUser(authUser) });
  });

  app.post('/api/notifications/read', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    const actorKey = getActorKeyForUser(authUser);
    usersStore.markNotificationsRead(actorKey, {
      id: typeof req.body?.id === 'string' ? req.body.id : undefined,
      markAll: Boolean(req.body?.markAll),
    });
    res.json({ ok: true, ...buildNotificationsResponseForUser(authUser) });
  });

  app.get('/api/app-updates', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    const actorKey = getActorKeyForUser(authUser);
    const seenIds = usersStore.getSeenAppUpdateIds(actorKey);
    const seenSet = new Set(seenIds);
    const unreadUpdates = APP_UPDATES.filter((u) => !seenSet.has(u.id));
    res.json({
      ok: true,
      unreadUpdates,
      allUpdates: APP_UPDATES,
      seenIds,
    });
  });

  app.get('/api/gold-prices', async (_req, res) => {
    try {
      const prices = await getDailyGoldPrices();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...prices });
    } catch {
      res.json({
        ok: false,
        date: '',
        antam: null,
        ubs: null,
        galeri24: null,
        source: 'galeri24.co.id',
      });
    }
  });

  app.get('/api/exchange-rates', async (_req, res) => {
    try {
      const rates = await getDailyExchangeRates();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...rates });
    } catch {
      res.json({
        ok: false,
        date: '',
        usd: null,
        myr: null,
        cny: null,
        sar: null,
        eur: null,
        aud: null,
        sgd: null,
        gbp: null,
        jpy: null,
        krw: null,
        source: 'open.er-api.com',
      });
    }
  });

  app.get('/api/weather', async (_req, res) => {
    try {
      const weather = await getMataramWeather();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...weather });
    } catch {
      res.status(500).json({ ok: false, error: 'Gagal memuat data cuaca.' });
    }
  });

  app.post('/api/presence/heartbeat', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const rawState = String(req.body?.state || 'active').toLowerCase();
    const state: OnlinePresenceStatus = rawState === 'idle' ? 'idle' : 'active';
    presenceTracker.touch({
      userKey: getActorKeyForUser(authUser),
      displayName: authUser.name || authUser.username || 'Staff',
      department: authUser.department,
      isOwner: authUser.isOwner,
      isDepartmentAdmin: authUser.isDepartmentAdmin,
      state,
    });
    res.json({ ok: true, status: state });
  });

  app.get('/api/presence/online', requireMenuPermission('users'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    presenceTracker.touch({
      userKey: getActorKeyForUser(authUser),
      displayName: authUser.name || authUser.username || 'Staff',
      department: authUser.department,
      isOwner: authUser.isOwner,
      isDepartmentAdmin: authUser.isDepartmentAdmin,
      state: 'active',
    });
    res.json(presenceTracker.getSnapshot({ includeDetails: true }));
  });

  app.post('/api/app-updates/seen', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    const actorKey = getActorKeyForUser(authUser);
    const markAll = Boolean(req.body?.markAll);
    const requestedIds: string[] = markAll
      ? APP_UPDATES.map((u) => u.id)
      : Array.isArray(req.body?.ids)
        ? req.body.ids.filter((id: unknown): id is string => typeof id === 'string')
        : [];
    const seenIds = usersStore.markAppUpdatesSeen(actorKey, requestedIds);
    const seenSet = new Set(seenIds);
    const unreadUpdates = APP_UPDATES.filter((u) => !seenSet.has(u.id));
    res.json({
      ok: true,
      unreadUpdates,
      allUpdates: APP_UPDATES,
      seenIds,
    });
  });

  app.get('/api/gold-prices', async (_req, res) => {
    try {
      const prices = await getDailyGoldPrices();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...prices });
    } catch {
      res.json({
        ok: false,
        date: '',
        antam: null,
        ubs: null,
        galeri24: null,
        source: 'galeri24.co.id',
      });
    }
  });

  const dispatchPushToSubscriptions = async (
    subscriptions: PushSubscriptionRecord[],
    payload: WebPushMessagePayload
  ): Promise<{
    sentCount: number;
    failedCount: number;
    results: WebPushSendResult[];
  }> => {
    if (!subscriptions.length) {
      return { sentCount: 0, failedCount: 0, results: [] };
    }
    const vapidKeys = await usersStore.getOrCreateVapidKeys();
    const result = await sendWebPushBroadcast({
      vapidKeys,
      subscriptions,
      payload,
    });
    if (result.expiredEndpoints.length > 0) {
      usersStore.prunePushSubscriptionsByEndpoints(result.expiredEndpoints);
    }
    return {
      sentCount: result.sentCount,
      failedCount: result.failedCount,
      results: result.results,
    };
  };

  const dispatchPushToUsers = async (
    predicate: (user: UserAccessRecord, actorKey: string) => boolean,
    payload: WebPushMessagePayload,
    excludeActorKey?: string
  ): Promise<void> => {
    try {
      const targets = usersStore.listPushSubscriptionsForUsers(
        predicate,
        excludeActorKey
      );
      if (!targets.length) return;
      await dispatchPushToSubscriptions(targets, payload);
    } catch {
      // Non-fatal background notification
    }
  };

  app.get('/api/push/public-key', requireRegisteredUser, async (_req, res) => {
    try {
      const keys = await usersStore.getOrCreateVapidKeys();
      res.json({ ok: true, publicKey: keys.publicKey });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Gagal membuat kunci push server.',
      });
    }
  });

  app.post('/api/push/subscribe', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    const actorKey = getPushActorKey(authUser);
    try {
      const subPayload = req.body?.subscription ?? req.body;
      const record = usersStore.upsertPushSubscription(
        actorKey,
        subPayload,
        typeof req.headers['user-agent'] === 'string'
          ? req.headers['user-agent']
          : undefined
      );
      res.json({ ok: true, subscriptionId: record.id });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal mengaktifkan notifikasi HP.',
      });
    }
  });

  app.post('/api/push/unsubscribe', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    const actorKey = getPushActorKey(authUser);
    const endpoint =
      typeof req.body?.endpoint === 'string' ? req.body.endpoint : undefined;
    const removed = usersStore.removePushSubscription(actorKey, endpoint);
    res.json({ ok: true, removed });
  });

  app.post('/api/push/verify', requireRegisteredUser, async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    const actorKey = getPushActorKey(authUser);
    const endpoint =
      typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    try {
      const keys = await usersStore.getOrCreateVapidKeys();
      const subs = usersStore.listPushSubscriptionsForActor(actorKey);
      const registered = Boolean(
        endpoint && subs.some((s) => s.endpoint === endpoint)
      );
      res.json({ ok: true, registered, vapidPublicKey: keys.publicKey });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memverifikasi status push perangkat.',
      });
    }
  });

  app.post('/api/push/test', requireRegisteredUser, async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser })
      .authUser;
    const actorKey = getPushActorKey(authUser);
    const subs = usersStore.listPushSubscriptionsForActor(actorKey);
    if (subs.length === 0) {
      res.status(400).json({
        error:
          'Perangkat ini belum terdaftar untuk notifikasi HP. Ketuk "Aktifkan" terlebih dahulu.',
      });
      return;
    }
    const result = await dispatchPushToSubscriptions(subs, {
      id: `test:${Date.now()}`,
      category: 'system',
      severity: 'info',
      title: 'Tes Notifikasi HP — Aston Inn Mataram',
      body: `Halo ${authUser.name}, notifikasi layar kunci & suara HP Anda sudah aktif.`,
      tag: 'aston-push-test',
      targetTab: 'dashboard',
    });
    if (result.sentCount === 0) {
      const firstErr = result.results.find((r) => !r.ok)?.error;
      res.status(502).json({
        error: firstErr
          ? `Layanan push menolak pengiriman (${firstErr}). Ketuk Matikan lalu Aktifkan ulang.`
          : 'Gagal mengirim tes ke layanan push perangkat. Nonaktifkan lalu aktifkan ulang notifikasi HP.',
      });
      return;
    }
    res.json({
      ok: true,
      sentCount: result.sentCount,
      failedCount: result.failedCount,
    });
  });

  // Users Management CRUD & Access Requests (protected by 'users' menu permission)
  app.get('/api/users', requireMenuPermission('users'), (_req, res) => {
    res.json({
      departments: foStore.getDepartments(),
      users: usersStore.listUsers(),
      accessRequests: usersStore.listAccessRequests(),
      pendingAccessRequestsCount: usersStore.getPendingAccessRequestsCount(),
      sheetsSync: usersStore.getSheetsSyncPublicConfig(),
    });
  });

  app.post('/api/users', requireMenuPermission('users'), async (req, res) => {
    try {
      const displayName =
        typeof req.body?.displayName === 'string' ? req.body.displayName : '';
      const department = sanitizeDepartment(req.body?.department);
      const whatsappNumber = normalizeWhatsAppNumber(req.body?.whatsappNumber);
      if (!isValidWhatsAppNumber(whatsappNumber)) {
        res.status(400).json({
          error:
            'Nomor WhatsApp wajib diisi dan valid (8–16 digit, contoh: 081234567890).',
        });
        return;
      }
      const isDepartmentAdmin = Boolean(req.body?.isDepartmentAdmin);
      const permissions = sanitizePermissions(req.body?.permissions);
      const isActive = req.body?.isActive !== false;
      const username =
        typeof req.body?.username === 'string' ? req.body.username : '';
      const password =
        typeof req.body?.password === 'string' ? req.body.password : undefined;
      const contactEmail =
        typeof req.body?.contactEmail === 'string'
          ? req.body.contactEmail
          : undefined;
      const user = await usersStore.upsertStaffUser({
        username,
        password,
        contactEmail,
        displayName,
        department,
        whatsappNumber,
        isDepartmentAdmin,
        permissions,
        isActive,
      });
      autoSyncDashboardSheets();
      res.status(201).json({ ok: true, user });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan data pengguna.',
      });
    }
  });

  app.put('/api/users/:id', requireMenuPermission('users'), async (req, res) => {
    const id = String(req.params.id || '').trim();
    const patch: {
      displayName?: string;
      department?: string;
      whatsappNumber?: string;
      isDepartmentAdmin?: boolean;
      permissions?: MenuPermissionKey[];
      isActive?: boolean;
      username?: string;
      password?: string;
      email?: string;
      contactEmail?: string;
    } = {};

    if (typeof req.body?.displayName === 'string') {
      patch.displayName = req.body.displayName;
    }
    if (req.body?.department !== undefined) {
      patch.department =
        typeof req.body.department === 'string' ? req.body.department : '';
    }
    if (req.body?.whatsappNumber !== undefined) {
      patch.whatsappNumber =
        typeof req.body.whatsappNumber === 'string'
          ? req.body.whatsappNumber
          : '';
    }
    if (req.body?.isDepartmentAdmin !== undefined) {
      patch.isDepartmentAdmin = Boolean(req.body.isDepartmentAdmin);
    }
    if (req.body?.permissions !== undefined) {
      patch.permissions = sanitizePermissions(req.body.permissions);
    }
    if (req.body?.isActive !== undefined) {
      patch.isActive = Boolean(req.body.isActive);
    }
    if (typeof req.body?.username === 'string') {
      patch.username = req.body.username;
    }
    if (typeof req.body?.password === 'string' && req.body.password.trim()) {
      patch.password = req.body.password;
    }
    if (typeof req.body?.email === 'string') {
      patch.email = req.body.email;
    }
    if (req.body?.contactEmail !== undefined) {
      patch.contactEmail =
        typeof req.body.contactEmail === 'string' ? req.body.contactEmail : '';
    }

    try {
      const updated = await usersStore.updateUser(id, patch);
      if (!updated) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      autoSyncDashboardSheets();
      res.json({ ok: true, user: updated });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui pengguna.',
      });
    }
  });

  app.delete('/api/users/:id', requireMenuPermission('users'), (req, res) => {
    const id = String(req.params.id || '').trim();
    const authUser = (req as express.Request & { authUser?: ResolvedSessionUser }).authUser;
    const existing = usersStore.listUsers().find((u) => u.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (
      authUser &&
      ((existing.username &&
        authUser.username &&
        existing.username.toLowerCase() === authUser.username.toLowerCase()) ||
        (existing.email &&
          authUser.email &&
          normalizeEmail(existing.email) === normalizeEmail(authUser.email)))
    ) {
      res.status(400).json({ error: 'Anda tidak dapat menghapus akun yang sedang digunakan.' });
      return;
    }
    try {
      const removed = usersStore.deleteUser(id);
      if (!removed) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      autoSyncDashboardSheets();
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus pengguna.',
      });
    }
  });

  // Public Request Access submission & Admin Approval/Rejection
  app.get('/api/access-requests/departments', (_req, res) => {
    res.json({ departments: foStore.getDepartments() });
  });

  app.post('/api/access-requests', async (req, res) => {
    if (!passesCsrfCheck(req)) {
      res.status(403).json({ error: 'Validasi keamanan permintaan gagal.' });
      return;
    }
    try {
      const requestItem = await usersStore.createAccessRequest({
        authType: 'staff',
        email: typeof req.body?.email === 'string' ? req.body.email : undefined,
        contactEmail:
          typeof req.body?.contactEmail === 'string'
            ? req.body.contactEmail
            : undefined,
        username:
          typeof req.body?.username === 'string' ? req.body.username : undefined,
        password:
          typeof req.body?.password === 'string' ? req.body.password : undefined,
        displayName:
          typeof req.body?.displayName === 'string' ? req.body.displayName : '',
        department:
          typeof req.body?.department === 'string' ? req.body.department : '',
        whatsappNumber:
          typeof req.body?.whatsappNumber === 'string'
            ? req.body.whatsappNumber
            : '',
      });
      autoSyncDashboardSheets();
      const identityLabel = `@${requestItem.username || '-'}`;
      void dispatchPushToUsers(
        (u) => u.isOwner || u.permissions.includes('users'),
        {
          id: `req:${requestItem.id}`,
          category: 'access_request',
          severity: 'urgent',
          title: `Permintaan Akses: ${requestItem.displayName}`,
          body: `${requestItem.department} · ${identityLabel} menunggu persetujuan admin.`,
          tag: `access-req-${requestItem.id}`,
          targetTab: 'it',
          targetSubTab: 'users',
          requireInteraction: true,
        }
      );
      const reqTimeLabel = new Date(requestItem.createdAt).toLocaleString('id-ID');
      void sendApprovalEmailForTarget({
        type: 'access_request',
        targetId: requestItem.id,
        badge: 'Request Access',
        title: `Permintaan Akses: ${requestItem.displayName}`,
        summary: `Request Access ${requestItem.displayName} (${requestItem.department} · ${identityLabel})`,
        subject: `[Aston Inn] Approval Request Access: ${requestItem.displayName} (${requestItem.department})`,
        rows: [
          { label: 'Nama Lengkap', value: requestItem.displayName },
          { label: 'Username', value: identityLabel },
          { label: 'Departemen', value: requestItem.department },
          { label: 'WhatsApp', value: `+${requestItem.whatsappNumber}` },
          { label: 'Email Kontak', value: requestItem.contactEmail || '-' },
          { label: 'Waktu Pengajuan', value: reqTimeLabel },
        ],
        captureBlock: [
          '*📋 Capture Request Access:*',
          `Pemohon: ${requestItem.displayName} (${identityLabel})`,
          `Departemen: ${requestItem.department}`,
          `Kontak WA: +${requestItem.whatsappNumber}`,
          `Email: ${requestItem.contactEmail || '-'}`,
          `Diajukan: ${reqTimeLabel}`,
        ].join('\n'),
        note: 'Setelah disetujui, akun akan aktif otomatis. Anda tetap dapat mengatur centang hak akses menu di menu IT → Users.',
        matcher: (u) => u.isOwner || u.permissions.includes('users'),
      });
      res.status(201).json({ ok: true, request: requestItem });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal mengirim permintaan akses.',
      });
    }
  });

  app.get('/api/access-requests', requireMenuPermission('users'), (_req, res) => {
    res.json({
      accessRequests: usersStore.listAccessRequests(),
      pendingCount: usersStore.getPendingAccessRequestsCount(),
    });
  });

  app.patch(
    '/api/access-requests/:id',
    requireMenuPermission('users'),
    (req, res) => {
      const id = String(req.params.id || '').trim();
      try {
        const updated = usersStore.updateAccessRequest(id, {
          displayName:
            typeof req.body?.displayName === 'string'
              ? req.body.displayName
              : undefined,
          username:
            typeof req.body?.username === 'string'
              ? req.body.username
              : undefined,
          department:
            typeof req.body?.department === 'string'
              ? req.body.department
              : undefined,
          whatsappNumber:
            typeof req.body?.whatsappNumber === 'string'
              ? req.body.whatsappNumber
              : undefined,
          contactEmail:
            typeof req.body?.contactEmail === 'string'
              ? req.body.contactEmail
              : undefined,
        });
        autoSyncDashboardSheets();
        res.json({
          ok: true,
          request: updated,
          pendingCount: usersStore.getPendingAccessRequestsCount(),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui permintaan akses.',
        });
      }
    }
  );

  // Approval Otomatis: UTAMA via WhatsApp (Approve + Unapprove/Tolak), CADANGAN via Email Apps Script
  const sendApprovalEmailForTarget = async (params: {
    type: ApprovalEmailTargetType;
    targetId: string;
    meta?: string;
    badge: string;
    title: string;
    summary: string;
    subject: string;
    rows: Array<{ label: string; value: string }>;
    note?: string;
    captureBlock?: string;
    matcher: (user: ReturnType<typeof usersStore.listUsers>[number]) => boolean;
  }): Promise<void> => {
    try {
      const cfg = usersStore.getApprovalEmailConfig();
      const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(/\/+$/, '');
      const waGateway = foStore.getWaGatewayConfig();
      const envFallback = {
        fonnteToken: process.env.FONNTE_TOKEN,
        webhookUrl: process.env.WA_GATEWAY_URL,
        webhookToken: process.env.WA_GATEWAY_TOKEN,
      };
      // Shared groupId across ALL matching leaders so first approver wins
      const sharedGroupId = crypto.randomBytes(8).toString('hex');

      // 1) PRIMARY: WhatsApp Approval (dengan link Approve & Unapprove/Tolak)
      const waLeaders = usersStore.findApprovalLeaderPhones(params.matcher);
      if (waLeaders.length > 0) {
        await Promise.allSettled(
          waLeaders.map((leader) => {
            const approveToken = signApprovalToken(
              {
                groupId: sharedGroupId,
                decision: 'approve',
                channel: 'wa',
                type: params.type,
                targetId: params.targetId,
                ...(params.meta ? { meta: params.meta } : {}),
                approverName: leader.name,
                approverEmail: leader.email || `wa:${leader.phone}`,
                summary: params.summary,
              },
              cfg.secretToken
            );
            const rejectToken = signApprovalToken(
              {
                groupId: sharedGroupId,
                decision: 'reject',
                channel: 'wa',
                type: params.type,
                targetId: params.targetId,
                ...(params.meta ? { meta: params.meta } : {}),
                approverName: leader.name,
                approverEmail: leader.email || `wa:${leader.phone}`,
                summary: params.summary,
              },
              cfg.secretToken
            );
            const approveUrl = `${baseUrl}/api/approval-link/confirm?token=${encodeURIComponent(approveToken)}`;
            const rejectUrl = `${baseUrl}/api/approval-link/confirm?token=${encodeURIComponent(rejectToken)}`;
            const message = buildApprovalWaMessage({
              badge: params.badge,
              title: params.title,
              rows: params.rows,
              approveUrl,
              rejectUrl,
              openAppUrl: baseUrl,
              note: params.note,
              captureBlock: params.captureBlock,
            });
            return sendDirectWhatsAppText({
              targetPhone: leader.phone,
              message,
              gateway: waGateway,
              envFallback,
              metadata: { approvalType: params.type, targetId: params.targetId },
            });
          })
        );
      }

      // 2) OPTIONAL BACKUP: Email Approval (jika diaktifkan di IT -> Database)
      if (!cfg.enabled || !cfg.scriptUrl || !isValidAppsScriptUrl(cfg.scriptUrl)) {
        return;
      }
      const matched = usersStore.findApprovalLeaderEmails(params.matcher);
      const recipients: Array<{ email: string; name: string }> = [...matched];
      const seen = new Set(recipients.map((r) => r.email));
      for (const extraEmail of parseEmailList(cfg.extraLeaderEmails)) {
        if (!seen.has(extraEmail)) {
          seen.add(extraEmail);
          recipients.push({ email: extraEmail, name: 'Leader (Email)' });
        }
      }
      if (recipients.length === 0) return;

      await Promise.allSettled(
        recipients.map((recipient) => {
          const token = signApprovalToken(
            {
              groupId: sharedGroupId,
              decision: 'approve',
              channel: 'email',
              type: params.type,
              targetId: params.targetId,
              ...(params.meta ? { meta: params.meta } : {}),
              approverName: recipient.name,
              approverEmail: recipient.email,
              summary: params.summary,
            },
            cfg.secretToken
          );
          const approveUrl = `${baseUrl}/api/approval-link/confirm?token=${encodeURIComponent(token)}`;
          const { htmlBody, textBody } = buildApprovalEmailHtml({
            badge: params.badge,
            title: params.title,
            rows: params.rows,
            approveUrl,
            openAppUrl: baseUrl,
            note: params.note,
            captureBlock: params.captureBlock,
          });
          return sendViaApprovalAppsScript({
            config: cfg,
            to: [recipient.email],
            subject: params.subject,
            htmlBody,
            textBody,
          });
        })
      );
    } catch {
      // Non-blocking: approval dispatch failures never break primary submissions
    }
  };

  app.get(
    '/api/it/approval-email/config',
    requireMenuPermission('users'),
    (_req, res) => {
      res.json({ config: usersStore.getApprovalEmailPublicConfig() });
    }
  );

  app.post(
    '/api/it/approval-email/config',
    requireMenuPermission('users'),
    (req, res) => {
      const enabled =
        typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined;
      const scriptUrl =
        typeof req.body?.scriptUrl === 'string'
          ? req.body.scriptUrl.trim()
          : undefined;
      const secretToken =
        typeof req.body?.secretToken === 'string'
          ? req.body.secretToken.trim()
          : undefined;
      const clearSecret = Boolean(req.body?.clearSecret);
      const appBaseUrl =
        typeof req.body?.appBaseUrl === 'string'
          ? req.body.appBaseUrl.trim()
          : undefined;
      const extraLeaderEmails =
        typeof req.body?.extraLeaderEmails === 'string'
          ? req.body.extraLeaderEmails.trim()
          : undefined;

      if (scriptUrl && !isValidAppsScriptUrl(scriptUrl)) {
        res.status(400).json({
          error:
            'URL Google Apps Script tidak valid. Harus diawali https://script.google.com/...',
        });
        return;
      }
      if (enabled) {
        const effectiveUrl =
          scriptUrl !== undefined
            ? scriptUrl
            : usersStore.getApprovalEmailConfig().scriptUrl;
        if (!effectiveUrl || !isValidAppsScriptUrl(effectiveUrl)) {
          res.status(400).json({
            error:
              'Masukkan URL Web App Google Apps Script yang valid sebelum mengaktifkan Email Approval.',
          });
          return;
        }
      }

      const saved = usersStore.saveApprovalEmailConfig({
        enabled,
        scriptUrl,
        secretToken,
        clearSecret,
        appBaseUrl,
        extraLeaderEmails,
      });
      res.json({ ok: true, config: saved });
    }
  );

  app.post(
    '/api/it/approval-email/test',
    requireMenuPermission('users'),
    async (req, res) => {
      const toRaw = typeof req.body?.to === 'string' ? req.body.to.trim() : '';
      const recipients = parseEmailList(toRaw);
      if (recipients.length === 0) {
        res.status(400).json({
          error: 'Masukkan alamat email tujuan tes yang valid.',
        });
        return;
      }
      const cfg = usersStore.getApprovalEmailConfig();
      const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(/\/+$/, '');
      const { htmlBody, textBody } = buildApprovalEmailHtml({
        badge: 'Tes Email Approval',
        title: 'Koneksi Google Apps Script Berhasil',
        rows: [
          { label: 'Status', value: 'Terhubung' },
          { label: 'Aplikasi', value: baseUrl },
          { label: 'Tujuan Tes', value: recipients.join(', ') },
          { label: 'Waktu Tes', value: new Date().toLocaleString('id-ID') },
        ],
        approveUrl: baseUrl,
        openAppUrl: baseUrl,
        note: 'Ini adalah email uji coba. Tidak ada persetujuan nyata yang diubah.',
      });
      const result = await sendViaApprovalAppsScript({
        config: { ...cfg, enabled: true },
        to: recipients,
        subject: '[Aston Inn] Tes Koneksi Email Approval',
        htmlBody,
        textBody,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error || 'Gagal mengirim email tes.' });
        return;
      }
      res.json({
        ok: true,
        sentCount: result.sentCount ?? recipients.length,
        message: `Email tes berhasil dikirim ke ${recipients.join(', ')}.`,
      });
    }
  );

  function resolveLocalWaBotPort(rawApiUrl?: string): number | null {
    const candidate = (rawApiUrl || '').trim() || 'http://127.0.0.1:3010/send';
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:') return null;
      const host = parsed.hostname.toLowerCase();
      if (host !== '127.0.0.1' && host !== 'localhost') return null;
      const port = parsed.port ? Number(parsed.port) : 80;
      if (!Number.isInteger(port) || port < 1024 || port > 65535) return null;
      return port;
    } catch {
      return null;
    }
  }

  app.get(
    '/api/it/wa-gateway/config',
    requireMenuPermission('users'),
    (_req, res) => {
      res.json({
        ok: true,
        config: foStore.getPublicWaGatewayConfig(),
      });
    }
  );

  app.post(
    '/api/it/wa-gateway/config',
    requireMenuPermission('users'),
    (req, res) => {
      try {
        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const authUser = (
          req as express.Request & { authUser?: ResolvedSessionUser }
        ).authUser;
        const actor = authUser ? toFoActor(authUser) : undefined;
        const saved = foStore.updateWaGatewayConfig(
          {
            enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
            provider:
              body.provider === 'none' ||
              body.provider === 'fonnte' ||
              body.provider === 'webhook' ||
              body.provider === 'meta_cloud'
                ? body.provider
                : undefined,
            apiUrl: typeof body.apiUrl === 'string' ? body.apiUrl : undefined,
            apiToken: typeof body.apiToken === 'string' ? body.apiToken : undefined,
            phoneNumberId:
              typeof body.phoneNumberId === 'string'
                ? body.phoneNumberId
                : undefined,
            clearToken: Boolean(body.clearToken),
          },
          actor
        );
        res.json({ ok: true, config: saved });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan konfigurasi Gateway WhatsApp.',
        });
      }
    }
  );

  const getUserRuleKey = (u: { email?: string; username?: string }): string =>
    String(u.email || u.username || '').trim().toLowerCase();

  const matchesWaRuleRecipient = (
    category: WaNotificationCategory,
    fallbackMatcher: (u: ReturnType<typeof usersStore.listUsers>[number]) => boolean
  ): ((u: ReturnType<typeof usersStore.listUsers>[number]) => boolean) => {
    const selected = foStore.getWaNotificationRules().recipients[category] || [];
    if (selected.length === 0) return fallbackMatcher;
    const selectedSet = new Set(selected.map((k) => k.trim().toLowerCase()));
    return (u) => {
      if (!u.isActive) return false;
      const emailKey = String(u.email || '').trim().toLowerCase();
      const userKey = String(u.username || '').trim().toLowerCase();
      const contactKey = String(u.contactEmail || '').trim().toLowerCase();
      return Boolean(
        (emailKey && selectedSet.has(emailKey)) ||
        (userKey && selectedSet.has(userKey)) ||
        (contactKey && selectedSet.has(contactKey))
      );
    };
  };

  app.get(
    '/api/it/wa-gateway/notification-rules',
    requireMenuPermission('users'),
    (_req, res) => {
      const rules = foStore.getWaNotificationRules();
      const users = usersStore
        .listUsers()
        .filter((u) => u.isActive)
        .map((u) => ({
          key: getUserRuleKey(u),
          name: u.displayName || u.username || u.email || 'User',
          department: u.department || '-',
          whatsappNumber: u.whatsappNumber || '',
          hasWhatsapp: Boolean(
            String(u.whatsappNumber || '').replace(/\D/g, '').length >= 8
          ),
        }))
        .filter((u) => u.key)
        .sort((a, b) => a.name.localeCompare(b.name));
      res.json({ ok: true, rules, users });
    }
  );

  app.post(
    '/api/it/wa-gateway/notification-rules',
    requireMenuPermission('users'),
    (req, res) => {
      try {
        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const authUser = (
          req as express.Request & { authUser?: ResolvedSessionUser }
        ).authUser;
        const actor = authUser ? toFoActor(authUser) : undefined;
        const saved = foStore.updateWaNotificationRules(
          {
            recipients:
              body.recipients && typeof body.recipients === 'object'
                ? (body.recipients as Partial<
                    Record<WaNotificationCategory, string[]>
                  >)
                : undefined,
            kitchenExpiryDays: Array.isArray(body.kitchenExpiryDays)
              ? body.kitchenExpiryDays.map((n: unknown) => Number(n))
              : undefined,
          },
          actor
        );
        res.json({ ok: true, rules: saved });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan aturan notifikasi WhatsApp.',
        });
      }
    }
  );

  app.get(
    '/api/it/wa-gateway/health',
    requireMenuPermission('users'),
    async (_req, res) => {
      const stored = foStore.getWaGatewayConfig();
      if (stored.provider !== 'webhook') {
        res.json({
          ok: true,
          reachable: false,
          localBot: false,
          message: 'Provider saat ini bukan Bot WA Lokal (wa-bot).',
        });
        return;
      }
      const port = resolveLocalWaBotPort(stored.apiUrl);
      if (!port) {
        res.json({
          ok: true,
          reachable: false,
          localBot: false,
          message: 'Endpoint webhook bukan alamat lokal 127.0.0.1.',
        });
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        // Strictly pinned to loopback 127.0.0.1 and validated port
        const resp = await fetch(`http://127.0.0.1:${port}/health`, {
          method: 'GET',
          signal: controller.signal,
        });
        const data = (await resp.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (!resp.ok) {
          res.json({
            ok: true,
            reachable: false,
            localBot: true,
            port,
            message: `Bot WA merespons HTTP ${resp.status}.`,
          });
          return;
        }
        res.json({
          ok: true,
          reachable: true,
          localBot: true,
          port,
          connected: Boolean(data.connected),
          phone: typeof data.phone === 'string' ? data.phone : null,
          qrPending: Boolean(data.qrPending),
          message:
            typeof data.message === 'string' ? data.message : 'Status diterima.',
          baileysVersion:
            typeof data.baileysVersion === 'string'
              ? data.baileysVersion
              : null,
          waVersion:
            typeof data.waVersion === 'string' ? data.waVersion : null,
          nodeVersion:
            typeof data.nodeVersion === 'string' ? data.nodeVersion : null,
          lastError:
            typeof data.lastError === 'string' ? data.lastError : null,
        });
      } catch {
        res.json({
          ok: true,
          reachable: false,
          localBot: true,
          port,
          message: `Bot WA lokal di 127.0.0.1:${port} belum berjalan atau tidak terjangkau.`,
        });
      } finally {
        clearTimeout(timer);
      }
    }
  );

  app.post(
    '/api/it/wa-gateway/reset-auth',
    requireMenuPermission('users'),
    async (_req, res) => {
      const stored = foStore.getWaGatewayConfig();
      if (stored.provider !== 'webhook') {
        res.status(400).json({
          error: 'Reset sesi hanya berlaku untuk Bot WA Lokal (wa-bot).',
        });
        return;
      }
      const port = resolveLocalWaBotPort(stored.apiUrl);
      if (!port) {
        res.status(400).json({
          error: 'Endpoint webhook bukan alamat lokal 127.0.0.1.',
        });
        return;
      }
      const token = (
        stored.apiToken ||
        process.env.WA_GATEWAY_TOKEN ||
        process.env.WA_WEBHOOK_TOKEN ||
        ''
      ).trim();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const resp = await fetch(`http://127.0.0.1:${port}/reset-auth`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        });
        const data = (await resp.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (!resp.ok || !data.ok) {
          res.status(400).json({
            error:
              typeof data.error === 'string'
                ? data.error
                : `Bot WA menolak reset sesi (HTTP ${resp.status}). Jalankan update-server.bat agar endpoint reset tersedia.`,
          });
          return;
        }
        res.json({
          ok: true,
          message:
            typeof data.message === 'string'
              ? data.message
              : `Sesi WhatsApp berhasil direset. Buka http://127.0.0.1:${port}/qr untuk scan QR ulang.`,
        });
      } catch {
        res.status(400).json({
          error: `Tidak dapat menghubungi Bot WA lokal di 127.0.0.1:${port}. Pastikan astonim-wa-bot berjalan.`,
        });
      } finally {
        clearTimeout(timer);
      }
    }
  );

  app.post(
    '/api/it/wa-gateway/test',
    requireMenuPermission('users'),
    async (req, res) => {
      const toPhone =
        typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
      const stored = foStore.getWaGatewayConfig();
      const overrideProvider =
        typeof req.body?.provider === 'string' ? req.body.provider : undefined;
      const overrideUrl =
        typeof req.body?.apiUrl === 'string' ? req.body.apiUrl.trim() : undefined;
      const overrideToken =
        typeof req.body?.apiToken === 'string'
          ? req.body.apiToken.trim()
          : undefined;
      const overridePhoneId =
        typeof req.body?.phoneNumberId === 'string'
          ? req.body.phoneNumberId.trim()
          : undefined;

      const effectiveGateway = {
        enabled: true,
        provider:
          overrideProvider === 'fonnte' ||
          overrideProvider === 'webhook' ||
          overrideProvider === 'meta_cloud'
            ? overrideProvider
            : stored.provider,
        apiUrl:
          overrideUrl !== undefined && overrideUrl ? overrideUrl : stored.apiUrl,
        apiToken:
          overrideToken !== undefined && overrideToken
            ? overrideToken
            : stored.apiToken,
        phoneNumberId:
          overridePhoneId !== undefined && overridePhoneId
            ? overridePhoneId
            : stored.phoneNumberId,
      };

      const result = await testWhatsAppGateway({
        targetPhone: toPhone,
        gateway: effectiveGateway,
        envFallback: {
          fonnteToken: process.env.FONNTE_TOKEN,
          webhookUrl: process.env.WA_GATEWAY_URL || process.env.WA_WEBHOOK_URL,
          webhookToken:
            process.env.WA_GATEWAY_TOKEN || process.env.WA_WEBHOOK_TOKEN,
        },
      });
      if (!result.ok) {
        res.status(400).json({
          error: result.error || 'Gagal mengirim pesan WhatsApp tes.',
        });
        return;
      }
      res.json({
        ok: true,
        provider: result.provider,
        targetPhone: result.targetPhone,
        message: `Pesan WhatsApp tes berhasil dikirim ke +${result.targetPhone} via ${result.provider}.`,
      });
    }
  );

  const handleApprovalLinkConfirm = (req: express.Request, res: express.Response) => {
    const token = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
    const cfg = usersStore.getApprovalEmailConfig();
    const baseUrl = cfg.appBaseUrl || 'https://astonim.my.id';
    const verified = verifyApprovalToken(token, cfg.secretToken);
    if (!verified.ok) {
      res
        .status(400)
        .type('html')
        .send(
          renderApprovalResultPage({
            ok: false,
            title: 'Tautan Tidak Valid',
            message: verified.error,
            appUrl: baseUrl,
          })
        );
      return;
    }
    const alreadyUsed =
      usersStore.isApprovalNonceUsed(verified.payload.jti) ||
      (verified.payload.groupId
        ? usersStore.isApprovalNonceUsed(`grp:${verified.payload.groupId}`)
        : false);
    if (alreadyUsed) {
      const grpResult = verified.payload.groupId
        ? usersStore.getApprovalGroupResult(verified.payload.groupId)
        : null;
      const whoMsg = grpResult
        ? `Request ini sudah lebih dulu di-${grpResult.decision === 'reject' ? 'unapprove/tolak' : 'approve'} oleh ${grpResult.by}.`
        : 'Tautan approval ini (atau pasangannya) sudah pernah digunakan sebelumnya. Anda tidak perlu memprosesnya lagi.';
      res
        .status(409)
        .type('html')
        .send(
          renderApprovalResultPage({
            ok: true,
            title: 'Sudah Diproses',
            message: whoMsg,
            appUrl: baseUrl,
          })
        );
      return;
    }
    const decision = verified.payload.decision === 'reject' ? 'reject' : 'approve';
    res
      .status(200)
      .type('html')
      .send(
        renderApprovalResultPage({
          ok: true,
          title:
            decision === 'reject'
              ? 'Konfirmasi Unapprove / Tolak'
              : 'Konfirmasi Persetujuan',
          message:
            decision === 'reject'
              ? 'Klik tombol merah di bawah untuk menolak / membatalkan persetujuan (unapprove) item ini.'
              : 'Klik tombol di bawah untuk menyelesaikan persetujuan. Langkah ini mencegah pratinjau tautan otomatis menyetujui tanpa sengaja.',
          appUrl: baseUrl,
          actionToken: token,
          decision,
          summary: verified.payload.summary,
          approverName: verified.payload.approverName,
        })
      );
  };

  app.get('/api/approval-email/confirm', handleApprovalLinkConfirm);
  app.get('/api/approval-link/confirm', handleApprovalLinkConfirm);

  const handleApprovalLinkExecute = (req: express.Request, res: express.Response) => {
    const token =
      typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const cfg = usersStore.getApprovalEmailConfig();
    const baseUrl = cfg.appBaseUrl || 'https://astonim.my.id';
    const verified = verifyApprovalToken(token, cfg.secretToken);
    if (!verified.ok) {
      res
        .status(400)
        .type('html')
        .send(
          renderApprovalResultPage({
            ok: false,
            title: 'Tautan Tidak Valid',
            message: verified.error,
            appUrl: baseUrl,
          })
        );
      return;
    }
    const { payload } = verified;
    const alreadyUsed =
      usersStore.isApprovalNonceUsed(payload.jti) ||
      (payload.groupId
        ? usersStore.isApprovalNonceUsed(`grp:${payload.groupId}`)
        : false);
    if (alreadyUsed) {
      const grpResult = payload.groupId
        ? usersStore.getApprovalGroupResult(payload.groupId)
        : null;
      res
        .status(409)
        .type('html')
        .send(
          renderApprovalResultPage({
            ok: true,
            title: 'Sudah Diproses',
            message: grpResult
              ? `Request ini sudah lebih dulu di-${grpResult.decision === 'reject' ? 'unapprove/tolak' : 'approve'} oleh ${grpResult.by}.`
              : 'Tautan approval ini sudah pernah digunakan sebelumnya.',
            appUrl: baseUrl,
          })
        );
      return;
    }

    const channelLabel = payload.channel === 'wa' ? 'WhatsApp' : 'Email';
    const isReject = payload.decision === 'reject';
    const approverLabel = `${payload.approverName || 'Leader'} (${channelLabel})`;

    const markPairUsed = () => {
      usersStore.markApprovalNonceUsed(payload.jti);
      if (payload.groupId) {
        usersStore.markApprovalNonceUsed(`grp:${payload.groupId}`);
        usersStore.markApprovalGroupResult(payload.groupId, {
          by: approverLabel,
          decision: isReject ? 'reject' : 'approve',
          at: new Date().toISOString(),
        });
      }
    };

    const notifyAccessRequestApprovedWa = (
      user: { displayName: string; username?: string; department?: string; whatsappNumber?: string },
      requestPhone: string | undefined,
      approvedBy: string
    ) => {
      const targetPhone = (user.whatsappNumber || requestPhone || '').trim();
      if (!targetPhone) return;
      const waGateway = foStore.getWaGatewayConfig();
      const loginUrl = (baseUrl || 'https://astonim.my.id').replace(/\/+$/, '');
      const lines = [
        '*✅ Request Access Dashboard Disetujui*',
        `Halo ${user.displayName || 'Rekan Aston Inn'},`,
        '',
        `Permintaan akses Anda ke *Aston Inn Mataram Dashboard* telah disetujui oleh *${approvedBy}*.`,
        ...(user.username ? [`Username: *${user.username}*`] : []),
        ...(user.department ? [`Departemen: ${user.department}`] : []),
        '',
        'Silakan login ke dashboard menggunakan akun yang sudah Anda daftarkan:',
        loginUrl,
      ];
      void sendDirectWhatsAppText({
        targetPhone,
        message: lines.join('\n'),
        gateway: waGateway,
        envFallback: {
          fonnteToken: process.env.FONNTE_TOKEN,
          webhookUrl: process.env.WA_GATEWAY_URL,
          webhookToken: process.env.WA_GATEWAY_TOKEN,
        },
        metadata: { event: 'access_request_approved', username: user.username },
      }).catch(() => {});
    };

    try {
      if (payload.type === 'access_request') {
        if (isReject) {
          const updated = usersStore.rejectAccessRequest(
            payload.targetId,
            approverLabel,
            `Ditolak melalui ${channelLabel} Approval`
          );
          markPairUsed();
          autoSyncDashboardSheets();
          res
            .status(200)
            .type('html')
            .send(
              renderApprovalResultPage({
                ok: true,
                title: 'Request Access Ditolak',
                message: `Permintaan akses atas nama ${updated.displayName} telah ditolak melalui ${channelLabel}.`,
                appUrl: baseUrl,
              })
            );
          return;
        }
        const result = usersStore.approveAccessRequest(
          payload.targetId,
          approverLabel
        );
        markPairUsed();
        autoSyncDashboardSheets();
        notifyAccessRequestApprovedWa(
          result.user,
          result.request.whatsappNumber,
          approverLabel
        );
        res
          .status(200)
          .type('html')
          .send(
            renderApprovalResultPage({
              ok: true,
              title: 'Request Access Disetujui',
              message: `Akun ${result.user.displayName} berhasil diaktifkan. Atur hak akses menu pengguna tersebut kapan saja di IT → Users.`,
              appUrl: baseUrl,
            })
          );
        return;
      }

      const actor: HkActorInfo = {
        userKey: `${channelLabel.toLowerCase()}:${(payload.approverEmail || 'leader').toLowerCase()}`,
        displayName: approverLabel,
        department: 'Housekeeping',
      };

      if (payload.type === 'hk_pa') {
        const [reportDate = '', shift = ''] = String(payload.meta || '').split('__');
        if (!reportDate || !shift) {
          throw new Error('Data shift HK PA pada tautan tidak lengkap.');
        }
        if (isReject) {
          const result = hkStore.reopenShift(
            reportDate,
            shift as Parameters<typeof hkStore.reopenShift>[1],
            actor,
            `Unapprove melalui ${channelLabel} Approval`
          );
          markPairUsed();
          void hkStore.autoSyncToGoogleSheetsIfEnabled();
          res
            .status(200)
            .type('html')
            .send(
              renderApprovalResultPage({
                ok: true,
                title: 'HK PA Di-Unapprove / Dibuka Kembali',
                message: `Laporan HK PA ${result.shiftSummary.shiftLabel} tanggal ${result.shiftSummary.reportDate} telah dibuka kembali untuk revisi.`,
                appUrl: baseUrl,
              })
            );
          return;
        }
        const result = hkStore.approveShift(
          reportDate,
          shift as Parameters<typeof hkStore.approveShift>[1],
          actor,
          `Disetujui melalui ${channelLabel} Approval`
        );
        markPairUsed();
        void dispatchPushToUsers(
          (u) => u.permissions.includes('hk-pa'),
          {
            id: `hk-app:${result.approval.id}:${result.approval.approvedAt}`,
            category: 'hk_pa',
            severity: 'info',
            title: `HK PA ${result.shiftSummary.shiftLabel} Approved`,
            body: `Laporan PA tanggal ${result.approval.reportDate} telah di-Approve oleh ${result.approval.approvedByName} pukul ${result.approval.approvedTimeWita}.`,
            tag: `hk-app-${result.approval.id}`,
            targetTab: 'hk',
            targetSubTab: 'report',
          }
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res
          .status(200)
          .type('html')
          .send(
            renderApprovalResultPage({
              ok: true,
              title: 'HK PA Berhasil Disetujui',
              message: `Laporan HK PA ${result.shiftSummary.shiftLabel} tanggal ${result.approval.reportDate} telah di-Approve.`,
              appUrl: baseUrl,
            })
          );
        return;
      }

      if (payload.type === 'hk_room') {
        if (isReject) {
          const inspection = hkStore.reopenRoomInspection(
            payload.targetId,
            actor,
            `Unapprove melalui ${channelLabel} Approval`
          );
          markPairUsed();
          void hkStore.autoSyncToGoogleSheetsIfEnabled();
          res
            .status(200)
            .type('html')
            .send(
              renderApprovalResultPage({
                ok: true,
                title: 'Room Inspection Di-Unapprove / Dibuka Kembali',
                message: `Inspeksi kamar ${inspection.roomNumber} tanggal ${inspection.reportDate} telah dibuka kembali untuk revisi.`,
                appUrl: baseUrl,
              })
            );
          return;
        }
        const inspection = hkStore.approveRoomInspection(
          payload.targetId,
          actor,
          `Disetujui melalui ${channelLabel} Approval`
        );
        markPairUsed();
        void dispatchPushToUsers(
          (u) => u.permissions.includes('hk-room'),
          {
            id: `hk-ri-app:${inspection.id}:${inspection.approvedAt || ''}`,
            category: 'hk_pa',
            severity: 'info',
            title: `Room Inspection · Kamar ${inspection.roomNumber} Approved`,
            body: `Inspeksi kamar ${inspection.roomNumber} telah di-Approve oleh ${approverLabel}.`,
            tag: `hk-ri-app-${inspection.id}`,
            targetTab: 'hk',
            targetSubTab: 'report',
          }
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res
          .status(200)
          .type('html')
          .send(
            renderApprovalResultPage({
              ok: true,
              title: 'Room Inspection Disetujui',
              message: `Inspeksi kamar ${inspection.roomNumber} tanggal ${inspection.reportDate} telah di-Approve.`,
              appUrl: baseUrl,
            })
          );
        return;
      }

      if (
        payload.type === 'hr_permit_dept' ||
        payload.type === 'hr_permit_hr' ||
        payload.type === 'hr_permit_security'
      ) {
        const stage: HrPermitStage =
          payload.type === 'hr_permit_dept'
            ? 'dept'
            : payload.type === 'hr_permit_hr'
              ? 'hr'
              : 'security';
        const hrActor: HrPermitActorInfo = {
          userKey: `${channelLabel.toLowerCase()}:${(payload.approverEmail || 'leader').toLowerCase()}`,
          displayName: approverLabel,
          department: hrStageLabel(stage),
        };
        const decisionResult = hrStore.decideStage(
          payload.targetId,
          stage,
          isReject ? 'reject' : 'approve',
          hrActor,
          isReject
            ? `Ditolak melalui ${channelLabel} Approval`
            : `Disetujui melalui ${channelLabel} Approval`
        );
        markPairUsed();
        void hrStore.autoSyncToGoogleSheetsIfEnabled();
        if (decisionResult.nextStage) {
          void dispatchHrPermitStageWa(decisionResult.permit, decisionResult.nextStage);
        } else if (decisionResult.finalOutcome) {
          void sendHrPermitRequesterWa(decisionResult.permit, decisionResult.finalOutcome);
        }
        const stageName = hrStageLabel(stage);
        const nextLabel = decisionResult.nextStage
          ? ` Diteruskan ke tahap ${hrStageLabel(decisionResult.nextStage)} via WhatsApp.`
          : decisionResult.finalOutcome === 'approved'
            ? ' Seluruh tahap selesai — konfirmasi persetujuan telah dikirim ke WhatsApp pemohon.'
            : ' Notifikasi penolakan telah dikirim ke WhatsApp pemohon.';
        res
          .status(200)
          .type('html')
          .send(
            renderApprovalResultPage({
              ok: true,
              title: isReject
                ? `Permit Ditolak (${stageName})`
                : `Permit Disetujui (${stageName})`,
              message: `EOP ${decisionResult.permit.permitNumber} atas nama ${decisionResult.permit.employeeName} berhasil di-${isReject ? 'tolak' : 'approve'} oleh ${stageName}.${nextLabel}`,
              appUrl: baseUrl,
            })
          );
        return;
      }

      throw new Error('Jenis approval tidak dikenali.');
    } catch (err) {
      res
        .status(400)
        .type('html')
        .send(
          renderApprovalResultPage({
            ok: false,
            title: isReject ? 'Unapprove / Tolak Gagal' : 'Approval Gagal',
            message:
              err instanceof Error
                ? err.message
                : 'Gagal memproses tindakan. Item mungkin sudah diproses di aplikasi.',
            appUrl: baseUrl,
          })
        );
    }
  };

  app.post(
    '/api/approval-email/execute',
    express.urlencoded({ extended: false }),
    handleApprovalLinkExecute
  );
  app.post(
    '/api/approval-link/execute',
    express.urlencoded({ extended: false }),
    handleApprovalLinkExecute
  );

  app.get('/api/kitchen/mark-used', (req, res) => {
    const token =
      typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const cfg = usersStore.getApprovalEmailConfig();
    const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(/\/+$/, '');
    const verified = verifyApprovalToken(token, cfg.secretToken);
    if (!verified.ok || verified.payload.type !== 'kitchen_used') {
      res
        .status(400)
        .type('html')
        .send(
          renderApprovalResultPage({
            ok: false,
            title: 'Tautan Tidak Valid',
            message: verified.ok
              ? 'Jenis tautan tidak sesuai.'
              : verified.error,
            appUrl: baseUrl,
          })
        );
      return;
    }
    if (usersStore.isApprovalNonceUsed(verified.payload.jti)) {
      res
        .status(200)
        .type('html')
        .send(
          renderApprovalResultPage({
            ok: true,
            title: 'Sudah Ditandai Digunakan',
            message: `Item "${verified.payload.summary}" sudah ditandai habis/digunakan sebelumnya.`,
            appUrl: baseUrl,
          })
        );
      return;
    }
    const existingItem = kitchenStore
      .getSnapshot()
      .items.find((it) => it.id === verified.payload.targetId);
    if (existingItem && (existingItem.status === 'used' || existingItem.qty <= 0)) {
      res
        .status(200)
        .type('html')
        .send(
          renderApprovalResultPage({
            ok: true,
            title: 'Item Sudah Habis',
            message: `Item "${existingItem.itemName}" sudah berstatus digunakan/habis di Kitchen Store.`,
            appUrl: baseUrl,
          })
        );
      return;
    }
    res
      .status(200)
      .type('html')
      .send(
        renderKitchenUsedConfirmPage({
          itemName: existingItem?.itemName || verified.payload.summary,
          expiryDate: existingItem?.expiryDate ?? verified.payload.meta ?? null,
          actionToken: token,
          appUrl: baseUrl,
        })
      );
  });

  app.post(
    '/api/kitchen/mark-used/execute',
    express.urlencoded({ extended: false }),
    (req, res) => {
      const token =
        typeof req.body?.token === 'string' ? req.body.token.trim() : '';
      const cfg = usersStore.getApprovalEmailConfig();
      const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(/\/+$/, '');
      const verified = verifyApprovalToken(token, cfg.secretToken);
      if (!verified.ok || verified.payload.type !== 'kitchen_used') {
        res
          .status(400)
          .type('html')
          .send(
            renderApprovalResultPage({
              ok: false,
              title: 'Tautan Tidak Valid',
              message: verified.ok
                ? 'Jenis tautan tidak sesuai.'
                : verified.error,
              appUrl: baseUrl,
            })
          );
        return;
      }
      if (usersStore.isApprovalNonceUsed(verified.payload.jti)) {
        res
          .status(200)
          .type('html')
          .send(
            renderApprovalResultPage({
              ok: true,
              title: 'Sudah Diproses',
              message: `Item "${verified.payload.summary}" sudah ditandai habis/digunakan sebelumnya.`,
              appUrl: baseUrl,
            })
          );
        return;
      }
      try {
        const updated = kitchenStore.markItemUsedById(verified.payload.targetId, {
          userKey: 'wa:kitchen-used',
          displayName: verified.payload.approverName || 'Leader (WhatsApp)',
          department: 'Kitchen',
        });
        usersStore.markApprovalNonceUsed(verified.payload.jti);
        res
          .status(200)
          .type('html')
          .send(
            renderApprovalResultPage({
              ok: true,
              title: 'Berhasil Ditandai Sudah Digunakan',
              message: `Item "${updated.itemName}" telah ditandai sudah digunakan (stok = 0) dan tidak akan memicu pengingat expired lagi.`,
              appUrl: baseUrl,
            })
          );
      } catch (err) {
        res
          .status(400)
          .type('html')
          .send(
            renderApprovalResultPage({
              ok: false,
              title: 'Gagal Memperbarui Item',
              message:
                err instanceof Error
                  ? err.message
                  : 'Item tidak ditemukan atau sudah dihapus.',
              appUrl: baseUrl,
            })
          );
      }
    }
  );

  app.post(
    '/api/access-requests/:id/approve',
    requireMenuPermission('users'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser?: ResolvedSessionUser }
      ).authUser;
      const id = String(req.params.id || '').trim();
      try {
        const approverName = authUser?.name || authUser?.username || 'Admin';
        const result = usersStore.approveAccessRequest(id, approverName);
        autoSyncDashboardSheets();
        const targetPhone = (
          result.user.whatsappNumber ||
          result.request.whatsappNumber ||
          ''
        ).trim();
        if (targetPhone) {
          const cfg = usersStore.getApprovalEmailConfig();
          const loginUrl = (
            cfg.appBaseUrl ||
            resolveRequestOrigin(req) ||
            'https://astonim.my.id'
          ).replace(/\/+$/, '');
          const lines = [
            '*✅ Request Access Dashboard Disetujui*',
            `Halo ${result.user.displayName || 'Rekan Aston Inn'},`,
            '',
            `Permintaan akses Anda ke *Aston Inn Mataram Dashboard* telah disetujui oleh *${approverName}*.`,
            ...(result.user.username ? [`Username: *${result.user.username}*`] : []),
            ...(result.user.department ? [`Departemen: ${result.user.department}`] : []),
            '',
            'Silakan login ke dashboard menggunakan akun yang sudah Anda daftarkan:',
            loginUrl,
          ];
          void sendDirectWhatsAppText({
            targetPhone,
            message: lines.join('\n'),
            gateway: foStore.getWaGatewayConfig(),
            envFallback: {
              fonnteToken: process.env.FONNTE_TOKEN,
              webhookUrl: process.env.WA_GATEWAY_URL,
              webhookToken: process.env.WA_GATEWAY_TOKEN,
            },
            metadata: {
              event: 'access_request_approved',
              username: result.user.username,
            },
          }).catch(() => {});
        }
        res.json({
          ok: true,
          request: result.request,
          user: result.user,
          pendingCount: usersStore.getPendingAccessRequestsCount(),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyetujui permintaan akses.',
        });
      }
    }
  );

  app.post(
    '/api/access-requests/:id/reject',
    requireMenuPermission('users'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser?: ResolvedSessionUser }
      ).authUser;
      const id = String(req.params.id || '').trim();
      const reason =
        typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      try {
        const updated = usersStore.rejectAccessRequest(
          id,
          authUser?.name || authUser?.username || 'Admin',
          reason
        );
        autoSyncDashboardSheets();
        res.json({
          ok: true,
          request: updated,
          pendingCount: usersStore.getPendingAccessRequestsCount(),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menolak permintaan akses.',
        });
      }
    }
  );

  // Dedicated Dashboard Google Spreadsheet Sync
  app.get(
    '/api/dashboard/sheets/config',
    requireMenuPermission('users'),
    (_req, res) => {
      res.json({
        ok: true,
        sheetsSync: usersStore.getSheetsSyncPublicConfig(),
      });
    }
  );

  app.put(
    '/api/dashboard/sheets/config',
    requireMenuPermission('users'),
    (req, res) => {
      try {
        const sheetsSync = usersStore.updateSheetsSyncConfig({
          enabled:
            typeof req.body?.enabled === 'boolean'
              ? req.body.enabled
              : undefined,
          scriptUrl:
            typeof req.body?.scriptUrl === 'string'
              ? req.body.scriptUrl
              : undefined,
          scriptSecret:
            typeof req.body?.scriptSecret === 'string'
              ? req.body.scriptSecret
              : undefined,
          clearSecret: Boolean(req.body?.clearSecret),
        });
        res.json({ ok: true, sheetsSync });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan konfigurasi Spreadsheet Dashboard.',
        });
      }
    }
  );

  app.post(
    '/api/dashboard/sheets/test',
    requireMenuPermission('users'),
    async (req, res) => {
      try {
        const result = await usersStore.testGoogleSheetsConnection({
          scriptUrl:
            typeof req.body?.scriptUrl === 'string'
              ? req.body.scriptUrl
              : undefined,
          scriptSecret:
            typeof req.body?.scriptSecret === 'string'
              ? req.body.scriptSecret
              : undefined,
        });
        res.json({ ok: true, ...result });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menguji koneksi Spreadsheet Dashboard.',
        });
      }
    }
  );

  app.post(
    '/api/dashboard/sheets/sync',
    requireMenuPermission('users'),
    async (_req, res) => {
      try {
        const result = await usersStore.syncToGoogleSheetsNow(
          dashboardSignageSyncProvider
        );
        res.json({ ok: true, ...result });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal sinkronisasi Spreadsheet Dashboard.',
        });
      }
    }
  );

  app.post(
    '/api/dashboard/sheets/pull',
    requireMenuPermission('users'),
    async (_req, res) => {
      try {
        const result = await usersStore.pullFromGoogleSheets(
          dashboardSignageSyncProvider
        );
        res.json({ ok: true, ...result });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memulihkan data dari Spreadsheet Dashboard.',
        });
      }
    }
  );

  // Unified IT -> Database overview of all 10 Google Sheet configs
  app.get('/api/database/sheets-overview', requireMenuPermission('users'), (_req, res) => {
    try {
      const foSettings = foStore.getPublicSettings();
      const foCard = foStore.getPublicCardConfig();
      const hkSnap = hkStore.getSnapshot(undefined, true);
      const modSnap = modStore.getSnapshot(undefined, true);
      const financeSnap = financeStore.getSnapshot(true);
      const fleetSnap = fleetStore.getSnapshot();
      res.json({
        ok: true,
        configs: {
          dashboard: usersStore.getSheetsSyncPublicConfig(),
          fo: foSettings.sheetsSync,
          'fo-card': foCard.sheetsSync,
          wo: foSettings.woSheetsSync,
          hk: hkSnap.sheetsSync ?? null,
          meal: toPublicSheetsSync(mealStore.getSheetsSyncConfig()),
          mod: modSnap.sheetsSync ?? null,
          sales: salesStore.getPublicSheetsSyncConfig(),
          finance: financeSnap.sheetsSync ?? null,
          'finance-gstore': gstoreStore.getPublicSheetsSyncConfig(),
          'hr-permit': hrStore.getPublicSheetsSyncConfig(),
          tv: fleetSnap.sheetsSync ?? null,
        },
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memuat ringkasan konfigurasi Google Spreadsheet.',
      });
    }
  });

  // ============================================================================
  // FO Operations API (Granular sub-menu guards, Offer Handle internal to FO)
  // ============================================================================
  const foAnyGuard = requireAnyMenuPermission([
    'fo',
    'fo-fuel',
    'fo-car-log',
    'fo-car-checklist',
    'fo-offer-handle',
    'fo-card',
    'fo-settings',
  ]);
  const foOfferGuard = requireAnyMenuPermission(['fo', 'fo-offer-handle']);
  const foFuelGuard = requireAnyMenuPermission(['fo', 'fo-fuel']);
  const foCarLogGuard = requireAnyMenuPermission(['fo', 'fo-car-log']);
  const foCarChecklistGuard = requireAnyMenuPermission([
    'fo',
    'fo-car-log',
    'fo-car-checklist',
  ]);
  const foCardGuard = requireAnyMenuPermission(['fo', 'fo-card', 'fo-settings']);
  const foSettingsGuard = requireAnyMenuPermission(['fo', 'fo-settings', 'users']);

  app.get('/api/fo/offers', foOfferGuard, (_req, res) => {
    res.json(foStore.getOffersSnapshot());
  });

  app.post('/api/fo/offers/:id/acknowledge', foOfferGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const updated = foStore.acknowledgeOfferHandle(
        String(req.params.id || '').trim(),
        toFoActor(authUser)
      );
      if (!updated) {
        res.status(404).json({ error: 'Offer Handle tidak ditemukan.' });
        return;
      }
      void foStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({ ok: true, offer: updated, ...foStore.getOffersSnapshot() });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal melakukan Acknowledge.';
      res.status(msg.startsWith('Akses terbatas:') ? 403 : 400).json({ error: msg });
    }
  });

  app.patch('/api/fo/offers/:id/status', foOfferGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const nextStatus = String(req.body?.status || '').trim() as OfferHandleStatus;
    try {
      const updated = foStore.updateOfferHandleStatus(
        String(req.params.id || '').trim(),
        nextStatus,
        toFoActor(authUser)
      );
      if (!updated) {
        res.status(404).json({ error: 'Offer Handle tidak ditemukan.' });
        return;
      }
      void foStore.autoSyncToGoogleSheetsIfEnabled();
      const offerActor = toFoActor(authUser);
      if (updated.status === 'done' || updated.status === 'in_progress') {
        void dispatchPushToUsers(
          (u) =>
            u.permissions.includes('fo') ||
            u.permissions.includes('fo-offer-handle'),
          {
            id: `offer:${updated.id}:${updated.status}:${updated.updatedAt}`,
            category: 'fo_offer',
            severity: updated.status === 'done' ? 'info' : 'warning',
            title:
              updated.status === 'done'
                ? `Offer Handle Selesai: Kamar ${updated.roomNumber || '-'}`
                : `Offer Handle Diproses: Kamar ${updated.roomNumber || '-'}`,
            body: `${updated.guestName ? `${updated.guestName} · ` : ''}${updated.detail.slice(0, 90)} (${offerActor.name})`,
            tag: `fo-offer-${updated.id}`,
            targetTab: 'fo',
            targetSubTab: 'offer-handle',
          },
          offerActor.key
        );
      }
      res.json({ ok: true, offer: updated, ...foStore.getOffersSnapshot() });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memperbarui status Offer Handle.';
      res.status(msg.startsWith('Akses terbatas:') ? 403 : 400).json({ error: msg });
    }
  });

  app.post('/api/fo/wa/test', foSettingsGuard, async (req, res) => {
    const toPhone =
      typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const stored = foStore.getWaGatewayConfig();
    const overrideProvider =
      typeof req.body?.provider === 'string' ? req.body.provider : undefined;
    const overrideUrl =
      typeof req.body?.apiUrl === 'string' ? req.body.apiUrl.trim() : undefined;
    const overrideToken =
      typeof req.body?.apiToken === 'string'
        ? req.body.apiToken.trim()
        : undefined;
    const overridePhoneId =
      typeof req.body?.phoneNumberId === 'string'
        ? req.body.phoneNumberId.trim()
        : undefined;

    const effectiveGateway = {
      enabled: true,
      provider:
        (overrideProvider === 'fonnte' ||
        overrideProvider === 'webhook' ||
        overrideProvider === 'meta_cloud'
          ? overrideProvider
          : stored.provider),
      apiUrl: overrideUrl !== undefined && overrideUrl ? overrideUrl : stored.apiUrl,
      apiToken:
        overrideToken !== undefined && overrideToken
          ? overrideToken
          : stored.apiToken,
      phoneNumberId:
        overridePhoneId !== undefined && overridePhoneId
          ? overridePhoneId
          : stored.phoneNumberId,
    };

    const result = await testWhatsAppGateway({
      targetPhone: toPhone,
      gateway: effectiveGateway,
      envFallback: {
        fonnteToken: process.env.FONNTE_TOKEN,
        webhookUrl: process.env.WA_GATEWAY_URL || process.env.WA_WEBHOOK_URL,
        webhookToken: process.env.WA_GATEWAY_TOKEN || process.env.WA_WEBHOOK_TOKEN,
      },
    });
    if (!result.ok) {
      res.status(400).json({
        error: result.error || 'Gagal mengirim pesan WhatsApp tes.',
      });
      return;
    }
    res.json({
      ok: true,
      provider: result.provider,
      targetPhone: result.targetPhone,
      message: `Pesan WhatsApp tes berhasil dikirim ke +${result.targetPhone} via ${result.provider}.`,
    });
  });

  app.get('/api/fo/state', foAnyGuard, (_req, res) => {
    res.json(foStore.getSnapshot());
  });

  app.put('/api/fo/settings', foSettingsGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const settings = foStore.updateSettings(req.body ?? {}, toFoActor(authUser));
      void foStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({ ok: true, settings, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan FO.',
      });
    }
  });

  app.post('/api/fo/sheets/test', foSettingsGuard, async (req, res) => {
    try {
      const result = await foStore.testGoogleSheetsConnection({
        scriptUrl: typeof req.body?.scriptUrl === 'string' ? req.body.scriptUrl : undefined,
        scriptSecret:
          typeof req.body?.scriptSecret === 'string' ? req.body.scriptSecret : undefined,
      });
      res.json({ ok: true, ...result, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menguji koneksi Spreadsheet FO.',
      });
    }
  });

  app.post('/api/fo/sheets/sync', foSettingsGuard, async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const result = await foStore.syncToGoogleSheetsNow(toFoActor(authUser));
      res.json({ ok: true, ...result, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal sinkronisasi Spreadsheet FO.',
      });
    }
  });

  app.post('/api/fo/sheets/pull', foSettingsGuard, async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const result = await foStore.pullFromGoogleSheets(toFoActor(authUser));
      res.json({ ok: true, ...result, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memulihkan data dari Spreadsheet FO.',
      });
    }
  });

  app.post('/api/fo/fuel', foFuelGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const log = foStore.createFuelLog(req.body ?? {}, toFoActor(authUser));
      void foStore.autoSyncToGoogleSheetsIfEnabled();
      res.status(201).json({ ok: true, log, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mencatat pengisian BBM.',
      });
    }
  });

  app.post('/api/fo/car-logs', foCarLogGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const log = foStore.createCarLog(
        {
          vehicleId: String(req.body?.vehicleId || ''),
          currentKm: Number(req.body?.currentKm),
          direction: (req.body?.direction === 'IN' ? 'IN' : 'OUT') as CarLogDirection,
          department:
            typeof req.body?.department === 'string' ? req.body.department : undefined,
          notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
        },
        toFoActor(authUser)
      );
      void foStore.autoSyncToGoogleSheetsIfEnabled();
      res.status(201).json({ ok: true, log, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mencatat Car Log.',
      });
    }
  });

  app.post('/api/fo/car-checklists', foCarChecklistGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const checklist = foStore.createCarChecklist(
        req.body ?? {},
        toFoActor(authUser)
      );
      void foStore.autoSyncToGoogleSheetsIfEnabled();
      res.status(201).json({ ok: true, checklist, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan Car Checklist.',
      });
    }
  });

  app.delete('/api/fo/car-checklists/:id', foCarChecklistGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const removed = foStore.deleteCarChecklist(
      String(req.params.id || '').trim(),
      toFoActor(authUser)
    );
    if (!removed) {
      res.status(404).json({ error: 'Car Checklist tidak ditemukan.' });
      return;
    }
    void foStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, state: foStore.getSnapshot() });
  });

  app.post('/api/fo/card-logs', foCardGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const log = foStore.addCardInventoryLog(req.body ?? {}, toFoActor(authUser));
      void foStore.autoSyncCardSheetsIfEnabled();
      res.status(201).json({ ok: true, log, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan data kartu kamar.',
      });
    }
  });

  app.delete('/api/fo/card-logs/:id', foCardGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const removed = foStore.deleteCardInventoryLog(
      String(req.params.id || '').trim(),
      toFoActor(authUser)
    );
    if (!removed) {
      res.status(404).json({ error: 'Data inventaris kartu tidak ditemukan.' });
      return;
    }
    void foStore.autoSyncCardSheetsIfEnabled();
    res.json({ ok: true, state: foStore.getSnapshot() });
  });

  app.put('/api/fo/card-config', foSettingsGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const cardConfig = foStore.updateCardConfig(req.body ?? {}, toFoActor(authUser));
      void foStore.autoSyncCardSheetsIfEnabled();
      res.json({ ok: true, cardConfig, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan FO Card.',
      });
    }
  });

  app.post('/api/fo/card-sheets/test', foSettingsGuard, async (_req, res) => {
    try {
      const result = await foStore.testCardSheetsConnection();
      res.json({ ok: true, ...result, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menguji koneksi Spreadsheet FO Card.',
      });
    }
  });

  app.post('/api/fo/card-sheets/sync', foSettingsGuard, async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const result = await foStore.syncCardSheetsNow(toFoActor(authUser));
      res.json({ ok: true, ...result, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyinkronkan Spreadsheet FO Card.',
      });
    }
  });

  app.post('/api/fo/card-sheets/pull', foSettingsGuard, async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const result = await foStore.pullCardSheetsFromGoogle(toFoActor(authUser));
      res.json({ ok: true, ...result, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memulihkan data Spreadsheet FO Card.',
      });
    }
  });

  // Dedicated Work Order (WO) Google Spreadsheet Sync routes
  const woSheetsGuard = requireAnyMenuPermission(['fo-settings', 'workorder', 'users']);

  app.put('/api/fo/wo-sheets-config', woSheetsGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const sheetsSync = foStore.updateWoSheetsConfig(req.body ?? {}, toFoActor(authUser));
      res.json({ ok: true, sheetsSync, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi Spreadsheet Work Order.',
      });
    }
  });

  app.post('/api/fo/wo-sheets/test', woSheetsGuard, async (_req, res) => {
    try {
      const result = await foStore.testWoSheetsConnection();
      res.json({ ok: true, ...result, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menguji koneksi Spreadsheet Work Order.',
      });
    }
  });

  app.post('/api/fo/wo-sheets/sync', woSheetsGuard, async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const result = await foStore.syncWoSheetsNow(toFoActor(authUser));
      res.json({ ok: true, ...result, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyinkronkan Work Order ke Spreadsheet.',
      });
    }
  });

  app.post('/api/fo/wo-sheets/pull', woSheetsGuard, async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const result = await foStore.pullWoSheetsFromGoogle(toFoActor(authUser));
      res.json({ ok: true, ...result, state: foStore.getSnapshot() });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memulihkan Work Order dari Spreadsheet.',
      });
    }
  });

  app.post('/api/fo/offers', foOfferGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const actor = toFoActor(authUser);
    try {
      const offer = foStore.createOfferHandle(req.body ?? {}, actor);
      void foStore.autoSyncToGoogleSheetsIfEnabled();
      void dispatchPushToUsers(
        (u) =>
          u.permissions.includes('fo') ||
          u.permissions.includes('fo-offer-handle'),
        {
          id: `offer:${offer.id}:${offer.updatedAt}`,
          category: 'fo_offer',
          severity: 'warning',
          title: `Offer Handle Baru: Kamar ${offer.roomNumber || '-'}`,
          body: `${offer.guestName ? `${offer.guestName} · ` : ''}${offer.detail.slice(0, 90)} (${offer.department})`,
          tag: `fo-offer-${offer.id}`,
          targetTab: 'fo',
          targetSubTab: 'offer-handle',
        },
        actor.key
      );
      res.status(201).json({
        ok: true,
        offer,
        state: foStore.getSnapshot(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan Offer Handle.',
      });
    }
  });

  app.delete('/api/fo/offers/:id', foOfferGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const removed = foStore.deleteOfferHandle(
      String(req.params.id || '').trim(),
      toFoActor(authUser)
    );
    if (!removed) {
      res.status(404).json({ error: 'Offer Handle tidak ditemukan.' });
      return;
    }
    void foStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, state: foStore.getSnapshot() });
  });

  // ============================================================================
  // Sales Call API (Geotagged photo + auto sales name + reverse geocode)
  // ============================================================================
  const salesAnyGuard = requireAnyMenuPermission(['sales-call', 'sales-admin']);

  app.get('/api/sales/reverse-geocode', salesAnyGuard, async (req, res) => {
    const lat = Number(req.query?.lat);
    const lng = Number(req.query?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Koordinat lat dan lng tidak valid.' });
      return;
    }
    const result = await reverseGeocodeCoordinates(lat, lng);
    res.json({
      ok: true,
      address: result?.address ?? '',
      shortLabel: result?.shortLabel ?? '',
    });
  });

  app.get('/api/sales/calls', salesAnyGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const actor = toFoActor(authUser);
    const isAdmin =
      authUser.isOwner || authUser.permissions.includes('sales-admin');
    const calls = salesStore.listCalls({ actorKey: actor.key, isAdmin });
    res.json({
      ok: true,
      isAdmin,
      salesName: authUser.name,
      salesDepartment: authUser.department || 'Sales & Marketing',
      calls,
    });
  });

  app.post('/api/sales/calls', salesAnyGuard, async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const actor = toFoActor(authUser);
    const isAdmin =
      authUser.isOwner || authUser.permissions.includes('sales-admin');
    try {
      const { record, photoBytes, photoMimeType } = salesStore.createCall(
        req.body ?? {},
        {
          userKey: actor.key,
          displayName: authUser.name,
          department: authUser.department || 'Sales & Marketing',
        }
      );
      const photoB64 = encodeBytesToBase64(photoBytes);
      const salesCfg = salesStore.getSheetsSyncConfig();
      const driveRes =
        salesCfg.enabled && salesCfg.scriptUrl
          ? await salesStore.syncSingleCallToDedicatedSheets(
              record,
              photoB64,
              photoMimeType
            )
          : await usersStore.syncSalesCallToGoogleSheets(
              record,
              photoB64,
              photoMimeType
            );
      const finalRecord =
        driveRes?.driveFileId
          ? salesStore.setDriveFileInfo(
              record.id,
              driveRes.driveFileId,
              driveRes.driveUrl || ''
            ) || record
          : record;
      void dispatchPushToUsers(
        (u) => u.isOwner || u.permissions.includes('sales-admin'),
        {
          id: `sales-call:${finalRecord.id}`,
          category: 'sales_call',
          severity: 'info',
          title: `Sales Call: ${finalRecord.clientLocation}`,
          body: `${finalRecord.salesName} · ${finalRecord.capturedTimeWita}${finalRecord.gpsAddress ? ` · ${finalRecord.gpsAddress}` : ''}`,
          tag: `sales-call-${finalRecord.id}`,
          targetTab: 'sales',
        },
        actor.key
      );
      res.status(201).json({
        ok: true,
        call: finalRecord,
        calls: salesStore.listCalls({ actorKey: actor.key, isAdmin }),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan catatan Sales Call.',
      });
    }
  });

  app.get('/api/sales/photos/:photoId', salesAnyGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const actor = toFoActor(authUser);
    const isAdmin =
      authUser.isOwner || authUser.permissions.includes('sales-admin');
    const photoId = String(req.params.photoId || '').trim();
    const record = salesStore.getCallByPhotoId(photoId);
    if (!record) {
      res.status(404).json({ error: 'Foto Sales Call tidak ditemukan.' });
      return;
    }
    if (!isAdmin && record.salesKey.toLowerCase() !== actor.key.toLowerCase()) {
      res.status(403).json({ error: 'Tidak memiliki akses ke foto ini.' });
      return;
    }
    const bytes = salesStore.readDiskPhoto(photoId);
    if (!bytes) {
      res.status(404).json({ error: 'Berkas foto tidak ditemukan.' });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(Buffer.from(bytes));
  });

  app.delete('/api/sales/calls/:id', salesAnyGuard, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const actor = toFoActor(authUser);
    const isAdmin =
      authUser.isOwner || authUser.permissions.includes('sales-admin');
    const id = String(req.params.id || '').trim();
    try {
      const removed = salesStore.deleteCall(id, {
        actorKey: actor.key,
        isAdmin,
      });
      if (!removed) {
        res.status(404).json({ error: 'Data Sales Call tidak ditemukan.' });
        return;
      }
      const salesCfg = salesStore.getSheetsSyncConfig();
      if (salesCfg.enabled && salesCfg.scriptUrl) {
        void salesStore.deleteCallFromDedicatedSheets(removed.id, removed.driveFileId);
      } else {
        void usersStore.deleteSalesCallFromGoogleSheets(removed);
      }
      res.json({
        ok: true,
        calls: salesStore.listCalls({ actorKey: actor.key, isAdmin }),
      });
    } catch (err) {
      res.status(403).json({
        error:
          err instanceof Error ? err.message : 'Gagal menghapus Sales Call.',
      });
    }
  });

  // Dedicated Sales Call Google Spreadsheet Sync routes
  const salesSheetsGuard = requireAnyMenuPermission(['sales-admin', 'users']);

  app.get('/api/sales/sheets-config', salesSheetsGuard, (_req, res) => {
    res.json({ ok: true, sheetsSync: salesStore.getPublicSheetsSyncConfig() });
  });

  app.put('/api/sales/sheets-config', salesSheetsGuard, (req, res) => {
    try {
      const sheetsSync = salesStore.updateSheetsConfig(req.body ?? {});
      res.json({ ok: true, sheetsSync });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan konfigurasi Spreadsheet Sales.',
      });
    }
  });

  app.post('/api/sales/sheets/test', salesSheetsGuard, async (_req, res) => {
    try {
      const result = await salesStore.testSheetsConnection();
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menguji koneksi Spreadsheet Sales.',
      });
    }
  });

  app.post('/api/sales/sheets/sync', salesSheetsGuard, async (_req, res) => {
    try {
      const result = await salesStore.syncAllToSheetsNow();
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan Sales Call ke Spreadsheet.',
      });
    }
  });

  app.post('/api/sales/sheets/pull', salesSheetsGuard, async (_req, res) => {
    try {
      const result = await salesStore.pullFromGoogleSheets();
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memulihkan Sales Call dari Spreadsheet.',
      });
    }
  });

  // ============================================================================
  // Work Orders API (Cross-department orders with creator WA dispatch + dept lock)
  // ============================================================================
  app.get('/api/workorders', requireMenuPermission('workorder'), (_req, res) => {
    res.json(foStore.getWorkOrdersSnapshot());
  });

  app.post('/api/workorders', requireMenuPermission('workorder'), async (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const actor = toFoActor(authUser);
    try {
      const created = foStore.createWorkOrder(req.body ?? {}, actor);
      const admins = usersStore
        .findDepartmentAdmins(created.department)
        .filter((a) => Boolean(a.whatsappNumber))
        .map((a) => ({
          displayName: a.displayName,
          whatsappNumber: a.whatsappNumber!,
        }));
      const waNotification = await dispatchWorkOrderWhatsApp({
        workOrder: created,
        admins,
        gateway: foStore.getWaGatewayConfig(),
        envFallback: {
          fonnteToken: process.env.FONNTE_TOKEN,
          webhookUrl: process.env.WA_GATEWAY_URL,
          webhookToken: process.env.WA_GATEWAY_TOKEN,
        },
        portalUrl: resolveRequestOrigin(req),
      });
      const workOrder =
        foStore.attachWorkOrderWaDispatch(created.id, waNotification, actor) ??
        created;
      void foStore.autoSyncToGoogleSheetsIfEnabled();
      void foStore.autoSyncWoSheetsIfEnabled();
      const woRoomLabel = workOrder.roomNumber
        ? ` · Area ${workOrder.roomNumber}`
        : '';
      void dispatchPushToUsers(
        (u) =>
          u.permissions.includes('workorder') &&
          (u.isOwner || doesDepartmentMatch(u.department, workOrder.department)),
        {
          id: `wo:${workOrder.id}:${workOrder.status}:${workOrder.updatedAt}`,
          category: 'work_order',
          severity:
            workOrder.priority === 'Urgent' || workOrder.priority === 'High'
              ? 'urgent'
              : 'warning',
          title: `Work Order Baru: ${workOrder.title}`,
          body: `Untuk ${workOrder.department}${woRoomLabel} · Prioritas ${workOrder.priority} (dari ${workOrder.createdByName})`,
          tag: `workorder-${workOrder.id}`,
          targetTab: 'workorder',
          requireInteraction: workOrder.priority === 'Urgent',
        },
        actor.key
      );
      res.status(201).json({
        ok: true,
        workOrder,
        waNotification,
        ...foStore.getWorkOrdersSnapshot(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal membuat Work Order.',
      });
    }
  });

  app.patch('/api/workorders/:id/status', requireMenuPermission('workorder'), (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const nextStatus = String(req.body?.status || '').trim() as WorkOrderStatus;
    const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
    const photoDataUrl =
      typeof req.body?.photoDataUrl === 'string'
        ? req.body.photoDataUrl
        : undefined;
    try {
      const updated = foStore.updateWorkOrderStatus(
        String(req.params.id || '').trim(),
        nextStatus,
        note,
        toFoActor(authUser),
        photoDataUrl
      );
      if (!updated) {
        res.status(404).json({ error: 'Work Order tidak ditemukan.' });
        return;
      }
      void foStore.autoSyncToGoogleSheetsIfEnabled();
      void foStore.autoSyncWoSheetsIfEnabled();
      const woActor = toFoActor(authUser);
      if (
        (updated.status === 'in_progress' || updated.status === 'done') &&
        updated.createdByKey &&
        updated.createdByKey !== woActor.key
      ) {
        void dispatchPushToUsers(
          (u, key) =>
            key === updated.createdByKey && u.permissions.includes('workorder'),
          {
            id: `wo-mine:${updated.id}:${updated.status}:${updated.updatedAt}`,
            category: 'work_order',
            severity: updated.status === 'done' ? 'info' : 'warning',
            title:
              updated.status === 'done'
                ? `Work Order Selesai: ${updated.title}`
                : `Work Order Dikerjakan: ${updated.title}`,
            body: `${updated.department} memperbarui status menjadi ${
              updated.status === 'done' ? 'Selesai' : 'Sedang Diproses'
            }${updated.updatedByName ? ` oleh ${updated.updatedByName}` : ''}.`,
            tag: `workorder-${updated.id}`,
            targetTab: 'workorder',
          }
        );
      }
      res.json({ ok: true, workOrder: updated, ...foStore.getWorkOrdersSnapshot() });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memperbarui status Work Order.';
      res.status(msg.startsWith('Akses terbatas:') ? 403 : 400).json({ error: msg });
    }
  });

  app.delete('/api/workorders/:id', requireMenuPermission('workorder'), (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    try {
      const removed = foStore.deleteWorkOrder(
        String(req.params.id || '').trim(),
        toFoActor(authUser)
      );
      if (!removed) {
        res.status(404).json({ error: 'Work Order tidak ditemukan.' });
        return;
      }
      void foStore.autoSyncToGoogleSheetsIfEnabled();
      void foStore.autoSyncWoSheetsIfEnabled();
      res.json({ ok: true, ...foStore.getWorkOrdersSnapshot() });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menghapus Work Order.';
      res.status(msg.startsWith('Akses terbatas:') ? 403 : 400).json({ error: msg });
    }
  });

  // ============================================================================
  // Meal Attendance, QR Code, Ibu Kantin Board & Canteen Feedback API
  // ============================================================================
  const toMealActor = (user: ResolvedSessionUser): MealActorInfo => ({
    userKey: getActorKeyForUser(user),
    displayName: user.name,
    department: user.department || '-',
  });

  const getMealRoles = (user: ResolvedSessionUser) => ({
    isStaff: user.permissions.includes('meal'),
    isCanteen: user.permissions.includes('meal-canteen'),
    isHr: user.permissions.includes('meal-hr'),
  });

  app.get(
    '/api/meal/state',
    requireAnyMenuPermission(['meal', 'meal-canteen', 'meal-hr']),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      res.json(
        mealStore.getSnapshotForActor(toMealActor(authUser), getMealRoles(authUser))
      );
    }
  );

  app.post(
    '/api/meal/scan',
    requireAnyMenuPermission(['meal', 'meal-hr']),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const attendance = mealStore.recordQrScan(
          {
            qrCode: String(req.body?.qrCode || ''),
            sectionId:
              typeof req.body?.sectionId === 'string'
                ? req.body.sectionId
                : undefined,
          },
          actor
        );
        void mealStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          attendance,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        const typedErr = err as Error & { code?: string; statusCode?: number };
        res.status(typedErr.statusCode || 400).json({
          error: typedErr.message || 'Gagal mencatat absensi makan.',
          code: typedErr.code,
        });
      }
    }
  );

  app.post(
    '/api/meal/feedback/submit',
    requireAnyMenuPermission(['meal', 'meal-hr']),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const submission = mealStore.submitFeedback(
          {
            campaignId:
              typeof req.body?.campaignId === 'string'
                ? req.body.campaignId
                : undefined,
            answers: Array.isArray(req.body?.answers) ? req.body.answers : [],
          },
          actor
        );
        void mealStore.autoSyncToGoogleSheetsIfEnabled();
        void dispatchPushToUsers(
          (u) => u.permissions.includes('meal-hr'),
          {
            id: `meal-sub:${submission.id}`,
            category: 'meal_feedback',
            severity: 'info',
            title: `Feedback Kantin dari ${submission.userName}`,
            body: `Departemen ${submission.department} mengirimkan penilaian makan karyawan.`,
            tag: 'meal-sub',
            targetTab: 'meal',
          },
          actor.userKey
        );
        res.status(201).json({
          ok: true,
          submission,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        const typedErr = err as Error & { statusCode?: number };
        res.status(typedErr.statusCode || 400).json({
          error: typedErr.message || 'Gagal mengirim feedback kantin.',
        });
      }
    }
  );

  app.post(
    '/api/meal/hr/qr/regenerate',
    requireMenuPermission('meal-hr'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      const qrConfig = mealStore.regenerateQr(actor);
      void mealStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({
        ok: true,
        qrConfig,
        state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
      });
    }
  );

  app.put(
    '/api/meal/hr/sections',
    requireMenuPermission('meal-hr'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const sections = mealStore.saveSections(
          Array.isArray(req.body?.sections) ? req.body.sections : [],
          actor
        );
        void mealStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          sections,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan pengaturan section makan.',
        });
      }
    }
  );

  app.patch(
    '/api/meal/hr/attendance/:id',
    requireMenuPermission('meal-hr'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const updated = mealStore.updateAttendance(
          String(req.params.id || '').trim(),
          req.body ?? {},
          actor
        );
        if (!updated) {
          res.status(404).json({ error: 'Data absensi makan tidak ditemukan.' });
          return;
        }
        void mealStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          attendance: updated,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui data absensi makan.',
        });
      }
    }
  );

  app.delete(
    '/api/meal/hr/attendance/:id',
    requireMenuPermission('meal-hr'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      const reason =
        typeof req.body?.reason === 'string'
          ? req.body.reason
          : typeof req.query?.reason === 'string'
            ? req.query.reason
            : '';
      try {
        const removed = mealStore.deleteAttendance(
          String(req.params.id || '').trim(),
          reason,
          actor
        );
        if (!removed) {
          res.status(404).json({ error: 'Data absensi makan tidak ditemukan.' });
          return;
        }
        void mealStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghapus data absensi makan.',
        });
      }
    }
  );

  app.post(
    '/api/meal/hr/feedback/questions',
    requireMenuPermission('meal-hr'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const question = mealStore.createFeedbackQuestion(
          {
            prompt: String(req.body?.prompt || ''),
            type: req.body?.type as MealFeedbackQuestionType | undefined,
            required: req.body?.required !== false,
          },
          actor
        );
        void mealStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          question,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menambahkan pertanyaan feedback.',
        });
      }
    }
  );

  app.put(
    '/api/meal/hr/feedback/questions/:id',
    requireMenuPermission('meal-hr'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const question = mealStore.updateFeedbackQuestion(
          String(req.params.id || '').trim(),
          req.body ?? {},
          actor
        );
        if (!question) {
          res.status(404).json({ error: 'Pertanyaan feedback tidak ditemukan.' });
          return;
        }
        void mealStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          question,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal mengubah pertanyaan feedback.',
        });
      }
    }
  );

  app.delete(
    '/api/meal/hr/feedback/questions/:id',
    requireMenuPermission('meal-hr'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      const removed = mealStore.deleteFeedbackQuestion(
        String(req.params.id || '').trim(),
        actor
      );
      if (!removed) {
        res.status(404).json({ error: 'Pertanyaan feedback tidak ditemukan.' });
        return;
      }
      void mealStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({
        ok: true,
        state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
      });
    }
  );

  app.post(
    '/api/meal/hr/feedback/deploy',
    requireMenuPermission('meal-hr'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const campaign = mealStore.deployFeedbackCampaign(
          typeof req.body?.title === 'string' ? req.body.title : undefined,
          actor
        );
        void mealStore.autoSyncToGoogleSheetsIfEnabled();
        void dispatchPushToUsers(
          (u) => u.permissions.includes('meal'),
          {
            id: `meal-campaign:${campaign.id}`,
            category: 'meal_feedback',
            severity: 'info',
            title: `Kuesioner Makan Karyawan: ${campaign.title}`,
            body: 'HR membuka penilaian kantin aktif. Silakan isi survei Anda sekarang.',
            tag: `meal-campaign-${campaign.id}`,
            targetTab: 'meal',
          },
          actor.userKey
        );
        res.status(201).json({
          ok: true,
          campaign,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal men-deploy survei feedback kantin.',
        });
      }
    }
  );

  app.post(
    '/api/meal/hr/feedback/campaigns/:id/close',
    requireMenuPermission('meal-hr'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      const campaign = mealStore.closeFeedbackCampaign(
        String(req.params.id || '').trim(),
        actor
      );
      if (!campaign) {
        res.status(404).json({ error: 'Periode feedback tidak ditemukan.' });
        return;
      }
      void mealStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({
        ok: true,
        campaign,
        state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
      });
    }
  );

  app.put(
    '/api/meal/hr/sheets/config',
    requireAnyMenuPermission(['meal-hr', 'users']),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const sheetsSync = mealStore.updateSheetsSyncConfig(req.body ?? {}, actor);
        void mealStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          sheetsSync,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan konfigurasi Spreadsheet Meal.',
        });
      }
    }
  );

  app.post(
    '/api/meal/hr/sheets/test',
    requireAnyMenuPermission(['meal-hr', 'users']),
    async (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const result = await mealStore.testGoogleSheetsConnection({
          scriptUrl:
            typeof req.body?.scriptUrl === 'string' ? req.body.scriptUrl : undefined,
          scriptSecret:
            typeof req.body?.scriptSecret === 'string'
              ? req.body.scriptSecret
              : undefined,
        });
        res.json({
          ok: true,
          ...result,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menguji koneksi Spreadsheet Meal.',
        });
      }
    }
  );

  app.post(
    '/api/meal/hr/sheets/sync',
    requireAnyMenuPermission(['meal-hr', 'users']),
    async (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const result = await mealStore.syncToGoogleSheetsNow(actor);
        res.json({
          ok: true,
          ...result,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal sinkronisasi ke Spreadsheet Meal.',
        });
      }
    }
  );

  app.post(
    '/api/meal/hr/sheets/pull',
    requireAnyMenuPermission(['meal-hr', 'users']),
    async (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toMealActor(authUser);
      try {
        const result = await mealStore.pullFromGoogleSheets(actor);
        res.json({
          ok: true,
          ...result,
          state: mealStore.getSnapshotForActor(actor, getMealRoles(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memulihkan data dari Spreadsheet Meal.',
        });
      }
    }
  );

  // ============================================================================
  // MOD (Manager on Duty) Checklist, 2-Stage Verification, Report & Sheets Sync
  // ============================================================================
  const toModActor = (user: ResolvedSessionUser): ModActorInfo => ({
    userKey: getActorKeyForUser(user),
    displayName: user.name,
    department: user.department || '-',
  });

  const canManageMod = (user: ResolvedSessionUser): boolean =>
    user.permissions.includes('mod-settings');

  const getAssignableModUsers = () =>
    usersStore
      .listUsers()
      .filter(
        (u) =>
          u.isActive &&
          (u.isOwner ||
            u.permissions.includes('mod') ||
            u.permissions.includes('mod-settings'))
      )
      .map((u) => ({
        userKey: getActorKeyForUser(u),
        displayName: u.displayName,
        department: u.department || '-',
      }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));

  const buildModSnapshot = (
    dateParam: string | undefined,
    canManageSettings: boolean
  ) => ({
    ...modStore.getSnapshot(dateParam, canManageSettings),
    assignableUsers: canManageSettings ? getAssignableModUsers() : [],
  });

  app.get(
    '/api/mod/state',
    requireAnyMenuPermission(['mod', 'mod-settings']),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const dateParam = typeof req.query?.date === 'string' ? req.query.date : undefined;
      res.json(buildModSnapshot(dateParam, canManageMod(authUser)));
    }
  );

  app.post(
    '/api/mod/verify-qr',
    requireAnyMenuPermission(['mod', 'mod-settings']),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subSectionId = String(req.body?.subSectionId || '').trim();
        const qrCode = String(req.body?.qrCode || '').trim();
        const reportDate =
          typeof req.body?.reportDate === 'string' ? req.body.reportDate : undefined;
        const result = modStore.verifyQrCode(subSectionId, qrCode, actor, reportDate);
        res.json({ ok: true, ...result });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memverifikasi QR Code area MOD.',
        });
      }
    }
  );

  app.post(
    '/api/mod/verify-capture',
    requireAnyMenuPermission(['mod', 'mod-settings']),
    async (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subSectionId = String(req.body?.subSectionId || '').trim();
        const reportDate =
          typeof req.body?.reportDate === 'string' ? req.body.reportDate : undefined;
        const imageBase64 =
          typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
        const mimeType =
          typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/jpeg';

        const target = modStore.getTarget(subSectionId);
        const subTpl = modStore.getSubSection(subSectionId);
        if (!target || !subTpl) {
          res.status(404).json({ error: 'Sub-section MOD tidak ditemukan.' });
          return;
        }
        if (target.verificationType === 'qr') {
          res.status(400).json({
            error: 'Sub-section ini menggunakan verifikasi scan QR Code.',
          });
          return;
        }
        if (target.verificationType === 'none') {
          res.status(400).json({
            error: 'Sub-section ini tidak memerlukan verifikasi kamera.',
          });
          return;
        }

        modStore.assertChecklistExecutionAllowed(subSectionId, reportDate, actor);

        const apiKey = (process.env.GEMINI_API_KEY || '').trim();
        const check = await verifyModCaptureWithGemini({
          apiKey,
          imageBase64,
          mimeType,
          verificationType: target.verificationType,
          subSectionTitle: `${subTpl.no}. ${subTpl.title}`,
          targetLabel: target.targetLabel,
          targetDescription: target.targetDescription,
          expectedCode: target.expectedCode,
          referenceImageUrl: target.referenceImageUrl,
        });

        if (!check.verified) {
          res.json({
            ok: false,
            verified: false,
            confidence: check.confidence,
            detectedSummary: check.detectedSummary,
            reason: check.reason,
            model: check.model,
          });
          return;
        }

        const receipt = modStore.issuePendingVerification(
          actor,
          subSectionId,
          target.verificationType,
          `${check.detectedSummary} (${check.confidence}%)`
        );

        res.json({
          ok: true,
          verified: true,
          confidence: check.confidence,
          detectedSummary: check.detectedSummary,
          reason: check.reason,
          model: check.model,
          verificationToken: receipt.verificationToken,
          verifiedAt: receipt.verifiedAt,
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memverifikasi objek kamera MOD.';
        res.status(400).json({ error: msg });
      }
    }
  );

  app.post(
    '/api/mod/subsections/:subId/submit',
    requireAnyMenuPermission(['mod', 'mod-settings']),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subId = decodeURIComponent(String(req.params.subId || '').trim());
        const reportDate =
          typeof req.body?.reportDate === 'string' ? req.body.reportDate : undefined;
        const verificationToken =
          typeof req.body?.verificationToken === 'string'
            ? req.body.verificationToken
            : '';
        const answers = (req.body?.answers || {}) as Record<string, ModAnswerEntry>;

        const submission = modStore.submitSubSection(
          subId,
          { reportDate, verificationToken, answers },
          actor
        );
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        void dispatchPushToUsers(
          (u) => u.isOwner || u.permissions.includes('mod-settings'),
          {
            id: `mod-sub:${submission.id}:${submission.submittedAt}`,
            category: 'mod_report',
            severity: 'info',
            title: `Laporan MOD #${submission.subNo} Dikirim`,
            body: `${submission.staffName} (${submission.staffDepartment}) menyelesaikan inspeksi pukul ${submission.submittedTimeWita} WITA.`,
            tag: 'mod-report',
            targetTab: 'mod',
          },
          actor.userKey
        );
        res.status(201).json({
          ok: true,
          submission,
          state: buildModSnapshot(submission.reportDate, canManageMod(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan inspeksi MOD.',
        });
      }
    }
  );

  app.delete(
    '/api/mod/submissions/:id',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const id = decodeURIComponent(String(req.params.id || '').trim());
        const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
        const dateParam = typeof req.query?.date === 'string' ? req.query.date : undefined;
        modStore.deleteSubmission(id, reason, actor);
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          state: buildModSnapshot(dateParam, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghapus data MOD.',
        });
      }
    }
  );

  app.put(
    '/api/mod/settings/targets/:subId',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subId = decodeURIComponent(String(req.params.subId || '').trim());
        const body = req.body || {};
        const target = modStore.updateTargetConfig(
          subId,
          {
            verificationType: body.verificationType as ModVerificationType | undefined,
            targetLabel:
              typeof body.targetLabel === 'string' ? body.targetLabel : undefined,
            targetDescription:
              typeof body.targetDescription === 'string'
                ? body.targetDescription
                : undefined,
            expectedCode:
              typeof body.expectedCode === 'string' ? body.expectedCode : undefined,
            activeDayOffset:
              body.activeDayOffset !== undefined ? Number(body.activeDayOffset) : undefined,
            activeStartTime:
              typeof body.activeStartTime === 'string' ? body.activeStartTime : undefined,
            activeEndTime:
              typeof body.activeEndTime === 'string' ? body.activeEndTime : undefined,
            referenceImageUrl:
              typeof body.referenceImageUrl === 'string'
                ? body.referenceImageUrl
                : undefined,
            referenceImageFileId:
              typeof body.referenceImageFileId === 'string'
                ? body.referenceImageFileId
                : undefined,
            referenceImageFileName:
              typeof body.referenceImageFileName === 'string'
                ? body.referenceImageFileName
                : undefined,
            clearReferenceImage: Boolean(body.clearReferenceImage),
          },
          actor
        );
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          target,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui target verifikasi MOD.',
        });
      }
    }
  );

  app.put(
    '/api/mod/settings/schedule',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const date = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
        const assignedUserKey =
          typeof req.body?.assignedUserKey === 'string'
            ? req.body.assignedUserKey.trim()
            : '';
        const assignable = getAssignableModUsers().find(
          (u) => u.userKey.toLowerCase() === assignedUserKey.toLowerCase()
        );
        const schedule = modStore.upsertSchedule(
          {
            date,
            assignedUserKey: assignable?.userKey || assignedUserKey,
            assignedUserName:
              assignable?.displayName ||
              (typeof req.body?.assignedUserName === 'string'
                ? req.body.assignedUserName.trim()
                : ''),
            assignedDepartment:
              assignable?.department ||
              (typeof req.body?.assignedDepartment === 'string'
                ? req.body.assignedDepartment.trim()
                : '-'),
          },
          actor
        );
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          schedule,
          state: buildModSnapshot(date, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Gagal menyimpan jadwal MOD.',
        });
      }
    }
  );

  app.delete(
    '/api/mod/settings/schedule/:date',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const date = decodeURIComponent(String(req.params.date || '').trim());
        const dateParam = typeof req.query?.date === 'string' ? req.query.date : undefined;
        modStore.deleteSchedule(date, actor);
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          state: buildModSnapshot(dateParam, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Gagal menghapus jadwal MOD.',
        });
      }
    }
  );

  app.post(
    '/api/mod/settings/targets/:subId/qr',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subId = decodeURIComponent(String(req.params.subId || '').trim());
        const target = modStore.regenerateTargetQr(subId, actor);
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          target,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal membuat QR Code acak MOD.',
        });
      }
    }
  );

  // Admin MOD Template CRUD: Sections, Sub-Sections, Questions
  app.post(
    '/api/mod/settings/sections',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const title = typeof req.body?.title === 'string' ? req.body.title : '';
        const section = modStore.createSection({ title }, actor);
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          section,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menambahkan Section MOD.',
        });
      }
    }
  );

  app.put(
    '/api/mod/settings/sections/:sectionId',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const sectionId = decodeURIComponent(String(req.params.sectionId || '').trim());
        const section = modStore.updateSection(
          sectionId,
          {
            title: typeof req.body?.title === 'string' ? req.body.title : undefined,
            direction:
              req.body?.direction === 'up' || req.body?.direction === 'down'
                ? req.body.direction
                : undefined,
          },
          actor
        );
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          section,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui Section MOD.',
        });
      }
    }
  );

  app.delete(
    '/api/mod/settings/sections/:sectionId',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const sectionId = decodeURIComponent(String(req.params.sectionId || '').trim());
        const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
        modStore.deleteSection(sectionId, reason, actor);
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghapus Section MOD.',
        });
      }
    }
  );

  app.post(
    '/api/mod/settings/sections/:sectionId/subsections',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const sectionId = decodeURIComponent(String(req.params.sectionId || '').trim());
        const body = req.body || {};
        const subSection = modStore.createSubSection(
          sectionId,
          {
            no: body.no !== undefined ? Number(body.no) : undefined,
            title: typeof body.title === 'string' ? body.title : '',
            pdfTitle: typeof body.pdfTitle === 'string' ? body.pdfTitle : undefined,
            instruction:
              typeof body.instruction === 'string' ? body.instruction : undefined,
            verificationType: body.verificationType as ModVerificationType | undefined,
            targetLabel:
              typeof body.targetLabel === 'string' ? body.targetLabel : undefined,
            targetDescription:
              typeof body.targetDescription === 'string'
                ? body.targetDescription
                : undefined,
            expectedCode:
              typeof body.expectedCode === 'string' ? body.expectedCode : undefined,
            initialQuestionLabel:
              typeof body.initialQuestionLabel === 'string'
                ? body.initialQuestionLabel
                : undefined,
            initialQuestionType: body.initialQuestionType as ModQuestionType | undefined,
            initialQuestionRequired:
              typeof body.initialQuestionRequired === 'boolean'
                ? body.initialQuestionRequired
                : undefined,
          },
          actor
        );
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          subSection,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menambahkan Sub-Section MOD.',
        });
      }
    }
  );

  app.put(
    '/api/mod/settings/subsections/:subId',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subId = decodeURIComponent(String(req.params.subId || '').trim());
        const body = req.body || {};
        const subSection = modStore.updateSubSection(
          subId,
          {
            sectionId: typeof body.sectionId === 'string' ? body.sectionId : undefined,
            no: body.no !== undefined ? Number(body.no) : undefined,
            title: typeof body.title === 'string' ? body.title : undefined,
            pdfTitle: typeof body.pdfTitle === 'string' ? body.pdfTitle : undefined,
            instruction:
              typeof body.instruction === 'string' ? body.instruction : undefined,
          },
          actor
        );
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          subSection,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui Sub-Section MOD.',
        });
      }
    }
  );

  app.delete(
    '/api/mod/settings/subsections/:subId',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subId = decodeURIComponent(String(req.params.subId || '').trim());
        const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
        modStore.deleteSubSection(subId, reason, actor);
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghapus Sub-Section MOD.',
        });
      }
    }
  );

  app.post(
    '/api/mod/settings/subsections/:subId/questions',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subId = decodeURIComponent(String(req.params.subId || '').trim());
        const body = req.body || {};
        const question = modStore.createQuestion(
          subId,
          {
            label: typeof body.label === 'string' ? body.label : '',
            type: body.type as ModQuestionType | undefined,
            maxSizeMb:
              body.maxSizeMb !== undefined ? Number(body.maxSizeMb) : undefined,
            required:
              typeof body.required === 'boolean' ? body.required : undefined,
            photoConditionMode:
              typeof body.photoConditionMode === 'string'
                ? (body.photoConditionMode as ModPhotoConditionMode)
                : undefined,
            photoDependsOnQuestionId:
              typeof body.photoDependsOnQuestionId === 'string'
                ? body.photoDependsOnQuestionId
                : undefined,
          },
          actor
        );
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          question,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menambahkan pertanyaan MOD.',
        });
      }
    }
  );

  app.put(
    '/api/mod/settings/subsections/:subId/questions/:questionId',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subId = decodeURIComponent(String(req.params.subId || '').trim());
        const questionId = decodeURIComponent(
          String(req.params.questionId || '').trim()
        );
        const body = req.body || {};
        const question = modStore.updateQuestion(
          subId,
          questionId,
          {
            label: typeof body.label === 'string' ? body.label : undefined,
            type: body.type as ModQuestionType | undefined,
            maxSizeMb:
              body.maxSizeMb !== undefined ? Number(body.maxSizeMb) : undefined,
            required:
              typeof body.required === 'boolean' ? body.required : undefined,
            photoConditionMode:
              typeof body.photoConditionMode === 'string'
                ? (body.photoConditionMode as ModPhotoConditionMode)
                : undefined,
            photoDependsOnQuestionId:
              typeof body.photoDependsOnQuestionId === 'string'
                ? body.photoDependsOnQuestionId
                : undefined,
          },
          actor
        );
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          question,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui pertanyaan MOD.',
        });
      }
    }
  );

  app.post(
    '/api/mod/settings/subsections/:subId/questions/:questionId/move',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subId = decodeURIComponent(String(req.params.subId || '').trim());
        const questionId = decodeURIComponent(
          String(req.params.questionId || '').trim()
        );
        const direction = req.body?.direction === 'down' ? 'down' : 'up';
        const questions = modStore.moveQuestion(subId, questionId, direction, actor);
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          questions,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memindahkan urutan pertanyaan MOD.',
        });
      }
    }
  );

  app.delete(
    '/api/mod/settings/subsections/:subId/questions/:questionId',
    requireMenuPermission('mod-settings'),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const subId = decodeURIComponent(String(req.params.subId || '').trim());
        const questionId = decodeURIComponent(
          String(req.params.questionId || '').trim()
        );
        const reason =
          typeof req.body?.reason === 'string' ? req.body.reason : undefined;
        modStore.deleteQuestion(subId, questionId, reason, actor);
        void modStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghapus pertanyaan MOD.',
        });
      }
    }
  );

  app.put(
    '/api/mod/settings/sheets/config',
    requireAnyMenuPermission(['mod-settings', 'users']),
    (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const sheetsSync = modStore.updateSheetsSyncConfig(
          {
            enabled:
              typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined,
            scriptUrl:
              typeof req.body?.scriptUrl === 'string' ? req.body.scriptUrl : undefined,
            scriptSecret:
              typeof req.body?.scriptSecret === 'string'
                ? req.body.scriptSecret
                : undefined,
            clearSecret: Boolean(req.body?.clearSecret),
          },
          actor
        );
        res.json({
          ok: true,
          sheetsSync,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan konfigurasi Spreadsheet MOD.',
        });
      }
    }
  );

  app.post(
    '/api/mod/settings/sheets/test',
    requireAnyMenuPermission(['mod-settings', 'users']),
    async (req, res) => {
      try {
        const result = await modStore.testGoogleSheetsConnection({
          scriptUrl:
            typeof req.body?.scriptUrl === 'string' ? req.body.scriptUrl : undefined,
          scriptSecret:
            typeof req.body?.scriptSecret === 'string'
              ? req.body.scriptSecret
              : undefined,
        });
        res.json({
          ok: true,
          ...result,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menguji koneksi Spreadsheet MOD.',
        });
      }
    }
  );

  app.post(
    '/api/mod/settings/sheets/sync',
    requireAnyMenuPermission(['mod-settings', 'users']),
    async (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const result = await modStore.syncToGoogleSheetsNow(actor);
        res.json({
          ok: true,
          ...result,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal sinkronisasi ke Spreadsheet MOD.',
        });
      }
    }
  );

  app.post(
    '/api/mod/settings/sheets/pull',
    requireAnyMenuPermission(['mod-settings', 'users']),
    async (req, res) => {
      const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
      const actor = toModActor(authUser);
      try {
        const result = await modStore.pullFromGoogleSheets(actor);
        res.json({
          ok: true,
          ...result,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memulihkan data dari Spreadsheet MOD.',
        });
      }
    }
  );

  // ============================================================================
  // Housekeeping Public Area (HK -> PA) API (Shifts, Partial Submit, Leader Approval, Settings)
  // ============================================================================
  const toHkActor = (user: ResolvedSessionUser): HkActorInfo => ({
    userKey: getActorKeyForUser(user),
    displayName: user.name,
    department: user.department || 'Housekeeping',
  });

  const hkAnyGuard = requireAnyMenuPermission([
    'hk-pa',
    'hk-leader',
    'hk-room',
    'hk-room-leader',
    'hk-settings',
  ]);

  const hkPaGuard = requireAnyMenuPermission([
    'hk-pa',
    'hk-leader',
    'hk-settings',
  ]);

  const hkRoomGuard = requireAnyMenuPermission([
    'hk-room',
    'hk-room-leader',
    'hk-settings',
  ]);

  const canManageHkSettings = (user: ResolvedSessionUser): boolean =>
    Boolean(user.isOwner || user.permissions.includes('hk-settings'));

  const canAccessHkPa = (user: ResolvedSessionUser): boolean =>
    Boolean(
      user.isOwner ||
        user.permissions.includes('hk-pa') ||
        user.permissions.includes('hk-leader') ||
        user.permissions.includes('hk-settings')
    );

  const canAccessHkRoom = (user: ResolvedSessionUser): boolean =>
    Boolean(
      user.isOwner ||
        user.permissions.includes('hk-room') ||
        user.permissions.includes('hk-room-leader') ||
        user.permissions.includes('hk-settings')
    );

  const getScopedHkSnapshot = (
    user: ResolvedSessionUser,
    dateParam?: string,
    rangeOpts?: { startDate?: string; endDate?: string }
  ) =>
    hkStore.getSnapshot(dateParam, canManageHkSettings(user), {
      ...rangeOpts,
      includePa: canAccessHkPa(user),
      includeRoom: canAccessHkRoom(user),
    });

  app.get('/api/hk/state', hkAnyGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    const dateParam =
      typeof req.query?.date === 'string' ? req.query.date : undefined;
    const startDateParam =
      typeof req.query?.startDate === 'string' ? req.query.startDate : undefined;
    const endDateParam =
      typeof req.query?.endDate === 'string' ? req.query.endDate : undefined;
    res.json(
      getScopedHkSnapshot(authUser, dateParam, {
        startDate: startDateParam,
        endDate: endDateParam,
      })
    );
  });

  app.post(
    '/api/hk/pa/areas/:areaId/submit',
    hkPaGuard,
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      const actor = toHkActor(authUser);
      try {
        const areaId = decodeURIComponent(
          String(req.params.areaId || '').trim()
        );
        const canBypassCutoff =
          authUser.isOwner || authUser.permissions.includes('hk-leader');
        const result = hkStore.submitAreaChecklist(
          areaId,
          req.body ?? {},
          actor,
          { canBypassCutoff }
        );
        const isPendingApproval =
          result.shiftSummary.status === 'pending_approval';
        void dispatchPushToUsers(
          (u) => u.isOwner || u.permissions.includes('hk-leader'),
          {
            id: `hk-sub:${result.submission.id}:${result.submission.submittedAt}`,
            category: 'hk_pa',
            severity: isPendingApproval ? 'urgent' : 'info',
            title: isPendingApproval
              ? `HK PA Lengkap · ${result.shiftSummary.shiftLabel}`
              : `HK PA ${result.shiftSummary.shiftShortLabel}: ${result.submission.areaTitleSnapshot}`,
            body: isPendingApproval
              ? `Semua area (${result.shiftSummary.submittedCount}/${result.shiftSummary.totalAreas}) tanggal ${result.submission.reportDate} telah disubmit. WA Approval dikirim otomatis pukul ${result.shiftSummary.cutoffTimeWita}.`
              : `${result.submission.staffName} (${result.submission.staffDepartment}) submit ${result.submission.areaTitleSnapshot} pukul ${result.submission.submittedTimeWita} (${result.shiftSummary.submittedCount}/${result.shiftSummary.totalAreas} area).`,
            tag: `hk-pa-${result.submission.reportDate}-${result.submission.shift}`,
            targetTab: 'hk',
            targetSubTab: 'leader',
            requireInteraction: isPendingApproval,
          },
          actor.userKey
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          submission: result.submission,
          shiftSummary: result.shiftSummary,
          state: getScopedHkSnapshot(authUser, result.submission.reportDate),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan checklist HK PA.',
        });
      }
    }
  );

  app.delete('/api/hk/pa/submissions/:id', hkPaGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    const actor = toHkActor(authUser);
    const canOverride =
      authUser.isOwner ||
      authUser.permissions.includes('hk-leader') ||
      authUser.permissions.includes('hk-settings');
    try {
      const id = decodeURIComponent(String(req.params.id || '').trim());
      const dateParam =
        typeof req.query?.date === 'string' ? req.query.date : undefined;
      const reason =
        typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const { removed } = hkStore.deleteAreaSubmission(id, {
        actor,
        canOverride,
        reason,
      });
      void hkStore
        .syncDeletionToSheetsIfEnabled(removed.id)
        .then(() => hkStore.autoSyncToGoogleSheetsIfEnabled());
      res.json({
        ok: true,
        state: getScopedHkSnapshot(authUser, dateParam || removed.reportDate),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menghapus submission HK PA.',
      });
    }
  });

  app.post(
    '/api/hk/pa/approve',
    requireMenuPermission('hk-leader'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      const actor = toHkActor(authUser);
      try {
        const reportDate = String(req.body?.reportDate || '').trim();
        const targetDate =
          typeof req.body?.targetDate === 'string'
            ? req.body.targetDate.trim()
            : undefined;
        const shift = req.body?.shift;
        const leaderNote =
          typeof req.body?.leaderNote === 'string'
            ? req.body.leaderNote
            : undefined;
        const result = hkStore.approveShift(
          reportDate,
          shift,
          actor,
          leaderNote,
          targetDate
        );
        void dispatchPushToUsers(
          (u) => u.permissions.includes('hk-pa'),
          {
            id: `hk-app:${result.approval.id}:${result.approval.approvedAt}`,
            category: 'hk_pa',
            severity: 'info',
            title: `HK PA ${result.shiftSummary.shiftLabel} Approved`,
            body: `Laporan PA tanggal ${result.approval.reportDate} telah di-Approve (Done) oleh ${result.approval.approvedByName} pukul ${result.approval.approvedTimeWita}.`,
            tag: `hk-app-${result.approval.id}`,
            targetTab: 'hk',
            targetSubTab: 'report',
          },
          actor.userKey
        );
        if (result.deletedOldIds.length > 0) {
          void Promise.allSettled(
            result.deletedOldIds.map((oldId) =>
              hkStore.syncDeletionToSheetsIfEnabled(oldId)
            )
          ).then(() => hkStore.autoSyncToGoogleSheetsIfEnabled());
        } else {
          void hkStore.autoSyncToGoogleSheetsIfEnabled();
        }
        res.json({
          ok: true,
          approval: result.approval,
          shiftSummary: result.shiftSummary,
          movedCount: result.movedCount,
          skippedCount: result.skippedCount,
          state: getScopedHkSnapshot(authUser, result.approval.reportDate),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal melakukan approval laporan HK PA.',
        });
      }
    }
  );

  app.post(
    '/api/hk/pa/move-date',
    requireMenuPermission('hk-leader'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      const actor = toHkActor(authUser);
      try {
        const sourceDate = String(req.body?.sourceDate || '').trim();
        const targetDate = String(req.body?.targetDate || '').trim();
        const shift = req.body?.shift;
        const targetShift = req.body?.targetShift;
        const submissionIds = Array.isArray(req.body?.submissionIds)
          ? req.body.submissionIds.map((id: unknown) => String(id || '').trim()).filter(Boolean)
          : undefined;
        const reason =
          typeof req.body?.reason === 'string' ? req.body.reason : undefined;
        const result = hkStore.moveShiftDate({
          sourceDate,
          targetDate,
          shift,
          targetShift,
          submissionIds,
          actor,
          reason,
        });
        if (result.deletedOldIds.length > 0) {
          void Promise.allSettled(
            result.deletedOldIds.map((oldId) =>
              hkStore.syncDeletionToSheetsIfEnabled(oldId)
            )
          ).then(() => hkStore.autoSyncToGoogleSheetsIfEnabled());
        } else {
          void hkStore.autoSyncToGoogleSheetsIfEnabled();
        }
        const focusDate =
          typeof req.body?.focusDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.focusDate.trim())
            ? req.body.focusDate.trim()
            : result.targetSummary.reportDate;
        res.json({
          ok: true,
          movedCount: result.movedCount,
          skippedCount: result.skippedCount,
          movedApproval: result.movedApproval,
          sourceSummary: result.sourceSummary,
          targetSummary: result.targetSummary,
          state: getScopedHkSnapshot(authUser, focusDate),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memindahkan tanggal section HK PA.',
        });
      }
    }
  );

  app.post(
    '/api/hk/pa/reopen',
    requireMenuPermission('hk-leader'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      const actor = toHkActor(authUser);
      try {
        const reportDate = String(req.body?.reportDate || '').trim();
        const shift = req.body?.shift;
        const reason =
          typeof req.body?.reason === 'string' ? req.body.reason : undefined;
        const result = hkStore.reopenShift(reportDate, shift, actor, reason);
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          shiftSummary: result.shiftSummary,
          state: getScopedHkSnapshot(authUser, result.shiftSummary.reportDate),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal membuka kembali status approval HK PA.',
        });
      }
    }
  );

  app.get('/api/hk/photos/:photoId', hkAnyGuard, async (req, res) => {
    const photoId = decodeURIComponent(
      String(req.params.photoId || '').trim()
    );
    if (!hkStore.hasPhoto(photoId)) {
      res.status(404).json({ error: 'Foto bukti HK PA tidak ditemukan.' });
      return;
    }
    const bytes = hkStore.readDiskPhoto(photoId);
    if (bytes) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.send(Buffer.from(bytes));
      return;
    }
    const meta = hkStore.findPhotoMeta(photoId);
    const driveId = meta?.driveFileId
      ? meta.driveFileId
      : meta?.driveUrl
        ? (meta.driveUrl.match(/\/d\/([a-zA-Z0-9_-]{10,120})|[?&]id=([a-zA-Z0-9_-]{10,120})/)?.[1] ||
           meta.driveUrl.match(/\/d\/([a-zA-Z0-9_-]{10,120})|[?&]id=([a-zA-Z0-9_-]{10,120})/)?.[2] ||
           '')
        : '';
    if (driveId) {
      try {
        const proxyReq = new Request(
          `https://local.invalid/api/signage/gdrive-media/${encodeURIComponent(driveId)}?type=image`,
          { method: 'GET' }
        );
        const proxyRes = await proxyGoogleDriveMedia(proxyReq, driveId);
        if (proxyRes.ok && proxyRes.body) {
          const buf = Buffer.from(await proxyRes.arrayBuffer());
          res.setHeader(
            'Content-Type',
            proxyRes.headers.get('content-type') || 'image/jpeg'
          );
          res.setHeader('Cache-Control', 'private, max-age=3600');
          res.send(buf);
          return;
        }
      } catch {
        // Fall through to 404
      }
    }
    res.status(404).json({ error: 'Berkas foto bukti tidak ditemukan.' });
  });

  // --------------------------------------------------------------------------
  // HK Room Inspection Routes
  // --------------------------------------------------------------------------
  app.post('/api/hk/room/submit', hkRoomGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    const actor = toHkActor(authUser);
    try {
      const result = hkStore.submitRoomInspection(req.body ?? {}, actor);
      void dispatchPushToUsers(
        (u) => u.isOwner || u.permissions.includes('hk-room-leader'),
        {
          id: `hk-ri:${result.inspection.id}:${result.inspection.submittedAt}`,
          category: 'hk_pa',
          severity: result.inspection.noCount > 0 ? 'urgent' : 'info',
          title: `Room Inspection · Kamar ${result.inspection.roomNumber}`,
          body: `${result.inspection.checkedByName} submit inspeksi kamar ${result.inspection.roomNumber} (✓ ${result.inspection.yesCount} · No ${result.inspection.noCount} · ${result.inspection.submittedTimeWita}). Menunggu approval HK Room Leader.`,
          tag: `hk-ri-${result.inspection.id}`,
          targetTab: 'hk',
          targetSubTab: 'room',
          requireInteraction: result.inspection.noCount > 0,
        },
        actor.userKey
      );
      void hkStore.autoSyncToGoogleSheetsIfEnabled();
      void sendApprovalEmailForTarget({
        type: 'hk_room',
        targetId: result.inspection.id,
        badge: 'HK Room Inspection Approval',
        title: `Room Inspection · Kamar ${result.inspection.roomNumber}`,
        summary: `Room Inspection Kamar ${result.inspection.roomNumber} (${result.inspection.reportDate} · Yes ${result.inspection.yesCount} · No ${result.inspection.noCount})`,
        subject: `[Aston Inn] Approval Room Inspection Kamar ${result.inspection.roomNumber} · ${result.inspection.reportDate}`,
        rows: [
          { label: 'Nomor Kamar', value: String(result.inspection.roomNumber) },
          { label: 'Tanggal', value: result.inspection.reportDate },
          { label: 'Diperiksa Oleh', value: `${result.inspection.checkedByName} (${result.inspection.submittedTimeWita})` },
          { label: 'Ringkasan', value: `Yes ${result.inspection.yesCount} · No ${result.inspection.noCount}` },
        ],
        captureBlock: buildHkRoomCaptureBlock(result.inspection),
        note: 'Silakan tinjau ringkasan di atas lalu pilih Approve atau Unapprove.',
        matcher: matchesWaRuleRecipient(
          'hk_room',
          (u) => u.isOwner || u.permissions.includes('hk-room-leader')
        ),
      });

      // Auto-create Engineering Work Order for every item with status "no"
      const noItems = (result.inspection.orderedItems || []).filter(
        (it) => it.status === 'no'
      );
      let createdWorkOrdersCount = 0;
      if (noItems.length > 0) {
        const photoDataUrlById = new Map<string, string>();
        for (const ph of result.photosToSave) {
          const url = `data:${ph.mimeType};base64,${ph.base64}`;
          if (url.length <= 360_000) {
            photoDataUrlById.set(ph.photoId, url);
          }
        }
        const depts = foStore.getPublicSettings().departments || [];
        const engDept =
          depts.find((d) => /\b(eng|engineering|maintenance)\b/i.test(d)) ||
          'Engineering';
        const woActor = toFoActor(authUser);
        const engAdmins = usersStore
          .findDepartmentAdmins(engDept)
          .filter((a) => Boolean(a.whatsappNumber))
          .map((a) => ({
            displayName: a.displayName,
            whatsappNumber: a.whatsappNumber!,
          }));
        const portalUrl = resolveRequestOrigin(req);
        const envFallback = {
          fonnteToken: process.env.FONNTE_TOKEN,
          webhookUrl: process.env.WA_GATEWAY_URL,
          webhookToken: process.env.WA_GATEWAY_TOKEN,
        };
        const waGateway = foStore.getWaGatewayConfig();

        for (const item of noItems) {
          try {
            const firstPhotoId = item.photos?.[0]?.photoId;
            const photoDataUrl = firstPhotoId
              ? photoDataUrlById.get(firstPhotoId)
              : undefined;
            const createdWo = foStore.createWorkOrder(
              {
                roomNumber: result.inspection.roomNumber,
                title: `[HK Room ${result.inspection.roomNumber}] ${item.questionLabelSnapshot}`.slice(0, 120),
                detail: `${item.sectionTitleSnapshot} — ${item.questionLabelSnapshot}: ${item.remark || 'Perlu pengecekan Engineering'}`,
                category: engDept,
                department: engDept,
                priority: 'High',
                photoDataUrl,
              },
              woActor
            );
            createdWorkOrdersCount += 1;
            void dispatchWorkOrderWhatsApp({
              workOrder: createdWo,
              admins: engAdmins,
              gateway: waGateway,
              envFallback,
              portalUrl,
            }).then((waDispatch) => {
              foStore.attachWorkOrderWaDispatch(createdWo.id, waDispatch, woActor);
            }).catch(() => {});
            void dispatchPushToUsers(
              (u) =>
                u.permissions.includes('workorder') &&
                (u.isOwner || doesDepartmentMatch(u.department, createdWo.department)),
              {
                id: `wo:${createdWo.id}:${createdWo.status}:${createdWo.updatedAt}`,
                category: 'work_order',
                severity: 'urgent',
                title: `WO Otomatis HK Kamar ${createdWo.roomNumber}`,
                body: `${item.questionLabelSnapshot} — ${item.remark || 'Status NO'}`,
                tag: `workorder-${createdWo.id}`,
                targetTab: 'workorder',
                requireInteraction: true,
              },
              actor.userKey
            );
          } catch (woErr) {
            console.error('[HK Room -> Auto WO] Gagal membuat WO:', woErr);
          }
        }
        if (createdWorkOrdersCount > 0) {
          void foStore.autoSyncWoSheetsIfEnabled();
        }
      }

      res.status(201).json({
        ok: true,
        inspection: result.inspection,
        createdWorkOrdersCount,
        state: getScopedHkSnapshot(authUser, result.inspection.reportDate),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan Room Inspection.',
      });
    }
  });

  app.post(
    '/api/hk/room/:id/approve',
    requireMenuPermission('hk-room-leader'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      const actor = toHkActor(authUser);
      try {
        const id = decodeURIComponent(String(req.params.id || '').trim());
        const inspection = hkStore.approveRoomInspection(
          id,
          actor,
          typeof req.body?.leaderNote === 'string'
            ? req.body.leaderNote
            : undefined
        );
        void dispatchPushToUsers(
          (u) => u.permissions.includes('hk-room'),
          {
            id: `hk-ri-app:${inspection.id}:${inspection.approvedAt || ''}`,
            category: 'hk_pa',
            severity: 'info',
            title: `Room Inspection Kamar ${inspection.roomNumber} Approved`,
            body: `Inspeksi kamar ${inspection.roomNumber} telah di-Approve oleh ${inspection.approvedByName || actor.displayName} pukul ${inspection.approvedTimeWita || ''}.`,
            tag: `hk-ri-app-${inspection.id}`,
            targetTab: 'hk',
            targetSubTab: 'room',
          },
          actor.userKey
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          inspection,
          state: getScopedHkSnapshot(authUser, inspection.reportDate),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyetujui Room Inspection.',
        });
      }
    }
  );

  app.post(
    '/api/hk/room/:id/reopen',
    requireMenuPermission('hk-room-leader'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      const actor = toHkActor(authUser);
      try {
        const id = decodeURIComponent(String(req.params.id || '').trim());
        const inspection = hkStore.reopenRoomInspection(
          id,
          actor,
          typeof req.body?.reason === 'string' ? req.body.reason : undefined
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          inspection,
          state: getScopedHkSnapshot(authUser, inspection.reportDate),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal membuka kembali Room Inspection.',
        });
      }
    }
  );

  app.delete('/api/hk/room/:id', hkRoomGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    const actor = toHkActor(authUser);
    const canOverride =
      authUser.isOwner ||
      authUser.permissions.includes('hk-room-leader') ||
      authUser.permissions.includes('hk-settings');
    try {
      const id = decodeURIComponent(String(req.params.id || '').trim());
      const reason =
        typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const { removed } = hkStore.deleteRoomInspection(id, {
        actor,
        canOverride,
        reason,
      });
      void hkStore
        .syncRoomDeletionToSheetsIfEnabled(removed.id)
        .then(() => hkStore.autoSyncToGoogleSheetsIfEnabled());
      res.json({
        ok: true,
        state: getScopedHkSnapshot(authUser, removed.reportDate),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menghapus Room Inspection.',
      });
    }
  });

  app.post(
    '/api/hk/settings/room/sections',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const section = hkStore.createRoomSection(
          req.body ?? {},
          toHkActor(authUser)
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          section,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menambah kategori Room Inspection.',
        });
      }
    }
  );

  app.put(
    '/api/hk/settings/room/sections/:sectionId',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const sectionId = decodeURIComponent(
          String(req.params.sectionId || '').trim()
        );
        const section = hkStore.updateRoomSection(
          sectionId,
          req.body ?? {},
          toHkActor(authUser)
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          section,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui kategori Room Inspection.',
        });
      }
    }
  );

  app.delete(
    '/api/hk/settings/room/sections/:sectionId',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const sectionId = decodeURIComponent(
          String(req.params.sectionId || '').trim()
        );
        hkStore.deleteRoomSection(sectionId, toHkActor(authUser));
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghapus kategori Room Inspection.',
        });
      }
    }
  );

  app.post(
    '/api/hk/settings/room/sections/:sectionId/questions',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const sectionId = decodeURIComponent(
          String(req.params.sectionId || '').trim()
        );
        const question = hkStore.createRoomQuestion(
          sectionId,
          req.body ?? {},
          toHkActor(authUser)
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          question,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menambah pertanyaan Room Inspection.',
        });
      }
    }
  );

  app.put(
    '/api/hk/settings/room/sections/:sectionId/questions/:questionId',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const sectionId = decodeURIComponent(
          String(req.params.sectionId || '').trim()
        );
        const questionId = decodeURIComponent(
          String(req.params.questionId || '').trim()
        );
        const question = hkStore.updateRoomQuestion(
          sectionId,
          questionId,
          req.body ?? {},
          toHkActor(authUser)
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          question,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui pertanyaan Room Inspection.',
        });
      }
    }
  );

  app.post(
    '/api/hk/settings/room/sections/:sectionId/questions/:questionId/move',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const sectionId = decodeURIComponent(
          String(req.params.sectionId || '').trim()
        );
        const questionId = decodeURIComponent(
          String(req.params.questionId || '').trim()
        );
        const direction = req.body?.direction === 'up' ? 'up' : 'down';
        const questions = hkStore.moveRoomQuestion(
          sectionId,
          questionId,
          direction,
          toHkActor(authUser)
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          questions,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal mengubah urutan pertanyaan Room Inspection.',
        });
      }
    }
  );

  app.delete(
    '/api/hk/settings/room/sections/:sectionId/questions/:questionId',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const sectionId = decodeURIComponent(
          String(req.params.sectionId || '').trim()
        );
        const questionId = decodeURIComponent(
          String(req.params.questionId || '').trim()
        );
        hkStore.deleteRoomQuestion(sectionId, questionId, toHkActor(authUser));
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghapus pertanyaan Room Inspection.',
        });
      }
    }
  );

  // ============================================================================
  // Aston AI Assistant Routes (RBAC-enforced chat, reports, voice & data input)
  // ============================================================================
  const ASTON_PHOTOS_DIR = path.resolve(process.cwd(), 'data', 'aston-photos');

  app.post('/api/aston/chat', requireRegisteredUser, async (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const messages: AstonChatMessageInput[] = rawMessages
        .filter(
          (m: unknown): m is { role: 'user' | 'assistant'; text: string } =>
            Boolean(
              m &&
                typeof m === 'object' &&
                ((m as { role?: unknown }).role === 'user' ||
                  (m as { role?: unknown }).role === 'assistant') &&
                typeof (m as { text?: unknown }).text === 'string'
            )
        )
        .map((m: { role: 'user' | 'assistant'; text: string }) => ({
          role: m.role,
          text: m.text.slice(0, 2000),
        }));

      const photoDataUrl =
        typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl : undefined;
      const photoFileName =
        typeof req.body?.photoFileName === 'string'
          ? req.body.photoFileName.slice(0, 140)
          : undefined;

      const result = await runAstonChat({
        apiKey: process.env.GEMINI_API_KEY || '',
        user: {
          userKey: getActorKeyForUser(authUser),
          name: authUser.name,
          username: authUser.username,
          department: authUser.department || '-',
          whatsappNumber: authUser.whatsappNumber,
          isOwner: Boolean(authUser.isOwner),
          permissions: authUser.permissions,
        },
        stores: {
          foStore,
          modStore,
          hkStore,
          mealStore,
          salesStore,
          fleetStore,
        },
        messages,
        photoDataUrl,
        photoFileName,
      });

      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Asisten Aston gagal memproses pesan.';
      const status =
        message.includes('GEMINI_API_KEY')
          ? 503
          : message.includes('Format foto') || message.includes('Ukuran foto')
            ? 400
            : 502;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/aston/intro', requireRegisteredUser, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    res.json({
      suggestions: buildPersonalizedSuggestions({
        userKey: getActorKeyForUser(authUser),
        name: authUser.name,
        username: authUser.username,
        department: authUser.department || '-',
        whatsappNumber: authUser.whatsappNumber,
        isOwner: Boolean(authUser.isOwner),
        permissions: authUser.permissions,
      }),
    });
  });

  app.post('/api/aston/execute', requireRegisteredUser, async (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    const actionType = String(req.body?.actionType || '') as AstonActionType;
    const payload = (
      req.body?.payload && typeof req.body.payload === 'object'
        ? req.body.payload
        : {}
    ) as Record<string, unknown>;
    const photoDataUrl =
      typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl.trim() : '';
    const photoFileName =
      typeof req.body?.photoFileName === 'string'
        ? req.body.photoFileName.trim().slice(0, 140)
        : '';

    const hasPerm = (perms: MenuPermissionKey[]) =>
      Boolean(authUser.isOwner || perms.some((p) => authUser.permissions.includes(p)));
    const actor = toFoActor(authUser);

    try {
      if (actionType === 'fo_fuel_log') {
        if (!hasPerm(['fo', 'fo-fuel'])) {
          res.status(403).json({ error: 'Akun Anda tidak memiliki izin input BBM.' });
          return;
        }
        let receiptDriveFileId: string | undefined;
        let receiptDriveUrl: string | undefined;
        let savedFileName: string | undefined;

        if (photoDataUrl.startsWith('data:image/')) {
          const decoded = decodeAstonPhotoDataUrl(photoDataUrl);
          const photoId = `astp-${crypto.randomBytes(6).toString('hex')}`;
          fs.mkdirSync(ASTON_PHOTOS_DIR, { recursive: true });
          const targetPath = path.resolve(ASTON_PHOTOS_DIR, `${photoId}.jpg`);
          if (!targetPath.startsWith(ASTON_PHOTOS_DIR + path.sep)) {
            throw new Error('Lokasi penyimpanan foto tidak valid.');
          }
          fs.writeFileSync(targetPath, decoded.bytes);
          receiptDriveFileId = photoId;
          receiptDriveUrl = `/api/aston/photos/${photoId}`;
          savedFileName = photoFileName || `${photoId}.jpg`;
        }

        const log = foStore.createFuelLog(
          {
            vehicleId: String(payload.vehicleId || ''),
            currentKm: Number(payload.currentKm),
            totalAmountIdr: Number(payload.totalAmountIdr),
            locationLabel:
              typeof payload.locationLabel === 'string' ? payload.locationLabel : undefined,
            receiptDriveFileId,
            receiptDriveUrl,
            receiptFileName: savedFileName,
          },
          actor
        );
        void foStore.autoSyncToGoogleSheetsIfEnabled();

        const card: AstonReportCard = {
          id: `card-fuel-${log.id}`,
          kind: 'fo_fuel',
          title: 'Pengisian BBM Berhasil Dicatat',
          subtitle: `${log.vehicleName} (${log.plateNumber || '-'})`,
          kpis: [
            { label: 'Odo KM', value: `${log.previousKm} → ${log.currentKm}`, tone: 'sky' },
            { label: 'Volume', value: `${log.liters} L`, tone: 'emerald' },
            { label: 'Total', value: `Rp ${log.totalAmountIdr.toLocaleString('id-ID')}`, tone: 'amber' },
          ],
          rows: [
            {
              primary: log.fuelTypeName,
              secondary: `${log.locationLabel} · oleh ${log.operatorName}`,
              badge: receiptDriveUrl ? 'Dengan Foto' : 'Tanpa Foto',
              badgeTone: receiptDriveUrl ? 'emerald' : 'default',
              ...(receiptDriveUrl
                ? { linkUrl: receiptDriveUrl, linkLabel: 'Lihat Foto' }
                : {}),
            },
          ],
          navTarget: { tab: 'fo', subTab: 'fuel', label: 'Buka Menu BBM' },
        };

        res.status(201).json({
          ok: true,
          message: `Berhasil mencatat isi BBM ${log.vehicleName} (${log.plateNumber || '-'}) KM ${log.currentKm} sebesar Rp ${log.totalAmountIdr.toLocaleString('id-ID')}.`,
          card,
          record: log,
        });
        return;
      }

      if (actionType === 'fo_car_log') {
        if (!hasPerm(['fo', 'fo-car-log'])) {
          res.status(403).json({ error: 'Akun Anda tidak memiliki izin input Car Log.' });
          return;
        }
        const direction: CarLogDirection =
          String(payload.direction || '').toUpperCase() === 'IN' ? 'IN' : 'OUT';
        const log = foStore.createCarLog(
          {
            vehicleId: String(payload.vehicleId || ''),
            currentKm: Number(payload.currentKm),
            direction,
            notes: typeof payload.notes === 'string' ? payload.notes : undefined,
          },
          actor
        );
        void foStore.autoSyncToGoogleSheetsIfEnabled();

        const card: AstonReportCard = {
          id: `card-car-${log.id}`,
          kind: 'fo_car_log',
          title: `Car Log (${log.direction}) Tersimpan`,
          subtitle: `${log.vehicleName} (${log.plateNumber || '-'})`,
          kpis: [
            { label: 'Status', value: log.direction, tone: log.direction === 'OUT' ? 'amber' : 'emerald' },
            { label: 'Odo KM', value: `${log.previousKm} → ${log.currentKm}`, tone: 'sky' },
          ],
          rows: [
            {
              primary: log.driverName,
              secondary: log.notes || 'Tanpa catatan tambahan',
              badge: log.direction,
              badgeTone: log.direction === 'OUT' ? 'amber' : 'emerald',
            },
          ],
          navTarget: { tab: 'fo', subTab: 'car-log', label: 'Buka Car Log' },
        };

        res.status(201).json({
          ok: true,
          message: `Berhasil mencatat Car Log ${log.direction} untuk ${log.vehicleName} pada KM ${log.currentKm}.`,
          card,
          record: log,
        });
        return;
      }

      if (actionType === 'fo_offer_handle') {
        if (!hasPerm(['fo', 'fo-offer-handle'])) {
          res.status(403).json({ error: 'Akun Anda tidak memiliki izin input Offer Handle.' });
          return;
        }
        const offer = foStore.createOfferHandle(
          {
            roomNumber: typeof payload.roomNumber === 'string' ? payload.roomNumber : '',
            guestName: typeof payload.guestName === 'string' ? payload.guestName : '',
            detail: typeof payload.detail === 'string' ? payload.detail : '',
            department: typeof payload.department === 'string' ? payload.department : undefined,
            priority: typeof payload.priority === 'string' ? payload.priority : undefined,
          },
          actor
        );
        void foStore.autoSyncToGoogleSheetsIfEnabled();
        void dispatchPushToUsers(
          (u) =>
            (u.permissions.includes('fo') || u.permissions.includes('fo-offer-handle')) &&
            (u.isOwner || doesDepartmentMatch(u.department, offer.department)),
          {
            id: `offer:${offer.id}:${offer.status}:${offer.updatedAt}`,
            category: 'fo_offer',
            severity: offer.priority === 'Urgent' || offer.priority === 'High' ? 'urgent' : 'warning',
            title: `Offer Handle: ${offer.roomNumber || offer.guestName}`,
            body: `${offer.detail.slice(0, 120)} · ${offer.department} (via Aston AI oleh ${offer.createdByName})`,
            tag: `offer-${offer.id}`,
            targetTab: 'fo',
            targetSubTab: 'offer-handle',
          },
          actor.key
        );

        const card: AstonReportCard = {
          id: `card-off-${offer.id}`,
          kind: 'fo_offers',
          title: 'Offer Handle Berhasil Dibuat',
          subtitle: `${offer.roomNumber ? `Kamar ${offer.roomNumber}` : ''}${offer.roomNumber && offer.guestName ? ' · ' : ''}${offer.guestName || ''}`,
          kpis: [
            { label: 'Departemen', value: offer.department, tone: 'sky' },
            { label: 'Prioritas', value: offer.priority, tone: 'amber' },
          ],
          rows: [{ primary: offer.detail, badge: 'PENDING', badgeTone: 'amber' }],
          navTarget: { tab: 'fo', subTab: 'offer-handle', label: 'Buka Offer Handle' },
        };

        res.status(201).json({
          ok: true,
          message: `Offer Handle berhasil dibuat dan dikirim ke ${offer.department}.`,
          card,
          record: offer,
        });
        return;
      }

      if (actionType === 'work_order') {
        if (!hasPerm(['workorder'])) {
          res.status(403).json({ error: 'Akun Anda tidak memiliki izin membuat Work Order.' });
          return;
        }
        const created = foStore.createWorkOrder(
          {
            roomNumber: typeof payload.roomNumber === 'string' ? payload.roomNumber : '',
            title: typeof payload.title === 'string' ? payload.title : '',
            detail: typeof payload.detail === 'string' ? payload.detail : '',
            department: typeof payload.department === 'string' ? payload.department : '',
            priority: typeof payload.priority === 'string' ? payload.priority : undefined,
          },
          actor
        );
        const admins = usersStore
          .findDepartmentAdmins(created.department)
          .filter((a) => Boolean(a.whatsappNumber))
          .map((a) => ({
            displayName: a.displayName,
            whatsappNumber: a.whatsappNumber!,
          }));
        const waNotification = await dispatchWorkOrderWhatsApp({
          workOrder: created,
          admins,
          gateway: foStore.getWaGatewayConfig(),
          envFallback: {
            fonnteToken: process.env.FONNTE_TOKEN,
            webhookUrl: process.env.WA_GATEWAY_URL,
            webhookToken: process.env.WA_GATEWAY_TOKEN,
          },
          portalUrl: resolveRequestOrigin(req),
        });
        const workOrder =
          foStore.attachWorkOrderWaDispatch(created.id, waNotification, actor) ?? created;
        void foStore.autoSyncToGoogleSheetsIfEnabled();
        void dispatchPushToUsers(
          (u) =>
            u.permissions.includes('workorder') &&
            (u.isOwner || doesDepartmentMatch(u.department, workOrder.department)),
          {
            id: `wo:${workOrder.id}:${workOrder.status}:${workOrder.updatedAt}`,
            category: 'work_order',
            severity:
              workOrder.priority === 'Urgent' || workOrder.priority === 'High'
                ? 'urgent'
                : 'warning',
            title: `Work Order Baru: ${workOrder.title}`,
            body: `Untuk ${workOrder.department} · Prioritas ${workOrder.priority} (via Aston AI oleh ${workOrder.createdByName})`,
            tag: `workorder-${workOrder.id}`,
            targetTab: 'workorder',
            requireInteraction: workOrder.priority === 'Urgent',
          },
          actor.key
        );

        const card: AstonReportCard = {
          id: `card-wo-${workOrder.id}`,
          kind: 'workorder',
          title: 'Work Order Berhasil Dibuat',
          subtitle: `${workOrder.title} · ${workOrder.department}`,
          kpis: [
            { label: 'Area', value: workOrder.roomNumber || '-', tone: 'sky' },
            { label: 'Prioritas', value: workOrder.priority, tone: 'amber' },
          ],
          rows: [{ primary: workOrder.detail, badge: 'PENDING', badgeTone: 'amber' }],
          navTarget: { tab: 'workorder', label: 'Buka Work Order' },
        };

        res.status(201).json({
          ok: true,
          message: `Work Order "${workOrder.title}" berhasil dibuat untuk departemen ${workOrder.department}.`,
          card,
          record: workOrder,
        });
        return;
      }

      res.status(400).json({ error: 'Jenis aksi Aston tidak dikenali.' });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan data melalui Aston.',
      });
    }
  });

  app.get(
    '/api/aston/photos/:photoId',
    requireAnyMenuPermission(['fo', 'fo-fuel', 'fo-settings']),
    (req, res) => {
      const photoId = decodeURIComponent(String(req.params.photoId || '').trim());
      if (!isValidAstonPhotoId(photoId)) {
        res.status(400).json({ error: 'ID foto tidak valid.' });
        return;
      }
      const targetPath = path.resolve(ASTON_PHOTOS_DIR, `${photoId}.jpg`);
      if (
        !targetPath.startsWith(ASTON_PHOTOS_DIR + path.sep) ||
        !fs.existsSync(targetPath)
      ) {
        res.status(404).json({ error: 'Foto tidak ditemukan.' });
        return;
      }
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.sendFile(targetPath);
    }
  );

  app.post(
    '/api/hk/settings/areas',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const area = hkStore.createArea(req.body ?? {}, toHkActor(authUser));
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          area,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Gagal menambah area PA.',
        });
      }
    }
  );

  app.put(
    '/api/hk/settings/shifts',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const shiftSchedule = hkStore.updateShiftSchedule(
          req.body ?? {},
          toHkActor(authUser)
        );
        res.json({
          ok: true,
          shiftSchedule,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Gagal menyimpan jam shift HK PA.',
        });
      }
    }
  );

  app.put(
    '/api/hk/settings/areas/:areaId',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const areaId = decodeURIComponent(
          String(req.params.areaId || '').trim()
        );
        const area = hkStore.updateArea(
          areaId,
          req.body ?? {},
          toHkActor(authUser)
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          area,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Gagal memperbarui area PA.',
        });
      }
    }
  );

  app.delete(
    '/api/hk/settings/areas/:areaId',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const areaId = decodeURIComponent(
          String(req.params.areaId || '').trim()
        );
        hkStore.deleteArea(areaId, toHkActor(authUser));
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Gagal menghapus area PA.',
        });
      }
    }
  );

  app.post(
    '/api/hk/settings/areas/:areaId/questions',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const areaId = decodeURIComponent(
          String(req.params.areaId || '').trim()
        );
        const question = hkStore.createQuestion(
          areaId,
          req.body ?? {},
          toHkActor(authUser)
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          question,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menambah pertanyaan PA.',
        });
      }
    }
  );

  app.put(
    '/api/hk/settings/areas/:areaId/questions/:questionId',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const areaId = decodeURIComponent(
          String(req.params.areaId || '').trim()
        );
        const questionId = decodeURIComponent(
          String(req.params.questionId || '').trim()
        );
        const question = hkStore.updateQuestion(
          areaId,
          questionId,
          req.body ?? {},
          toHkActor(authUser)
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          question,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui pertanyaan PA.',
        });
      }
    }
  );

  app.post(
    '/api/hk/settings/areas/:areaId/questions/:questionId/move',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const areaId = decodeURIComponent(
          String(req.params.areaId || '').trim()
        );
        const questionId = decodeURIComponent(
          String(req.params.questionId || '').trim()
        );
        const direction = req.body?.direction === 'up' ? 'up' : 'down';
        const questions = hkStore.moveQuestion(
          areaId,
          questionId,
          direction,
          toHkActor(authUser)
        );
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          questions,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memindahkan urutan pertanyaan PA.',
        });
      }
    }
  );

  app.delete(
    '/api/hk/settings/areas/:areaId/questions/:questionId',
    requireMenuPermission('hk-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const areaId = decodeURIComponent(
          String(req.params.areaId || '').trim()
        );
        const questionId = decodeURIComponent(
          String(req.params.questionId || '').trim()
        );
        hkStore.deleteQuestion(areaId, questionId, toHkActor(authUser));
        void hkStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghapus pertanyaan PA.',
        });
      }
    }
  );

  app.put(
    '/api/hk/settings/sheets/config',
    requireAnyMenuPermission(['hk-settings', 'users']),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      const actor = toHkActor(authUser);
      try {
        const sheetsSync = hkStore.updateSheetsSyncConfig(
          {
            enabled:
              typeof req.body?.enabled === 'boolean'
                ? req.body.enabled
                : undefined,
            scriptUrl:
              typeof req.body?.scriptUrl === 'string'
                ? req.body.scriptUrl
                : undefined,
            scriptSecret:
              typeof req.body?.scriptSecret === 'string'
                ? req.body.scriptSecret
                : undefined,
            clearSecret: Boolean(req.body?.clearSecret),
          },
          actor
        );
        res.json({
          ok: true,
          sheetsSync,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan konfigurasi Spreadsheet HK.',
        });
      }
    }
  );

  app.post(
    '/api/hk/settings/sheets/test',
    requireAnyMenuPermission(['hk-settings', 'users']),
    async (req, res) => {
      try {
        const result = await hkStore.testGoogleSheetsConnection({
          scriptUrl:
            typeof req.body?.scriptUrl === 'string'
              ? req.body.scriptUrl
              : undefined,
          scriptSecret:
            typeof req.body?.scriptSecret === 'string'
              ? req.body.scriptSecret
              : undefined,
        });
        res.json({
          ok: true,
          ...result,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menguji koneksi Spreadsheet HK.',
        });
      }
    }
  );

  app.post(
    '/api/hk/settings/sheets/sync',
    requireAnyMenuPermission(['hk-settings', 'users']),
    async (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      const actor = toHkActor(authUser);
      try {
        const result = await hkStore.syncToGoogleSheetsNow(actor);
        res.json({
          ok: true,
          ...result,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal sinkronisasi ke Spreadsheet HK.',
        });
      }
    }
  );

  app.post(
    '/api/hk/settings/sheets/pull',
    requireAnyMenuPermission(['hk-settings', 'users']),
    async (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      const actor = toHkActor(authUser);
      try {
        const result = await hkStore.pullFromGoogleSheets(actor);
        res.json({
          ok: true,
          ...result,
          state: hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memulihkan data dari Spreadsheet HK.',
        });
      }
    }
  );

  // ==========================================================================
  // Finance -> FB Store Routes (granular per-menu permissions)
  // ==========================================================================
  const FINANCE_FB_PERMS: MenuPermissionKey[] = [
    'finance-fb-in',
    'finance-fb-out',
    'finance-fb-adjust',
    'finance-fb-settings',
  ];
  const toFbActor = (user: ResolvedSessionUser): FbActorInfo => ({
    userKey: user.username?.trim()
      ? `staff:${user.username.trim().toLowerCase()}`
      : `staff:${(user.email || '').trim().toLowerCase()}`,
    displayName: user.name || user.username || user.email || 'Staff',
    department: user.department || 'Finance',
  });
  const canFinanceSettings = (user: ResolvedSessionUser): boolean =>
    Boolean(user.isOwner || user.permissions.includes('finance-fb-settings'));
  const financeAnyGuard = requireAnyMenuPermission(FINANCE_FB_PERMS);
  const financeVoidGuard = requireAnyMenuPermission([
    'finance-fb-adjust',
    'finance-fb-settings',
  ]);

  app.get('/api/finance/fb/state', financeAnyGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    res.json({
      ok: true,
      state: financeStore.getSnapshot(canFinanceSettings(authUser)),
    });
  });

  // --------------------------------------------------------------------------
  // Kitchen Store (Zero-Typing AI Label Scan + Manual Input + H-7 Expiry Reminder)
  // --------------------------------------------------------------------------
  const kitchenStoreGuard = requireMenuPermission('kitchen-store');

  app.get('/api/finance/kitchen/state', kitchenStoreGuard, (_req, res) => {
    res.json({ ok: true, snapshot: kitchenStore.getSnapshot() });
  });

  app.post('/api/finance/kitchen/scan-in', kitchenStoreGuard, async (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    const photoDataUrl =
      typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl.trim() : '';
    const previewOnly = req.body?.previewOnly === true;
    if (!photoDataUrl) {
      res.status(400).json({ error: 'Foto label wajib disertakan.' });
      return;
    }
    try {
      const scan = await readKitchenLabelWithGemini({
        apiKey: process.env.GEMINI_API_KEY || '',
        photoDataUrl,
        todayDateWita: getKitchenWitaNow().dateStr,
      });
      if (previewOnly) {
        res.json({ ok: true, previewOnly: true, scan });
        return;
      }
      const result = kitchenStore.processPhotoIn({
        photoDataUrl,
        scan,
        actor: toFbActor(authUser),
      });
      res.status(201).json({
        ok: true,
        mode: result.mode,
        item: result.item,
        scan,
        snapshot: result.snapshot,
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal membaca foto label barang masuk.',
      });
    }
  });

  app.post('/api/finance/kitchen/scan-out', kitchenStoreGuard, async (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    const photoDataUrl =
      typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl.trim() : '';
    const previewOnly = req.body?.previewOnly === true;
    if (!photoDataUrl) {
      res.status(400).json({ error: 'Foto label wajib disertakan.' });
      return;
    }
    try {
      const scan = await readKitchenLabelWithGemini({
        apiKey: process.env.GEMINI_API_KEY || '',
        photoDataUrl,
        todayDateWita: getKitchenWitaNow().dateStr,
      });
      if (previewOnly) {
        res.json({ ok: true, previewOnly: true, scan });
        return;
      }
      const result = kitchenStore.processPhotoOut({
        scan,
        actor: toFbActor(authUser),
      });
      res.json({
        ok: true,
        item: result.item,
        scan,
        snapshot: result.snapshot,
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal membaca foto label barang keluar.',
      });
    }
  });

  app.post('/api/finance/kitchen/manual-in', kitchenStoreGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const itemName =
        typeof req.body?.itemName === 'string' ? req.body.itemName.trim() : '';
      if (!itemName) {
        res.status(400).json({ error: 'Nama barang wajib diisi.' });
        return;
      }
      const rawExp =
        typeof req.body?.expiryDate === 'string' ? req.body.expiryDate.trim() : '';
      const expiryDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : null;
      const rawPrep =
        typeof req.body?.prepDate === 'string' ? req.body.prepDate.trim() : '';
      const prepDate = /^\d{4}-\d{2}-\d{2}$/.test(rawPrep) ? rawPrep : null;
      const qtyRaw = Number(req.body?.qty);
      const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1;
      const source = req.body?.source === 'scan' ? 'scan' : 'manual';
      const photoDataUrl =
        typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl.trim() : '';
      const result = kitchenStore.processPhotoIn({
        photoDataUrl,
        qty,
        notePrefix:
          source === 'scan'
            ? 'Scan label masuk (terverifikasi)'
            : 'Input manual masuk',
        scan: {
          itemName,
          prepDate,
          prepTime: typeof req.body?.prepTime === 'string' ? req.body.prepTime.trim() : '',
          rawPrepText:
            typeof req.body?.rawPrepText === 'string' ? req.body.rawPrepText.trim() : '',
          expiryDate,
          rawExpiryText:
            typeof req.body?.rawExpiryText === 'string' ? req.body.rawExpiryText.trim() : '',
          notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : '',
          confidence:
            req.body?.confidence === 'high' ||
            req.body?.confidence === 'medium' ||
            req.body?.confidence === 'low'
              ? req.body.confidence
              : 'high',
        },
        actor: toFbActor(authUser),
      });
      res.status(201).json({
        ok: true,
        mode: result.mode,
        item: result.item,
        snapshot: result.snapshot,
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan barang masuk Kitchen Store.',
      });
    }
  });

  app.post('/api/finance/kitchen/manual-out', kitchenStoreGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const itemName =
        typeof req.body?.itemName === 'string' ? req.body.itemName.trim() : '';
      if (!itemName) {
        res.status(400).json({ error: 'Nama barang wajib diisi.' });
        return;
      }
      const rawExp =
        typeof req.body?.expiryDate === 'string' ? req.body.expiryDate.trim() : '';
      const expiryDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : null;
      const qtyRaw = Number(req.body?.qty);
      const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1;
      const source = req.body?.source === 'scan' ? 'scan' : 'manual';
      const result = kitchenStore.processPhotoOut({
        qty,
        notePrefix:
          source === 'scan'
            ? 'Scan label keluar (terverifikasi)'
            : 'Input manual keluar',
        scan: {
          itemName,
          prepDate: null,
          prepTime: '',
          rawPrepText: '',
          expiryDate,
          rawExpiryText: '',
          notes: '',
          confidence: 'high',
        },
        actor: toFbActor(authUser),
      });
      res.json({
        ok: true,
        item: result.item,
        snapshot: result.snapshot,
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan barang keluar Kitchen Store.',
      });
    }
  });

  app.patch('/api/finance/kitchen/items/:id', kitchenStoreGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const id = decodeURIComponent(String(req.params.id || '').trim());
      const snapshot = kitchenStore.updateItem(
        id,
        {
          itemName: typeof req.body?.itemName === 'string' ? req.body.itemName : undefined,
          prepDate:
            req.body?.prepDate === null
              ? null
              : typeof req.body?.prepDate === 'string'
                ? req.body.prepDate
                : undefined,
          expiryDate:
            req.body?.expiryDate === null
              ? null
              : typeof req.body?.expiryDate === 'string'
                ? req.body.expiryDate
                : undefined,
          qty: typeof req.body?.qty === 'number' ? req.body.qty : undefined,
          notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
        },
        toFbActor(authUser)
      );
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui item.',
      });
    }
  });

  app.delete('/api/finance/kitchen/items/:id', kitchenStoreGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const id = decodeURIComponent(String(req.params.id || '').trim());
      const snapshot = kitchenStore.deleteItem(id, toFbActor(authUser));
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus item.',
      });
    }
  });

  // --------------------------------------------------------------------------
  // Finance -> GStore (General Store) Routes
  // --------------------------------------------------------------------------
  const gstoreAnyGuard = requireAnyMenuPermission([
    'finance-gstore-in',
    'finance-gstore-out',
    'finance-gstore-adjust',
  ]);
  const gstoreInGuard = requireAnyMenuPermission([
    'finance-gstore-in',
    'finance-gstore-adjust',
  ]);
  const gstoreOutGuard = requireAnyMenuPermission([
    'finance-gstore-out',
    'finance-gstore-adjust',
  ]);
  const gstoreAdjustGuard = requireMenuPermission('finance-gstore-adjust');

  const toGStoreActor = (user: ResolvedSessionUser): GStoreActor => ({
    userKey: (user.email || user.username || '').trim().toLowerCase(),
    displayName: (user.name || user.username || user.email || '').trim(),
    department: (user.department || '-').trim() || '-',
  });

  const dispatchGStoreOutNotice = async (params: {
    entries: GStoreBatchEntry[];
    actor: GStoreActor;
    timeWita: string;
    transactionDate?: string;
    viaQr: boolean;
    afterHours: boolean;
    note?: string;
    portalUrl: string;
  }): Promise<{ waSent: number; emailSent: boolean }> => {
    const matcher = matchesWaRuleRecipient(
      'gstore_notice',
      isGStoreDefaultNoticeUser
    );
    const waGateway = foStore.getWaGatewayConfig();
    const envFallback = {
      fonnteToken: process.env.FONNTE_TOKEN,
      webhookUrl: process.env.WA_GATEWAY_URL,
      webhookToken: process.env.WA_GATEWAY_TOKEN,
    };
    const message = buildGStoreOutNoticeMessage({
      items: params.entries,
      actorName: params.actor.displayName,
      actorDepartment: params.actor.department,
      timeWita: params.timeWita,
      transactionDate: params.transactionDate,
      viaQr: params.viaQr,
      afterHours: params.afterHours,
      note: params.note,
    });
    const leaders = usersStore.findApprovalLeaderPhones(matcher);
    let waSent = 0;
    if (leaders.length > 0) {
      const results = await Promise.allSettled(
        leaders.map((leader) =>
          sendDirectWhatsAppText({
            targetPhone: leader.phone,
            message,
            gateway: waGateway,
            envFallback,
          })
        )
      );
      waSent = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
    }

    let emailSent = false;
    const cfg = usersStore.getApprovalEmailConfig();
    if (cfg.enabled && cfg.scriptUrl && isValidAppsScriptUrl(cfg.scriptUrl)) {
      const emailTargets = usersStore
        .findApprovalLeaderEmails(matcher)
        .map((e) => e.email);
      if (emailTargets.length > 0) {
        const subject = `[GStore Notice] Barang Keluar oleh ${params.actor.displayName} (${params.afterHours ? '19:00–08:00' : 'Scan QR'})`;
        const htmlBody = buildGStoreOutNoticeHtml({
          items: params.entries,
          actorName: params.actor.displayName,
          actorDepartment: params.actor.department,
          timeWita: params.timeWita,
          transactionDate: params.transactionDate,
          viaQr: params.viaQr,
          afterHours: params.afterHours,
          note: params.note,
          portalUrl: params.portalUrl,
        });
        const emRes = await sendViaApprovalAppsScript({
          config: cfg,
          to: emailTargets,
          subject,
          htmlBody,
          textBody: message,
        });
        emailSent = Boolean(emRes.ok);
      }
    }
    return { waSent, emailSent };
  };

  const dispatchGStoreLowStockAlerts = async (
    itemIds?: string[]
  ): Promise<{ sentCount: number; waSent: number }> => {
    const pending = gstoreStore.collectPendingLowStockAlerts(itemIds);
    if (!pending.length) return { sentCount: 0, waSent: 0 };
    const matcher = matchesWaRuleRecipient(
      'gstore_notice',
      isGStoreDefaultNoticeUser
    );
    const waGateway = foStore.getWaGatewayConfig();
    const envFallback = {
      fonnteToken: process.env.FONNTE_TOKEN,
      webhookUrl: process.env.WA_GATEWAY_URL,
      webhookToken: process.env.WA_GATEWAY_TOKEN,
    };
    const lines = pending.map(
      (a) =>
        `• ${a.itemName}: sisa ${a.qty} (min_limit ${a.minLimit}) [${
          a.stockStatus === 'out' ? 'HABIS' : 'MENIPIS'
        }]`
    );
    const message = [
      '⚠️ *PERINGATAN STOK GENERAL STORE*',
      'Item berikut menyentuh / di bawah batas minimum:',
      ...lines,
      '',
      'Notifikasi menggunakan cooldown 6 jam agar tidak spam.',
    ].join('\n');
    const leaders = usersStore.findApprovalLeaderPhones(matcher);
    let waSent = 0;
    if (leaders.length > 0) {
      const results = await Promise.allSettled(
        leaders.map((leader) =>
          sendDirectWhatsAppText({
            targetPhone: leader.phone,
            message,
            gateway: waGateway,
            envFallback,
          })
        )
      );
      waSent = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
    }
    gstoreStore.markLowStockAlertsSent(pending.map((p) => p.itemId));
    return { sentCount: pending.length, waSent };
  };

  const dispatchGStoreRestockNotice = async (params: {
    itemName: string;
    qty: number;
    minLimit: number | null;
    requestedQty: number;
    actor: GStoreActor;
    timeWita: string;
    note?: string;
  }): Promise<{ waSent: number; emailSent: boolean }> => {
    const matcher = matchesWaRuleRecipient(
      'gstore_notice',
      isGStoreDefaultNoticeUser
    );
    const waGateway = foStore.getWaGatewayConfig();
    const envFallback = {
      fonnteToken: process.env.FONNTE_TOKEN,
      webhookUrl: process.env.WA_GATEWAY_URL,
      webhookToken: process.env.WA_GATEWAY_TOKEN,
    };
    const message = [
      '📦 *PENGAJUAN RESTOCK GENERAL STORE*',
      `Item: ${params.itemName}`,
      `Sisa Stok: ${params.qty}`,
      `Min Limit: ${params.minLimit ?? '-'}`,
      `Qty Diajukan: ${params.requestedQty}`,
      `Pemohon: ${params.actor.displayName} (${params.actor.department})`,
      `Waktu: ${params.timeWita} WITA`,
      params.note ? `Catatan: ${params.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const leaders = usersStore.findApprovalLeaderPhones(matcher);
    let waSent = 0;
    if (leaders.length > 0) {
      const results = await Promise.allSettled(
        leaders.map((leader) =>
          sendDirectWhatsAppText({
            targetPhone: leader.phone,
            message,
            gateway: waGateway,
            envFallback,
          })
        )
      );
      waSent = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
    }
    let emailSent = false;
    const cfg = usersStore.getApprovalEmailConfig();
    if (cfg.enabled && cfg.scriptUrl && isValidAppsScriptUrl(cfg.scriptUrl)) {
      const emailTargets = usersStore
        .findApprovalLeaderEmails(matcher)
        .map((e) => e.email);
      if (emailTargets.length > 0) {
        const emRes = await sendViaApprovalAppsScript({
          config: cfg,
          to: emailTargets,
          subject: `[GStore Restock] ${params.itemName} — oleh ${params.actor.displayName}`,
          htmlBody: `<pre style="font-family:sans-serif;white-space:pre-wrap">${message
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')}</pre>`,
          textBody: message,
        });
        emailSent = Boolean(emRes.ok);
      }
    }
    return { waSent, emailSent };
  };

  app.get('/api/finance/gstore/state', gstoreAnyGuard, (_req, res) => {
    res.json({ ok: true, snapshot: gstoreStore.getSnapshot() });
  });

  // Document parser: parses PR/PO/SR photo or PDF in memory only — NEVER stored
  app.post('/api/finance/gstore/scan-doc', requireRegisteredUser, async (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    const kind = req.body?.kind === 'in' ? 'in' : 'out';
    if (
      kind === 'in' &&
      !authUser.isOwner &&
      !authUser.permissions.includes('finance-gstore-in') &&
      !authUser.permissions.includes('finance-gstore-adjust')
    ) {
      res.status(403).json({ error: 'Anda tidak memiliki akses barang masuk GStore.' });
      return;
    }
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    try {
      const apiKey = (
        process.env.GEMINI_API_KEY ||
        process.env.API_KEY ||
        ''
      ).trim();
      const parsed = await readGStoreDocumentWithGemini({
        apiKey,
        dataUrl,
        expectedKind: kind,
      });
      res.json({ ok: true, ...parsed });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal membaca dokumen PR/PO/SR.',
      });
    }
  });

  app.post('/api/finance/gstore/in', gstoreInGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const source = req.body?.source === 'doc_pr_po' ? 'doc_pr_po' : 'manual';
      const transactionDate =
        typeof req.body?.transactionDate === 'string'
          ? req.body.transactionDate
          : undefined;
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      const entries = Array.isArray(req.body?.items) ? req.body.items : [];
      const result = gstoreStore.recordBatchIn({
        entries,
        source,
        transactionDate,
        note,
        actor: toGStoreActor(authUser),
      });
      void gstoreStore.autoSyncToGoogleSheetsIfEnabled();
      res.status(201).json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Gagal menyimpan barang masuk GStore.',
      });
    }
  });

  app.post('/api/finance/gstore/out', gstoreOutGuard, async (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const source = req.body?.source === 'doc_sr' ? 'doc_sr' : 'manual';
      const transactionDate =
        typeof req.body?.transactionDate === 'string'
          ? req.body.transactionDate
          : undefined;
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      const entries = Array.isArray(req.body?.items) ? req.body.items : [];
      const actor = toGStoreActor(authUser);
      const result = gstoreStore.recordBatchOut({
        entries,
        source,
        transactionDate,
        note,
        actor,
      });
      void gstoreStore.autoSyncToGoogleSheetsIfEnabled();
      let noticeStatus = { waSent: 0, emailSent: false };
      if (result.isAfterHours) {
        noticeStatus = await dispatchGStoreOutNotice({
          entries: result.applied,
          actor,
          timeWita: result.timeWita,
          transactionDate: result.transactionDate,
          viaQr: false,
          afterHours: true,
          note,
          portalUrl: resolveRequestOrigin(req),
        });
      }
      const lowStockRes = await dispatchGStoreLowStockAlerts(result.affectedItemIds);
      if (lowStockRes.waSent > 0) noticeStatus.waSent += lowStockRes.waSent;
      res.status(201).json({ ok: true, ...result, snapshot: gstoreStore.getSnapshot(), noticeStatus });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Gagal menyimpan barang keluar GStore.',
      });
    }
  });

  // Public to any LOGGED-IN active user (no GStore permission required — for after-hours QR checkout)
  app.post('/api/finance/gstore/qr-checkout', requireRegisteredUser, async (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const transactionDate =
        typeof req.body?.transactionDate === 'string'
          ? req.body.transactionDate
          : undefined;
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      const entries = Array.isArray(req.body?.items) ? req.body.items : [];
      const actor = toGStoreActor(authUser);
      const result = gstoreStore.recordBatchOut({
        entries,
        source: 'qr',
        transactionDate,
        note,
        actor,
      });
      void gstoreStore.autoSyncToGoogleSheetsIfEnabled();
      const noticeStatus = await dispatchGStoreOutNotice({
        entries: result.applied,
        actor,
        timeWita: result.timeWita,
        transactionDate: result.transactionDate,
        viaQr: true,
        afterHours: result.isAfterHours,
        note,
        portalUrl: resolveRequestOrigin(req),
      });
      const lowStockRes = await dispatchGStoreLowStockAlerts(result.affectedItemIds);
      if (lowStockRes.waSent > 0) noticeStatus.waSent += lowStockRes.waSent;
      res.status(201).json({ ok: true, ...result, snapshot: gstoreStore.getSnapshot(), noticeStatus });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Gagal mencatat pengambilan barang GStore.',
      });
    }
  });

  app.patch('/api/finance/gstore/items/:id', gstoreAdjustGuard, async (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const id = decodeURIComponent(String(req.params.id || '').trim());
      const hasMinLimit =
        req.body &&
        (Object.prototype.hasOwnProperty.call(req.body, 'minLimit') ||
          Object.prototype.hasOwnProperty.call(req.body, 'min_limit'));
      const rawMinLimit = hasMinLimit
        ? Object.prototype.hasOwnProperty.call(req.body, 'minLimit')
          ? req.body.minLimit
          : req.body.min_limit
        : undefined;
      gstoreStore.updateItem(
        id,
        {
          name: typeof req.body?.name === 'string' ? req.body.name : undefined,
          qty: typeof req.body?.qty === 'number' ? req.body.qty : undefined,
          ...(hasMinLimit
            ? {
                minLimit:
                  rawMinLimit === null || rawMinLimit === ''
                    ? null
                    : Number(rawMinLimit),
              }
            : {}),
        },
        toGStoreActor(authUser)
      );
      await dispatchGStoreLowStockAlerts([id]);
      const snapshot = gstoreStore.getSnapshot();
      void gstoreStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memperbarui item GStore.',
      });
    }
  });

  app.post('/api/finance/gstore/restock-request', gstoreAnyGuard, async (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const itemId = String(req.body?.itemId || '').trim();
      if (!itemId) {
        res.status(400).json({ error: 'Item tidak valid.' });
        return;
      }
      const requestedQtyRaw = Number(req.body?.requestedQty);
      const requestedQty =
        Number.isFinite(requestedQtyRaw) && requestedQtyRaw > 0
          ? requestedQtyRaw
          : undefined;
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      const actor = toGStoreActor(authUser);
      const result = gstoreStore.recordRestockRequest({
        itemId,
        requestedQty,
        note,
        actor,
      });
      const noticeStatus = await dispatchGStoreRestockNotice({
        itemName: result.item.name,
        qty: result.item.qty,
        minLimit: result.item.minLimit,
        requestedQty: result.log.delta,
        actor,
        timeWita: result.log.timeWita,
        note: result.log.note,
      });
      void gstoreStore.autoSyncToGoogleSheetsIfEnabled();
      res.status(201).json({ ok: true, ...result, noticeStatus });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengajukan restock GStore.',
      });
    }
  });

  app.delete('/api/finance/gstore/items/:id', gstoreAdjustGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const id = decodeURIComponent(String(req.params.id || '').trim());
      const snapshot = gstoreStore.deleteItem(id, toGStoreActor(authUser));
      void gstoreStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus item GStore.',
      });
    }
  });

  // GStore Google Sheets Sync Admin Routes (IT -> Database)
  app.put(
    '/api/finance/gstore/sheets/config',
    requireMenuPermission('users'),
    (req, res) => {
      try {
        const sheetsSync = gstoreStore.updateSheetsSyncConfig(req.body || {});
        res.json({ ok: true, sheetsSync });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan konfigurasi Spreadsheet GStore.',
        });
      }
    }
  );

  app.post(
    '/api/finance/gstore/sheets/test',
    requireMenuPermission('users'),
    async (req, res) => {
      const result = await gstoreStore.testGoogleSheetsConnection({
        scriptUrl:
          typeof req.body?.scriptUrl === 'string' ? req.body.scriptUrl : undefined,
        scriptSecret:
          typeof req.body?.scriptSecret === 'string'
            ? req.body.scriptSecret
            : undefined,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error, sheetsSync: result.sheetsSync });
        return;
      }
      res.json(result);
    }
  );

  app.post(
    '/api/finance/gstore/sheets/sync',
    requireMenuPermission('users'),
    async (_req, res) => {
      const result = await gstoreStore.syncToGoogleSheetsNow();
      if (!result.ok) {
        res.status(400).json({ error: result.error, sheetsSync: result.sheetsSync });
        return;
      }
      res.json(result);
    }
  );

  app.post(
    '/api/finance/gstore/sheets/pull',
    requireMenuPermission('users'),
    async (_req, res) => {
      const result = await gstoreStore.pullFromGoogleSheets();
      if (!result.ok) {
        res.status(400).json({ error: result.error, sheetsSync: result.sheetsSync });
        return;
      }
      res.json(result);
    }
  );

  // =========================================================================
  // BREAK ARCADE (Multiplayer Employees Only: UNO, Trivia, Tebak Gambar)
  // =========================================================================
  interface ArcadeWsClient {
    ws: WebSocket;
    userId: string;
    roomCode?: string;
  }
  const arcadeWsClients = new Set<ArcadeWsClient>();

  const getArcadeRequestIp = (req: http.IncomingMessage | express.Request): string => {
    const cf = req.headers['cf-connecting-ip'];
    if (typeof cf === 'string' && cf.trim()) return cf.split(',')[0].trim();
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
    return req.socket?.remoteAddress?.replace(/^::ffff:/, '') || '0.0.0.0';
  };

  const toArcadePlayer = (
    user: ResolvedSessionUser,
    ip: string
  ): ArcadePlayerRef => ({
    userId: getActorKeyForUser(user),
    name: user.name || user.username || user.email || 'Karyawan',
    department: user.department || '-',
    ip,
  });

  const getArcadeAccessForReq = (req: express.Request) => {
    const ip = getArcadeRequestIp(req);
    return arcadeStore.checkAccess(ip);
  };

  const broadcastArcadeRoom = (roomCode?: string) => {
    const lobby = arcadeStore.getOverviewForUser('__broadcast__').lobbyRooms;
    const upperCode = roomCode ? roomCode.toUpperCase() : undefined;
    for (const client of arcadeWsClients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      try {
        if (upperCode && client.roomCode === upperCode) {
          const room = arcadeStore.getRoomProjected(upperCode, client.userId);
          client.ws.send(
            JSON.stringify({
              type: 'arcade:update',
              room,
              lobbyRooms: lobby,
            })
          );
        } else {
          client.ws.send(
            JSON.stringify({
              type: 'arcade:lobby',
              lobbyRooms: lobby,
            })
          );
        }
      } catch {
        // Ignore closed socket write errors
      }
    }
  };

  const arcadeInviteStore = new ArcadeInviteStore();

  const sendArcadeInvitePush = (targetUserId: string, invite: ArcadeRoomInvite) => {
    const payload = JSON.stringify({
      type: 'arcade:invite',
      invite,
      serverNow: Date.now(),
    });
    for (const client of arcadeWsClients) {
      if (client.userId === targetUserId && client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(payload);
        } catch {
          // Ignore closed socket
        }
      }
    }
  };

  const broadcastArcadeInviteStatus = (roomCode: string) => {
    const upperCode = roomCode.trim().toUpperCase();
    const outgoing = arcadeInviteStore.listOutgoingForRoom(upperCode);
    const memberIds = new Set(arcadeStore.getRoomMemberIds(upperCode));
    const payload = JSON.stringify({
      type: 'arcade:invite_status',
      roomCode: upperCode,
      outgoing,
      serverNow: Date.now(),
    });
    for (const client of arcadeWsClients) {
      if (
        (client.roomCode === upperCode || memberIds.has(client.userId)) &&
        client.ws.readyState === WebSocket.OPEN
      ) {
        try {
          client.ws.send(payload);
        } catch {
          // Ignore closed socket
        }
      }
    }
  };

  const getOnlineArcadeUsers = (viewerUserId: string, roomCode?: string) => {
    const snap = presenceTracker.getSnapshot({ includeDetails: true });
    const outgoing = roomCode ? arcadeInviteStore.listOutgoingForRoom(roomCode) : [];
    const latestInviteByUser = new Map<string, ArcadeRoomInvite>();
    for (const inv of outgoing) {
      if (!latestInviteByUser.has(inv.inviteeUserId)) {
        latestInviteByUser.set(inv.inviteeUserId, inv);
      }
    }
    return snap.users.map((u) => {
      const rm = arcadeStore.getUserRoomStatus(u.id);
      const inv = latestInviteByUser.get(u.id);
      return {
        userId: u.id,
        displayName: u.displayName,
        department: u.department,
        roleLabel: u.roleLabel,
        status: u.status,
        lastActivityWita: u.lastActivityWita,
        arcadeState: rm.arcadeState,
        currentRoomCode: rm.currentRoomCode,
        currentGame: rm.currentGame,
        isMe: u.id === viewerUserId,
        inviteStatus: inv?.status,
      };
    });
  };

  const createAndPushInvites = (params: {
    roomCode: string;
    inviter: ResolvedSessionUser;
    targetUserIds: string[];
  }) => {
    const rawRoom = arcadeStore.getRawRoom(params.roomCode);
    if (!rawRoom) throw new Error('Room tidak ditemukan.');
    if (rawRoom.status !== 'lobby') {
      throw new Error('Undangan hanya bisa dikirim saat room masih di lobby.');
    }
    const inviterId = getActorKeyForUser(params.inviter);
    if (!rawRoom.players.some((p) => p.userId === inviterId)) {
      throw new Error('Hanya anggota room yang dapat mengirim undangan.');
    }
    if (rawRoom.players.length >= rawRoom.maxPlayers) {
      throw new Error(`Room sudah penuh (maks. ${rawRoom.maxPlayers} pemain).`);
    }
    const onlineSnap = presenceTracker.getSnapshot({ includeDetails: true });
    const onlineById = new Map(onlineSnap.users.map((u) => [u.id, u]));
    const memberIds = rawRoom.players.map((p) => p.userId);

    const created: ArcadeRoomInvite[] = [];
    const errors: string[] = [];
    const uniqueTargets = Array.from(
      new Set(params.targetUserIds.map((id) => String(id || '').trim().toLowerCase()).filter(Boolean))
    ).slice(0, 12);

    for (const targetId of uniqueTargets) {
      const targetUser = onlineById.get(targetId);
      if (!targetUser) {
        errors.push('Karyawan yang dipilih sedang offline.');
        continue;
      }
      try {
        const inv = arcadeInviteStore.createInvite({
          roomCode: rawRoom.code,
          game: rawRoom.game,
          inviter: {
            userId: inviterId,
            name: params.inviter.name || params.inviter.username || 'Karyawan',
            department: params.inviter.department || '-',
          },
          invitee: {
            userId: targetUser.id,
            name: targetUser.displayName,
            department: targetUser.department || '-',
          },
          roomMemberIds: memberIds,
        });
        created.push(inv);
        sendArcadeInvitePush(targetUser.id, inv);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Gagal membuat undangan.');
      }
    }
    broadcastArcadeInviteStatus(rawRoom.code);
    return {
      invites: created,
      outgoing: arcadeInviteStore.listOutgoingForRoom(rawRoom.code),
      errors,
    };
  };

  // Serve self-hosted Tebak Gambar SVG illustrations (zero hotlink/broken link)
  app.get('/api/arcade/assets/:packKey/:itemId', (req, res) => {
    const packKey = decodeURIComponent(String(req.params.packKey || '')).slice(0, 80);
    const itemId = decodeURIComponent(String(req.params.itemId || '')).slice(0, 80);
    const svg = arcadeStore.getAssetSvg(packKey, itemId);
    if (!svg) {
      res.status(404).type('text/plain').send('Asset not found');
      return;
    }
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(svg);
  });

  app.get('/api/arcade/state', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    const access = getArcadeAccessForReq(req);
    const overview = arcadeStore.getOverviewForUser(userId);
    res.json({
      ok: true,
      access,
      me: {
        userId,
        name: authUser.name,
        department: authUser.department || '-',
      },
      ...overview,
    });
  });

  app.get('/api/arcade/leaderboard', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    res.json({
      ok: true,
      leaderboard: arcadeStore.getLeaderboard(userId),
    });
  });

  app.post('/api/arcade/rooms', requireRegisteredUser, (req, res) => {
    const access = getArcadeAccessForReq(req);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason, access });
      return;
    }
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const rawGame = String(req.body?.game || '').toLowerCase();
    const game: ArcadeGameType =
      rawGame === 'trivia' || rawGame === 'guess' ? rawGame : 'uno';
    try {
      const room = arcadeStore.createRoom(toArcadePlayer(authUser, access.clientIp), game);
      broadcastArcadeRoom(room.code);
      const inviteIds: string[] = Array.isArray(req.body?.inviteUserIds)
        ? req.body.inviteUserIds.filter((id: unknown): id is string => typeof id === 'string')
        : [];
      let invites: ArcadeRoomInvite[] = [];
      if (inviteIds.length > 0) {
        const resInv = createAndPushInvites({
          roomCode: room.code,
          inviter: authUser,
          targetUserIds: inviteIds,
        });
        invites = resInv.invites;
      }
      res.json({ ok: true, room, invites });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal membuat room.' });
    }
  });

  app.get('/api/arcade/online-users', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    presenceTracker.touch({
      userKey: userId,
      displayName: authUser.name || authUser.username || 'Staff',
      department: authUser.department,
      isOwner: authUser.isOwner,
      isDepartmentAdmin: authUser.isDepartmentAdmin,
      state: 'active',
    });
    const roomCode = typeof req.query.roomCode === 'string' ? req.query.roomCode.trim().toUpperCase() : undefined;
    res.json({
      ok: true,
      users: getOnlineArcadeUsers(userId, roomCode),
      serverNow: Date.now(),
    });
  });

  app.get('/api/arcade/invites', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    const expired = arcadeInviteStore.prune();
    for (const roomCode of new Set(expired.map((e) => e.roomCode))) {
      broadcastArcadeInviteStatus(roomCode);
    }
    const roomCode = typeof req.query.roomCode === 'string' ? req.query.roomCode.trim().toUpperCase() : undefined;
    res.json({
      ok: true,
      incoming: arcadeInviteStore.listIncomingForUser(userId),
      outgoing: roomCode ? arcadeInviteStore.listOutgoingForRoom(roomCode) : [],
      serverNow: Date.now(),
    });
  });

  app.post('/api/arcade/invites', requireRegisteredUser, (req, res) => {
    const access = getArcadeAccessForReq(req);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason, access });
      return;
    }
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const roomCode = String(req.body?.roomCode || '').trim().toUpperCase();
    const targetUserIds: string[] = Array.isArray(req.body?.targetUserIds)
      ? req.body.targetUserIds.filter((id: unknown): id is string => typeof id === 'string')
      : typeof req.body?.targetUserId === 'string' && req.body.targetUserId.trim()
        ? [req.body.targetUserId.trim()]
        : [];
    if (!roomCode || targetUserIds.length === 0) {
      res.status(400).json({ error: 'Kode room dan target karyawan wajib dipilih.' });
      return;
    }
    try {
      const result = createAndPushInvites({
        roomCode,
        inviter: authUser,
        targetUserIds,
      });
      res.json({ ok: true, ...result, serverNow: Date.now() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengirim undangan.' });
    }
  });

  app.post('/api/arcade/invites/:inviteId/respond', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    const inviteId = String(req.params.inviteId || '').trim();
    const decision = String(req.body?.decision || '').toLowerCase();
    if (decision !== 'accept' && decision !== 'decline') {
      res.status(400).json({ error: 'Keputusan undangan tidak valid.' });
      return;
    }
    try {
      const existing = arcadeInviteStore.getInvite(inviteId);
      if (!existing) {
        res.status(404).json({ error: 'Undangan tidak ditemukan atau sudah kedaluwarsa.' });
        return;
      }
      if (existing.inviteeUserId !== userId) {
        res.status(403).json({ error: 'Undangan ini bukan untuk akun Anda.' });
        return;
      }
      if (existing.status !== 'pending') {
        res.status(400).json({
          error:
            existing.status === 'expired'
              ? 'Undangan sudah kedaluwarsa.'
              : 'Undangan sudah direspons sebelumnya.',
        });
        return;
      }

      if (decision === 'accept') {
        const access = getArcadeAccessForReq(req);
        if (!access.allowed) {
          res.status(403).json({ error: access.reason, access });
          return;
        }
        const room = arcadeStore.joinRoom(
          existing.roomCode,
          toArcadePlayer(authUser, access.clientIp)
        );
        const invite = arcadeInviteStore.markResponse({
          inviteId,
          responderUserId: userId,
          decision: 'accept',
        });
        broadcastArcadeRoom(room.code);
        broadcastArcadeInviteStatus(room.code);
        res.json({ ok: true, invite, room, serverNow: Date.now() });
        return;
      }

      const invite = arcadeInviteStore.markResponse({
        inviteId,
        responderUserId: userId,
        decision: 'decline',
      });
      broadcastArcadeInviteStatus(invite.roomCode);
      res.json({ ok: true, invite, serverNow: Date.now() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal merespons undangan.' });
    }
  });

  app.post('/api/arcade/rooms/join', requireRegisteredUser, (req, res) => {
    const access = getArcadeAccessForReq(req);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason, access });
      return;
    }
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const code = String(req.body?.code || '').trim().toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Kode room wajib diisi.' });
      return;
    }
    try {
      const room = arcadeStore.joinRoom(code, toArcadePlayer(authUser, access.clientIp));
      broadcastArcadeRoom(room.code);
      res.json({ ok: true, room });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal bergabung ke room.' });
    }
  });

  app.get('/api/arcade/rooms/:code', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    const code = String(req.params.code || '').toUpperCase();
    const ip = getArcadeRequestIp(req);
    const room = arcadeStore.pingIp(code, userId, ip);
    if (!room) {
      res.status(404).json({ error: 'Room tidak ditemukan.' });
      return;
    }
    res.json({ ok: true, room });
  });

  app.post('/api/arcade/rooms/:code/opt-in', requireRegisteredUser, (req, res) => {
    const access = getArcadeAccessForReq(req);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason, access });
      return;
    }
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    const code = String(req.params.code || '').toUpperCase();
    try {
      const optedIn =
        typeof req.body?.optedIn === 'boolean' ? req.body.optedIn : undefined;
      const room = arcadeStore.toggleOptIn(code, userId, optedIn);
      broadcastArcadeRoom(room.code);
      res.json({ ok: true, room });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal ubah status siap.' });
    }
  });

  app.post('/api/arcade/rooms/:code/leave', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    const code = String(req.params.code || '').toUpperCase();
    const remaining = arcadeStore.leaveRoom(code, userId);
    if (!remaining) {
      arcadeInviteStore.expireRoomInvites(code);
    }
    broadcastArcadeRoom(code);
    broadcastArcadeInviteStatus(code);
    res.json({ ok: true });
  });

  app.post('/api/arcade/rooms/:code/start', requireRegisteredUser, (req, res) => {
    const access = getArcadeAccessForReq(req);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason, access });
      return;
    }
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    const code = String(req.params.code || '').toUpperCase();
    try {
      const room = arcadeStore.startMatch(code, userId);
      arcadeInviteStore.expireRoomInvites(room.code);
      broadcastArcadeRoom(room.code);
      broadcastArcadeInviteStatus(room.code);
      res.json({ ok: true, room });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memulai game.' });
    }
  });

  app.post('/api/arcade/rooms/:code/uno', requireRegisteredUser, (req, res) => {
    const access = getArcadeAccessForReq(req);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason, access });
      return;
    }
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    const code = String(req.params.code || '').toUpperCase();
    const rawType = String(req.body?.type || '');
    if (!['play', 'draw', 'pass', 'call_uno'].includes(rawType)) {
      res.status(400).json({ error: 'Aksi UNO tidak valid.' });
      return;
    }
    try {
      const room = arcadeStore.unoAction(
        code,
        userId,
        {
          type: rawType as 'play' | 'draw' | 'pass' | 'call_uno',
          cardId: typeof req.body?.cardId === 'string' ? req.body.cardId : undefined,
          chosenColor:
            typeof req.body?.chosenColor === 'string' ? req.body.chosenColor : undefined,
        },
        access.clientIp
      );
      broadcastArcadeRoom(room.code);
      res.json({ ok: true, room });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Aksi UNO ditolak.' });
    }
  });

  app.post('/api/arcade/rooms/:code/trivia', requireRegisteredUser, (req, res) => {
    const access = getArcadeAccessForReq(req);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason, access });
      return;
    }
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    const code = String(req.params.code || '').toUpperCase();
    try {
      const room = arcadeStore.triviaAnswer(
        code,
        userId,
        Number(req.body?.optionIndex),
        access.clientIp
      );
      broadcastArcadeRoom(room.code);
      res.json({ ok: true, room });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal kirim jawaban Trivia.' });
    }
  });

  app.post('/api/arcade/rooms/:code/guess', requireRegisteredUser, (req, res) => {
    const access = getArcadeAccessForReq(req);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason, access });
      return;
    }
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const userId = getActorKeyForUser(authUser);
    const code = String(req.params.code || '').toUpperCase();
    try {
      const result = arcadeStore.guessAttempt(
        code,
        userId,
        String(req.body?.text || ''),
        access.clientIp
      );
      if (!result.rateLimited) {
        broadcastArcadeRoom(result.room.code);
      }
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal kirim tebakan.' });
    }
  });

  app.get('/api/arcade/config', requireMenuPermission('users'), (_req, res) => {
    res.json({ ok: true, config: arcadeStore.getConfig() });
  });

  app.put('/api/arcade/config', requireMenuPermission('users'), (req, res) => {
    const cfg = arcadeStore.updateConfig({
      hotelIpAllowlist: Array.isArray(req.body?.hotelIpAllowlist)
        ? req.body.hotelIpAllowlist
        : undefined,
      mealWindows: Array.isArray(req.body?.mealWindows)
        ? req.body.mealWindows
        : undefined,
      geoFence:
        req.body?.geoFence && typeof req.body.geoFence === 'object'
          ? req.body.geoFence
          : undefined,
    });
    res.json({ ok: true, config: cfg });
  });

  app.post('/api/arcade/geo', requireRegisteredUser, (req, res) => {
    const authUser = (req as express.Request & { authUser: ResolvedSessionUser }).authUser;
    const isAdmin =
      authUser.isOwner ||
      (Array.isArray(authUser.permissions) && authUser.permissions.includes('users'));
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const accuracyMeters = Number(req.body?.accuracyMeters);
    const timestampMs = Number(req.body?.timestampMs);
    const override = Boolean(req.body?.override);
    const geoStatus = arcadeStore.recordGeoCheck(
      getActorKeyForUser(authUser),
      {
        lat: Number.isFinite(lat) ? lat : undefined,
        lng: Number.isFinite(lng) ? lng : undefined,
        accuracyMeters: Number.isFinite(accuracyMeters) ? accuracyMeters : undefined,
        timestampMs: Number.isFinite(timestampMs) ? timestampMs : undefined,
        override,
      },
      { allowAdminOverride: isAdmin }
    );
    res.json({ ok: true, geoStatus });
  });

  app.post('/api/arcade/packs/rotate', requireMenuPermission('users'), async (_req, res) => {
    const result = await arcadeStore.ensurePackFresh({
      apiKey: process.env.GEMINI_API_KEY,
      force: true,
    });
    res.json({ ok: true, ...result });
  });

  app.get('/api/finance/fb/articles/template-csv', financeAnyGuard, (_req, res) => {
    const csv = financeStore.buildArticleCsvTemplate();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="template-artikel-fb-store.csv"'
    );
    res.send(csv);
  });

  app.get('/api/finance/fb/export/stock-csv', financeAnyGuard, (_req, res) => {
    const csv = financeStore.exportStockCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="stok-fb-store.csv"'
    );
    res.send(csv);
  });

  app.get('/api/finance/fb/export/movements-csv', financeAnyGuard, (req, res) => {
    const type = typeof req.query?.type === 'string' ? req.query.type : undefined;
    const dateFrom =
      typeof req.query?.dateFrom === 'string' ? req.query.dateFrom : undefined;
    const dateTo =
      typeof req.query?.dateTo === 'string' ? req.query.dateTo : undefined;
    const csv = financeStore.exportMovementsCsv({ type, dateFrom, dateTo });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="mutasi-fb-store.csv"'
    );
    res.send(csv);
  });

  app.post(
    '/api/finance/fb/articles',
    requireMenuPermission('finance-fb-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const article = financeStore.createArticle(req.body ?? {}, toFbActor(authUser));
        void financeStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          article,
          state: financeStore.getSnapshot(true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menambahkan artikel F&B.',
        });
      }
    }
  );

  app.put(
    '/api/finance/fb/articles/:id',
    requireMenuPermission('finance-fb-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const id = decodeURIComponent(String(req.params.id || '').trim());
        const article = financeStore.updateArticle(
          id,
          req.body ?? {},
          toFbActor(authUser)
        );
        void financeStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          article,
          state: financeStore.getSnapshot(true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memperbarui artikel F&B.',
        });
      }
    }
  );

  app.delete(
    '/api/finance/fb/articles/:id',
    requireMenuPermission('finance-fb-settings'),
    (req, res) => {
      try {
        const id = decodeURIComponent(String(req.params.id || '').trim());
        const removed = financeStore.deleteArticle(id);
        void financeStore
          .syncDeletionToSheetsIfEnabled('article', removed.id)
          .then(() => financeStore.autoSyncToGoogleSheetsIfEnabled());
        res.json({
          ok: true,
          state: financeStore.getSnapshot(true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghapus artikel F&B.',
        });
      }
    }
  );

  app.post(
    '/api/finance/fb/articles/import-csv',
    requireMenuPermission('finance-fb-settings'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const csvText = String(req.body?.csvText || '');
        const updateExistingStock = Boolean(req.body?.updateExistingStock);
        const summary = financeStore.importArticlesFromCsv(
          csvText,
          toFbActor(authUser),
          { updateExistingStock }
        );
        if (summary.createdCount > 0 || summary.updatedCount > 0) {
          void financeStore.autoSyncToGoogleSheetsIfEnabled();
        }
        res.json({
          ok: true,
          summary,
          state: financeStore.getSnapshot(true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal mengimpor file CSV artikel.',
        });
      }
    }
  );

  app.post(
    '/api/finance/fb/stock-in',
    requireMenuPermission('finance-fb-in'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const result = financeStore.recordStockIn(req.body ?? {}, toFbActor(authUser));
        void financeStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          ...result,
          state: financeStore.getSnapshot(canFinanceSettings(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal mencatat barang masuk.',
        });
      }
    }
  );

  app.post(
    '/api/finance/fb/stock-out',
    requireMenuPermission('finance-fb-out'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const result = financeStore.recordStockOut(req.body ?? {}, toFbActor(authUser));
        void financeStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          ...result,
          state: financeStore.getSnapshot(canFinanceSettings(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal mencatat barang keluar.',
        });
      }
    }
  );

  app.post(
    '/api/finance/fb/adjust',
    requireMenuPermission('finance-fb-adjust'),
    (req, res) => {
      const authUser = (
        req as express.Request & { authUser: ResolvedSessionUser }
      ).authUser;
      try {
        const result = financeStore.recordAdjustment(req.body ?? {}, toFbActor(authUser));
        void financeStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          ...result,
          state: financeStore.getSnapshot(canFinanceSettings(authUser)),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan adjustment stok.',
        });
      }
    }
  );

  app.delete('/api/finance/fb/movements/:id', financeVoidGuard, (req, res) => {
    const authUser = (
      req as express.Request & { authUser: ResolvedSessionUser }
    ).authUser;
    try {
      const id = decodeURIComponent(String(req.params.id || '').trim());
      const { removed } = financeStore.deleteMovement(id);
      void financeStore
        .syncDeletionToSheetsIfEnabled('movement', removed.id)
        .then(() => financeStore.autoSyncToGoogleSheetsIfEnabled());
      res.json({
        ok: true,
        state: financeStore.getSnapshot(canFinanceSettings(authUser)),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal membatalkan mutasi.',
      });
    }
  });

  app.post(
    '/api/finance/fb/sheets/config',
    requireAnyMenuPermission(['finance-fb-settings', 'users']),
    (req, res) => {
      try {
        const sheetsSync = financeStore.updateSheetsSyncConfig(req.body ?? {});
        res.json({
          ok: true,
          sheetsSync,
          state: financeStore.getSnapshot(true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan konfigurasi Spreadsheet Finance.',
        });
      }
    }
  );

  app.post(
    '/api/finance/fb/sheets/test',
    requireAnyMenuPermission(['finance-fb-settings', 'users']),
    async (_req, res) => {
      try {
        const result = await financeStore.testSheetsConnection();
        res.json({
          ok: true,
          ...result,
          state: financeStore.getSnapshot(true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menguji koneksi Spreadsheet Finance.',
        });
      }
    }
  );

  app.post(
    '/api/finance/fb/sheets/sync',
    requireAnyMenuPermission(['finance-fb-settings', 'users']),
    async (_req, res) => {
      try {
        const result = await financeStore.syncToGoogleSheetsNow();
        res.json({
          ok: true,
          ...result,
          state: financeStore.getSnapshot(true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal sinkronisasi ke Spreadsheet Finance.',
        });
      }
    }
  );

  app.post(
    '/api/finance/fb/sheets/pull',
    requireAnyMenuPermission(['finance-fb-settings', 'users']),
    async (_req, res) => {
      try {
        const result = await financeStore.pullFromGoogleSheets();
        res.json({
          ok: true,
          ...result,
          state: financeStore.getSnapshot(true),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memulihkan data dari Spreadsheet Finance.',
        });
      }
    }
  );

  // --------------------------------------------------------------------------
  // HR — Employee Official Permit (EOP) + Sequential 3-Stage WA Approval
  // --------------------------------------------------------------------------
  const deptMatchesHr = (userDept?: string, permitDept?: string): boolean =>
    hrStore.leaderDeptMatches(userDept, permitDept);

  const getHrAuthUser = (req: express.Request): ResolvedSessionUser | undefined =>
    (req as express.Request & { authUser?: ResolvedSessionUser }).authUser;

  const HR_ALL_PERMS = [
    'hr-permit',
    'hr-dept-head',
    'hr-approver',
    'hr-security',
  ] as const;

  const canUserApproveHrStage = (
    user: { department: string; isOwner?: boolean; isDepartmentAdmin?: boolean; permissions: string[] },
    stage: HrPermitStage,
    permitDept: string
  ): boolean => {
    if (user.isOwner) return true;
    if (stage === 'dept') {
      if (user.permissions.includes('hr-dept-head')) {
        return !user.department || deptMatchesHr(user.department, permitDept);
      }
      return Boolean(user.isDepartmentAdmin) && deptMatchesHr(user.department, permitDept);
    }
    if (stage === 'hr') return user.permissions.includes('hr-approver');
    return user.permissions.includes('hr-security');
  };

  const sendHrPermitRequesterWa = async (
    permit: HrPermitRecord,
    outcome: 'approved' | 'rejected'
  ): Promise<void> => {
    const phone = (permit.requesterWhatsapp || '').trim();
    if (!phone) return;
    try {
      const waGateway = foStore.getWaGatewayConfig();
      const envFallback = {
        fonnteToken: process.env.FONNTE_TOKEN,
        webhookUrl: process.env.WA_GATEWAY_URL,
        webhookToken: process.env.WA_GATEWAY_TOKEN,
      };
      const message =
        outcome === 'approved'
          ? [
              '*ASTON INN MATARAM — EOP PERMIT DISETUJUI*',
              `✅ Permit *${permit.permitNumber}* telah *DISETUJUI LENGKAP* oleh Dept Head, HR, dan Security.`,
              '',
              `• Nama: ${permit.employeeName}`,
              `• Posisi / Dept: ${permit.position} / ${permit.department}`,
              `• Tanggal: ${permit.date}`,
              `• Time Out: ${permit.timeOut} WITA`,
              `• Durasi: ${permit.durationAllowed}`,
              `• Alasan: ${permit.reason}`,
              '',
              `✓ Dept Head: ${permit.deptApproval.decidedByName || '-'}`,
              `✓ HR Dept: ${permit.hrApproval.decidedByName || '-'}`,
              `✓ Security: ${permit.securityApproval.decidedByName || '-'}`,
              '',
              'Silakan tunjukkan pesan ini di Pos Security saat keluar hotel.',
            ].join('\n')
          : [
              '*ASTON INN MATARAM — EOP PERMIT DITOLAK*',
              `❌ Mohon maaf, permit *${permit.permitNumber}* *DITOLAK*.`,
              '',
              `• Nama: ${permit.employeeName}`,
              `• Posisi / Dept: ${permit.position} / ${permit.department}`,
              `• Tanggal / Jam: ${permit.date} (${permit.timeOut} WITA)`,
              `• Ditolak pada tahap: ${permit.rejectedStage ? hrStageLabel(permit.rejectedStage) : '-'}`,
              `• Oleh: ${permit.rejectedByName || '-'}`,
              ...(permit.rejectNote ? [`• Catatan: ${permit.rejectNote}`] : []),
              '',
              'Silakan hubungi leader/HR terkait atau ajukan ulang bila diperlukan.',
            ].join('\n');
      await sendDirectWhatsAppText({
        targetPhone: phone,
        message,
        gateway: waGateway,
        envFallback,
        metadata: { approvalType: `hr_permit_${outcome}`, targetId: permit.id },
      });
    } catch (err) {
      console.error('[HR Permit] Gagal kirim WA ke pemohon:', err);
    }
  };

  const dispatchHrPermitStageWa = async (
    permit: HrPermitRecord,
    stage: HrPermitStage
  ): Promise<void> => {
    const approvalType: ApprovalEmailTargetType =
      stage === 'dept'
        ? 'hr_permit_dept'
        : stage === 'hr'
          ? 'hr_permit_hr'
          : 'hr_permit_security';

    const primaryMatcher = (u: ReturnType<typeof usersStore.listUsers>[number]) => {
      if (!u.isActive) return false;
      if (u.isOwner) return true;
      if (stage === 'dept') {
        if (u.permissions.includes('hr-dept-head')) {
          return !u.department || deptMatchesHr(u.department, permit.department);
        }
        return Boolean(u.isDepartmentAdmin) && deptMatchesHr(u.department, permit.department);
      }
      if (stage === 'hr') return u.permissions.includes('hr-approver');
      return u.permissions.includes('hr-security');
    };

    const configuredRuleMatcher =
      stage === 'hr'
        ? matchesWaRuleRecipient('hr_permit_hr', primaryMatcher)
        : stage === 'security'
          ? matchesWaRuleRecipient('hr_permit_security', primaryMatcher)
          : primaryMatcher;

    const hasMatchedPhone = usersStore.findApprovalLeaderPhones(configuredRuleMatcher).length > 0;
    const matcher =
      stage === 'dept' && !hasMatchedPhone
        ? (u: ReturnType<typeof usersStore.listUsers>[number]) =>
            Boolean(u.isActive && (u.isOwner || u.permissions.includes('hr-approver')))
        : configuredRuleMatcher;

    const stageNumber = stage === 'dept' ? '1/3' : stage === 'hr' ? '2/3' : '3/3';
    const stageTitle = hrStageLabel(stage);

    void sendApprovalEmailForTarget({
      type: approvalType,
      targetId: permit.id,
      badge: `HR Permit (EOP) · Tahap ${stageNumber}`,
      title: `Approval ${stageTitle} — ${permit.employeeName}`,
      summary: `${permit.permitNumber} · ${permit.employeeName} (${permit.department})`,
      subject: `[EOP ${permit.permitNumber}] Approval ${stageTitle} — ${permit.employeeName}`,
      rows: [
        { label: 'No. Permit', value: permit.permitNumber },
        { label: 'Nama', value: permit.employeeName },
        { label: 'Position / Dept', value: `${permit.position} / ${permit.department}` },
        { label: 'Tanggal & Time Out', value: `${permit.date} · ${permit.timeOut} WITA` },
        { label: 'Durasi', value: permit.durationAllowed },
        { label: 'Alasan', value: permit.reason },
      ],
      note:
        stage === 'dept'
          ? 'Tahap 1/3: Jika disetujui, otomatis diteruskan ke HR Department.'
          : stage === 'hr'
            ? 'Tahap 2/3: Department Head telah menyetujui. Jika disetujui, otomatis diteruskan ke Security.'
            : 'Tahap 3/3 (Final): Dept Head & HR telah menyetujui. Jika disetujui, pemohon otomatis menerima konfirmasi WA.',
      captureBlock: buildPermitCaptureBlock(permit),
      matcher,
    });

    const targetPerm =
      stage === 'dept'
        ? 'hr-dept-head'
        : stage === 'hr'
          ? 'hr-approver'
          : 'hr-security';
    void dispatchPushToUsers(
      (u) => u.permissions.includes(targetPerm) || u.isOwner,
      {
        id: `hr-eop-${stage}:${permit.id}:${permit.updatedAt}`,
        category: 'system',
        severity: 'warning',
        title: `EOP ${permit.permitNumber} · Menunggu ${stageTitle}`,
        body: `${permit.employeeName} (${permit.department}) — keluar ${permit.timeOut} WITA (${permit.durationAllowed})`,
        tag: `hr-eop-${permit.id}-${stage}`,
        targetTab: 'hr',
        targetSubTab: 'permit',
      }
    );
  };

  app.get(
    '/api/hr/permits',
    requireAnyMenuPermission([...HR_ALL_PERMS]),
    (req, res) => {
      const authUser = getHrAuthUser(req);
      const canManageSheets = Boolean(
        authUser && (authUser.isOwner || authUser.permissions.includes('users'))
      );
      res.json({
        ok: true,
        ...hrStore.getSnapshot(canManageSheets),
      });
    }
  );

  app.post(
    '/api/hr/permits',
    requireAnyMenuPermission([...HR_ALL_PERMS]),
    (req, res) => {
      try {
        const authUser = getHrAuthUser(req);
        if (!authUser) {
          res.status(401).json({ error: 'Sesi tidak valid.' });
          return;
        }
        const actor = toFoActor(authUser);
        const body = req.body || {};
        const permit = hrStore.createPermit(
          {
            date: typeof body.date === 'string' ? body.date : undefined,
            employeeName: String(body.employeeName || ''),
            position: String(body.position || ''),
            department: String(body.department || authUser.department || ''),
            timeOut: String(body.timeOut || ''),
            reason: String(body.reason || ''),
            durationAllowed: String(body.durationAllowed || ''),
            requesterWhatsapp:
              typeof body.requesterWhatsapp === 'string' && body.requesterWhatsapp.trim()
                ? body.requesterWhatsapp
                : authUser.whatsappNumber || '',
          },
          {
            userKey: actor.key,
            displayName: actor.name,
            department: actor.department,
          }
        );
        void dispatchHrPermitStageWa(permit, 'dept');
        void hrStore.autoSyncToGoogleSheetsIfEnabled();
        res.status(201).json({
          ok: true,
          permit,
          snapshot: hrStore.getSnapshot(false),
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal membuat pengajuan Permit (EOP).',
        });
      }
    }
  );

  app.post(
    '/api/hr/permits/:id/decide',
    requireAnyMenuPermission([...HR_ALL_PERMS]),
    (req, res) => {
      try {
        const authUser = getHrAuthUser(req);
        if (!authUser) {
          res.status(401).json({ error: 'Sesi tidak valid.' });
          return;
        }
        const id = String(req.params.id || '').trim();
        const permit = hrStore.getPermitById(id);
        if (!permit) {
          res.status(404).json({ error: 'Data Permit (EOP) tidak ditemukan.' });
          return;
        }
        const rawStage = String(req.body?.stage || '').trim();
        const stage: HrPermitStage | null =
          rawStage === 'dept' || rawStage === 'hr' || rawStage === 'security'
            ? rawStage
            : null;
        if (!stage) {
          res.status(400).json({ error: 'Tahap approval tidak valid.' });
          return;
        }
        const rawDecision = String(req.body?.decision || '').trim();
        if (rawDecision !== 'approve' && rawDecision !== 'reject') {
          res.status(400).json({ error: 'Keputusan harus approve atau reject.' });
          return;
        }
        const actor = toFoActor(authUser);
        if (
          !canUserApproveHrStage(
            {
              department: actor.department,
              isOwner: authUser.isOwner,
              isDepartmentAdmin: authUser.isDepartmentAdmin,
              permissions: authUser.permissions,
            },
            stage,
            permit.department
          )
        ) {
          res.status(403).json({
            error: `Anda tidak memiliki izin untuk memproses tahap ${hrStageLabel(stage)} pada departemen ${permit.department}.`,
          });
          return;
        }
        const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
        const result = hrStore.decideStage(
          id,
          stage,
          rawDecision,
          {
            userKey: actor.key,
            displayName: actor.name,
            department: actor.department,
          },
          note
        );
        if (result.nextStage) {
          void dispatchHrPermitStageWa(result.permit, result.nextStage);
        } else if (result.finalOutcome) {
          void sendHrPermitRequesterWa(result.permit, result.finalOutcome);
        }
        void hrStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          permit: result.permit,
          nextStage: result.nextStage,
          finalOutcome: result.finalOutcome,
          snapshot: hrStore.getSnapshot(false),
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal memproses keputusan Permit.',
        });
      }
    }
  );

  app.delete(
    '/api/hr/permits/:id',
    requireAnyMenuPermission([...HR_ALL_PERMS]),
    (req, res) => {
      try {
        const authUser = getHrAuthUser(req);
        if (!authUser) {
          res.status(401).json({ error: 'Sesi tidak valid.' });
          return;
        }
        const id = String(req.params.id || '').trim();
        const existing = hrStore.getPermitById(id);
        if (!existing) {
          res.status(404).json({ error: 'Data Permit (EOP) tidak ditemukan.' });
          return;
        }
        const actor = toFoActor(authUser);
        const canDelete =
          authUser.isOwner ||
          authUser.permissions.includes('hr-approver') ||
          (existing.createdByKey === actor.key && existing.status === 'pending_dept');
        if (!canDelete) {
          res.status(403).json({
            error: 'Hanya HR Approver, Owner, atau pembuat (sebelum diproses) yang dapat menghapus permit ini.',
          });
          return;
        }
        const removed = hrStore.deletePermit(id, {
          userKey: actor.key,
          displayName: actor.name,
          department: actor.department,
        });
        void hrStore.autoSyncToGoogleSheetsIfEnabled();
        res.json({
          ok: true,
          deletedId: removed.id,
          snapshot: hrStore.getSnapshot(false),
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal menghapus data Permit.',
        });
      }
    }
  );

  app.post(
    '/api/hr/permits/sheets/config',
    requireAnyMenuPermission(['hr-approver', 'users']),
    (req, res) => {
      try {
        const body = req.body || {};
        const config = hrStore.updateSheetsSyncConfig({
          enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
          scriptUrl: typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
          webAppUrl: typeof body.webAppUrl === 'string' ? body.webAppUrl : undefined,
          scriptSecret: typeof body.scriptSecret === 'string' ? body.scriptSecret : undefined,
          secretKey: typeof body.secretKey === 'string' ? body.secretKey : undefined,
          clearSecret: Boolean(body.clearSecret),
        });
        res.json({ ok: true, sheetsSync: config });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi Spreadsheet HR Permit.',
        });
      }
    }
  );

  app.post(
    '/api/hr/permits/sheets/test',
    requireAnyMenuPermission(['hr-approver', 'users']),
    async (_req, res) => {
      const result = await hrStore.testGoogleSheetsConnection();
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  app.post(
    '/api/hr/permits/sheets/sync',
    requireAnyMenuPermission(['hr-approver', 'users']),
    async (_req, res) => {
      const result = await hrStore.syncToGoogleSheetsNow();
      res.status(result.ok ? 200 : 400).json({
        ...result,
        sheetsSync: hrStore.getPublicSheetsSyncConfig(),
      });
    }
  );

  app.put(
    '/api/hr/permits/dept-rules',
    requireAnyMenuPermission(['hr-approver', 'users']),
    (req, res) => {
      try {
        const authUser = getHrAuthUser(req);
        if (!authUser) {
          res.status(401).json({ error: 'Sesi tidak valid.' });
          return;
        }
        const actor = toFoActor(authUser);
        const rawRules = Array.isArray(req.body?.rules) ? req.body.rules : [];
        const saved = hrStore.updateDeptApproverRules(rawRules, {
          userKey: actor.key,
          displayName: actor.name,
          department: actor.department,
        });
        res.json({ ok: true, deptApproverRules: saved });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan aturan leader lintas departemen.',
        });
      }
    }
  );

  app.post(
    '/api/hr/permits/sheets/pull',
    requireAnyMenuPermission(['hr-approver', 'users']),
    async (_req, res) => {
      const result = await hrStore.pullFromGoogleSheets();
      res.status(result.ok ? 200 : 400).json({
        ...result,
        state: hrStore.getSnapshot(true),
      });
    }
  );

  // Universal auto-detect & smart 2-way text translation endpoint
  app.post('/api/translate-auto', async (req, res) => {
    try {
      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const sourceLang = normalizeServerLangCode(
        typeof req.body?.sourceLang === 'string'
          ? req.body.sourceLang
          : typeof req.body?.langA === 'string'
          ? req.body.langA
          : 'auto'
      ) || 'auto';
      const targetLang = normalizeServerLangCode(
        typeof req.body?.targetLang === 'string'
          ? req.body.targetLang
          : typeof req.body?.langB === 'string'
          ? req.body.langB
          : 'id'
      ) || 'id';
      const fallbackTargetLang = normalizeServerLangCode(
        typeof req.body?.fallbackTargetLang === 'string'
          ? req.body.fallbackTargetLang
          : typeof req.body?.langA === 'string' && req.body.langA !== 'auto'
          ? req.body.langA
          : ''
      );

      if (!rawText) {
        return res.status(400).json({ error: 'Teks tidak boleh kosong.' });
      }
      if (rawText.length > 2500) {
        return res.status(400).json({ error: 'Teks terlalu panjang (maksimal 2500 karakter).' });
      }
      if (!ALLOWED_LANGUAGES[targetLang]) {
        return res.status(400).json({ error: 'Bahasa tujuan tidak valid.' });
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
          return res.json({ ...parsedCached, engine: cached.engine, cached: true });
        } catch {
          // Ignore malformed cache
        }
      }

      const result = await detectAnyAndTranslateSmart(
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

      return res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gagal menerjemahkan teks.';
      return res.status(502).json({ error: message });
    }
  });

  // Universal auto-detect voice turn: transcribes audio in ANY language, detects exact language, translates cleanly (never X->X)
  app.post('/api/voice-turn', async (req, res) => {
    try {
      const audioBase64 =
        typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
      const rawMime =
        typeof req.body?.mimeType === 'string'
          ? req.body.mimeType.trim().toLowerCase()
          : 'audio/webm';
      const sourceLang =
        normalizeServerLangCode(
          typeof req.body?.sourceLang === 'string'
            ? req.body.sourceLang
            : typeof req.body?.langA === 'string'
            ? req.body.langA
            : 'auto'
        ) || 'auto';
      const targetLang =
        normalizeServerLangCode(
          typeof req.body?.targetLang === 'string'
            ? req.body.targetLang
            : typeof req.body?.langB === 'string'
            ? req.body.langB
            : 'id'
        ) || 'id';
      const fallbackTargetLang = normalizeServerLangCode(
        typeof req.body?.fallbackTargetLang === 'string'
          ? req.body.fallbackTargetLang
          : typeof req.body?.langA === 'string' && req.body.langA !== 'auto'
          ? req.body.langA
          : ''
      );

      if (!audioBase64 || audioBase64.length > 8 * 1024 * 1024) {
        return res.status(400).json({ error: 'Data audio tidak valid atau terlalu besar.' });
      }
      if (!ALLOWED_LANGUAGES[targetLang]) {
        return res.status(400).json({ error: 'Bahasa tujuan tidak valid.' });
      }

      const normalizedMime = rawMime.split(';')[0];
      if (
        !ALLOWED_AUDIO_MIME_TYPES.has(rawMime) &&
        !ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)
      ) {
        return res.status(400).json({ error: 'Format audio tidak didukung.' });
      }

      const aiClient = getGeminiClient();
      if (!aiClient) {
        return res.status(503).json({
          error: 'Layanan suara memerlukan GEMINI_API_KEY di panel Secrets.',
        });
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

      const response = await generateContentWithFallback(
        aiClient,
        {
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: normalizedMime,
                  data: audioBase64,
                },
              },
              {
                text: promptText,
              },
            ],
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hasSpeech: { type: Type.BOOLEAN },
              detectedLang: { type: Type.STRING },
              targetLang: { type: Type.STRING },
              transcript: { type: Type.STRING },
              translatedText: { type: Type.STRING },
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

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        hasSpeech?: boolean;
        detectedLang?: string;
        targetLang?: string;
        transcript?: string;
        translatedText?: string;
      };

      const hasSpeech = Boolean(parsed.hasSpeech);
      const transcript = (parsed.transcript ?? '').trim();
      let translatedText = (parsed.translatedText ?? '').trim();

      if (!hasSpeech || !transcript) {
        return res.json({ empty: true });
      }

      const detectedLang = isExplicitSource
        ? sourceLang
        : normalizeServerLangCode(parsed.detectedLang) || 'en';
      const finalTarget = isExplicitSource
        ? targetLang
        : resolveOppositeTarget(detectedLang, targetLang, fallbackTargetLang);

      const returnedTarget = normalizeServerLangCode(parsed.targetLang);

      // Re-translate cleanly if model returned same-language echo or wrong target language
      if (
        !translatedText ||
        (!isExplicitSource && returnedTarget !== finalTarget) ||
        detectedLang === finalTarget
      ) {
        try {
          const fixed = await detectAnyAndTranslateSmart(
            transcript,
            detectedLang,
            finalTarget,
            altTarget
          );
          return res.json({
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

      return res.json({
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
      return res.status(502).json({ error: message });
    }
  });

  // Real-time text translation endpoint (Google Translate API + ultra-fast Gemini fallback)
  app.post('/api/translate', async (req, res) => {
    try {
      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const sourceLang =
        typeof req.body?.sourceLang === 'string' ? req.body.sourceLang.trim() : 'auto';
      const targetLang =
        typeof req.body?.targetLang === 'string' ? req.body.targetLang.trim() : 'en';

      if (!rawText) {
        return res.status(400).json({ error: 'Teks tidak boleh kosong.' });
      }
      if (rawText.length > 2500) {
        return res.status(400).json({ error: 'Teks terlalu panjang (maksimal 2500 karakter).' });
      }
      if (sourceLang !== 'auto' && !ALLOWED_LANGUAGES[sourceLang]) {
        return res.status(400).json({ error: 'Bahasa sumber tidak valid.' });
      }
      if (!ALLOWED_LANGUAGES[targetLang]) {
        return res.status(400).json({ error: 'Bahasa tujuan tidak valid.' });
      }

      if (sourceLang !== 'auto' && sourceLang === targetLang) {
        return res.json({
          translatedText: rawText,
          engine: 'direct',
        });
      }

      const cacheKey = `${sourceLang}:${targetLang}:${rawText}`;
      const cached = translationCache.get(cacheKey);
      if (cached) {
        return res.json({
          translatedText: cached.translatedText,
          engine: cached.engine,
          cached: true,
        });
      }

      const officialKey = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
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
          return res.json({
            translatedText: result.translatedText,
            detectedSourceLang: result.detectedSourceLang,
            engine: 'google-translate',
          });
        } catch {
          // Fall through to next provider
        }
      }

      if (Date.now() >= googlePublicBlockedUntil) {
        try {
          const result = await translateWithGooglePublic(
            rawText,
            sourceLang,
            targetLang
          );
          setCache(cacheKey, {
            translatedText: result.translatedText,
            engine: 'google-translate',
          });
          return res.json({
            translatedText: result.translatedText,
            detectedSourceLang: result.detectedSourceLang,
            engine: 'google-translate',
          });
        } catch {
          // Fall through to fast neural Gemini translation
        }
      }

      const translatedText = await translateWithGeminiFast(
        rawText,
        sourceLang,
        targetLang
      );
      setCache(cacheKey, { translatedText, engine: 'google-neural' });
      return res.json({
        translatedText,
        engine: 'google-neural',
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gagal menerjemahkan teks.';
      return res.status(502).json({ error: message });
    }
  });

  // Google Translate TTS Audio Proxy (native high-clarity voice for mobile & desktop)
  app.get('/api/tts', async (req, res) => {
    try {
      const tl = typeof req.query.tl === 'string' ? req.query.tl.trim() : '';
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

      const langConfig = ALLOWED_LANGUAGES[tl];
      if (!langConfig) {
        return res.status(400).json({ error: 'Kode bahasa TTS tidak valid.' });
      }
      if (!q || q.length > 220) {
        return res.status(400).json({ error: 'Panjang teks TTS harus 1–220 karakter.' });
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
          return res.status(502).json({ error: 'Layanan suara sedang sibuk.' });
        }

        const audioBuffer = Buffer.from(await upstream.arrayBuffer());
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(audioBuffer);
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      return res.status(502).json({ error: 'Gagal mengambil audio suara.' });
    }
  });

  // Audio transcription fallback for browsers without Web Speech API
  app.post('/api/transcribe', async (req, res) => {
    try {
      const audioBase64 =
        typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
      const rawMime =
        typeof req.body?.mimeType === 'string'
          ? req.body.mimeType.trim().toLowerCase()
          : 'audio/webm';
      const sourceLang =
        typeof req.body?.sourceLang === 'string' ? req.body.sourceLang.trim() : 'id';

      if (!audioBase64 || audioBase64.length > 8 * 1024 * 1024) {
        return res.status(400).json({ error: 'Data audio tidak valid atau terlalu besar.' });
      }

      const normalizedMime = rawMime.split(';')[0];
      if (
        !ALLOWED_AUDIO_MIME_TYPES.has(rawMime) &&
        !ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)
      ) {
        return res.status(400).json({ error: 'Format audio tidak didukung.' });
      }

      const langName = ALLOWED_LANGUAGES[sourceLang]?.name ?? 'Indonesian';
      const aiClient = getGeminiClient();
      if (!aiClient) {
        return res.status(503).json({
          error: 'Transkripsi server memerlukan GEMINI_API_KEY di panel Secrets.',
        });
      }

      const response = await aiClient.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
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
      });

      return res.json({ text: (response.text ?? '').trim() });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gagal mentranskripsi suara.';
      return res.status(502).json({ error: message });
    }
  });

  // ============================================================================
  // Digital Signage Static Uploads, CRUD API & Live SSE Streams
  // ============================================================================
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }

  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      acceptRanges: true,
      maxAge: '1h',
    })
  );
  app.use('/uploads', (_req, res) => {
    res.status(404).json({ error: 'Media tidak ditemukan.' });
  });

  const handleGoogleDriveMediaProxy = async (
    req: express.Request,
    res: express.Response
  ) => {
    const fileId = String(req.params.fileId || '').trim();
    const host = req.headers.host || 'localhost';
    const targetUrl = `http://${host}${req.originalUrl || req.url}`;
    const reqHeaders = new Headers();
    if (typeof req.headers.range === 'string' && req.headers.range) {
      reqHeaders.set('range', req.headers.range);
    }
    const proxyRes = await proxyGoogleDriveMedia(
      new Request(targetUrl, {
        method: req.method,
        headers: reqHeaders,
      }),
      fileId
    );

    res.status(proxyRes.status);
    proxyRes.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });

    if (req.method.toUpperCase() === 'HEAD' || !proxyRes.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(
      proxyRes.body as unknown as NodeReadableStream<Uint8Array>
    );
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    nodeStream.pipe(res);
  };

  app.get('/api/signage/gdrive/:fileId', handleGoogleDriveMediaProxy);
  app.head('/api/signage/gdrive/:fileId', handleGoogleDriveMediaProxy);

  const IMAGE_MIME_TO_EXT: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };

  const VIDEO_MIME_TO_EXT: Record<string, string> = {
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
  };

  const ALLOWED_EXTENSIONS = new Set([
    '.jpg',
    '.jpeg',
    '.png',
    '.webp',
    '.gif',
    '.mp4',
    '.webm',
    '.mov',
  ]);

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const mimeExt =
        IMAGE_MIME_TO_EXT[file.mimetype] ||
        VIDEO_MIME_TO_EXT[file.mimetype] ||
        '';
      const origExt = path.extname(file.originalname || '').toLowerCase();
      const safeExt =
        mimeExt || (ALLOWED_EXTENSIONS.has(origExt) ? origExt : '.bin');
      cb(null, `${Date.now()}-${crypto.randomUUID().slice(0, 12)}${safeExt}`);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: 150 * 1024 * 1024, // 150 MB per media file
      files: 20,
    },
    fileFilter: (_req, file, cb) => {
      const isMimeAllowed =
        Boolean(IMAGE_MIME_TO_EXT[file.mimetype]) ||
        Boolean(VIDEO_MIME_TO_EXT[file.mimetype]);
      const ext = path.extname(file.originalname || '').toLowerCase();
      const isExtAllowed = !ext || ALLOWED_EXTENSIONS.has(ext);
      if (isMimeAllowed && isExtAllowed) {
        cb(null, true);
      } else {
        cb(
          new Error(
            'Format file tidak didukung. Gunakan foto (JPG, PNG, WEBP, GIF) atau video (MP4, WEBM, MOV).'
          )
        );
      }
    },
  });

  app.get('/api/signage/state', requireMenuPermission('signage'), (_req, res) => {
    res.json(getSignageState());
  });

  app.get('/api/signage/screen/:slug', (req, res) => {
    const slug = String(req.params.slug || '').trim();
    if (!slug) {
      res.status(400).json({ error: 'Slug screen wajib diisi.' });
      return;
    }
    res.json(getPublicScreenPayload(slug));
  });

  app.get('/api/signage/stream/:channel', (req, res, next) => {
    const rawChannel = String(req.params.channel || '').trim();
    if (
      rawChannel !== '__admin__' &&
      !/^[a-z0-9-]{1,80}$/.test(rawChannel)
    ) {
      res.status(400).json({ error: 'Channel signage tidak valid.' });
      return;
    }

    const startStream = () => {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      registerSseClient(rawChannel, res);

      const keepAlive = setInterval(() => {
        try {
          res.write(': keepalive\n\n');
        } catch {
          clearInterval(keepAlive);
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(keepAlive);
        unregisterSseClient(rawChannel, res);
      });
    };

    if (rawChannel === '__admin__') {
      requireMenuPermission('signage')(req, res, () => {
        startStream();
      });
      return;
    }

    startStream();
    void next;
  });

  app.post('/api/signage/screens', requireMenuPermission('signage'), (req, res) => {
    const body = req.body as {
      propertyName?: string;
      location?: string;
      screenName?: string;
      isEnabled?: boolean;
      orientation?: 'landscape' | 'portrait';
      fitMode?: 'cover' | 'contain';
      muteVideo?: boolean;
    };

    const propertyName = String(body.propertyName || 'Aston Inn Mataram').trim();
    const location = String(body.location || '').trim();
    const screenName = String(body.screenName || '').trim();

    if (!location || !screenName) {
      res.status(400).json({
        error: 'Lokasi dan Nama Screen wajib diisi.',
      });
      return;
    }

    const created = createScreen({
      propertyName: propertyName.slice(0, 120),
      location: location.slice(0, 120),
      screenName: screenName.slice(0, 120),
      isEnabled: body.isEnabled ?? true,
      orientation: body.orientation,
      fitMode: body.fitMode,
      muteVideo: body.muteVideo,
    });
    autoSyncDashboardSheets();
    res.status(201).json(created);
  });

  app.put('/api/signage/screens/:id', requireMenuPermission('signage'), (req, res) => {
    const id = String(req.params.id || '').trim();
    const body = req.body as Partial<{
      propertyName: string;
      location: string;
      screenName: string;
      isEnabled: boolean;
      orientation: 'landscape' | 'portrait';
      fitMode: 'cover' | 'contain';
      muteVideo: boolean;
    }>;

    const updated = updateScreen(id, {
      ...(body.propertyName !== undefined
        ? { propertyName: String(body.propertyName).slice(0, 120) }
        : {}),
      ...(body.location !== undefined
        ? { location: String(body.location).slice(0, 120) }
        : {}),
      ...(body.screenName !== undefined
        ? { screenName: String(body.screenName).slice(0, 120) }
        : {}),
      ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
      ...(body.orientation !== undefined ? { orientation: body.orientation } : {}),
      ...(body.fitMode !== undefined ? { fitMode: body.fitMode } : {}),
      ...(body.muteVideo !== undefined ? { muteVideo: body.muteVideo } : {}),
    });

    if (!updated) {
      res.status(404).json({ error: 'Screen tidak ditemukan.' });
      return;
    }
    autoSyncDashboardSheets();
    res.json(updated);
  });

  app.delete('/api/signage/screens/:id', requireMenuPermission('signage'), (req, res) => {
    const id = String(req.params.id || '').trim();
    const removed = deleteScreen(id);
    if (!removed) {
      res.status(404).json({ error: 'Screen tidak ditemukan.' });
      return;
    }
    autoSyncDashboardSheets();
    res.json({ ok: true });
  });

  app.get('/api/signage/screens/:id/manifest.webmanifest', (req, res) => {
    const id = String(req.params.id || '').trim();
    const scr = getSignageState().screens.find((s) => s.id === id || s.slug === id);
    if (!scr) {
      res.status(404).json({ error: 'Screen tidak ditemukan.' });
      return;
    }
    const baseUrl = usersStore.getApprovalEmailConfig().appBaseUrl || resolveRequestOrigin(req);
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.json(buildSignageManifestJson(scr, baseUrl));
  });

  app.get(
    '/api/signage/screens/:id/download/lg-webos',
    requireMenuPermission('signage'),
    (req, res) => {
      const id = String(req.params.id || '').trim();
      const scr = getSignageState().screens.find((s) => s.id === id || s.slug === id);
      if (!scr) {
        res.status(404).json({ error: 'Screen tidak ditemukan.' });
        return;
      }
      const baseUrl = usersStore.getApprovalEmailConfig().appBaseUrl || resolveRequestOrigin(req);
      const pkg = buildLgWebOsPackageZip(scr, baseUrl);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${pkg.filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(Buffer.from(pkg.bytes));
    }
  );

  app.get(
    '/api/signage/screens/:id/download/android-project',
    requireMenuPermission('signage'),
    (req, res) => {
      const id = String(req.params.id || '').trim();
      const scr = getSignageState().screens.find((s) => s.id === id || s.slug === id);
      if (!scr) {
        res.status(404).json({ error: 'Screen tidak ditemukan.' });
        return;
      }
      const baseUrl = usersStore.getApprovalEmailConfig().appBaseUrl || resolveRequestOrigin(req);
      const pkg = buildAndroidKioskProjectZip(scr, baseUrl);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${pkg.filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(Buffer.from(pkg.bytes));
    }
  );

  app.post('/api/signage/upload', requireMenuPermission('signage'), (req, res) => {
    upload.array('files', 20)(req, res, (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(400).json({
              error: 'Ukuran file terlalu besar. Maksimal 150 MB per file.',
            });
            return;
          }
          if (err.code === 'LIMIT_FILE_COUNT') {
            res.status(400).json({
              error: 'Maksimal 20 file dalam satu kali upload.',
            });
            return;
          }
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal mengunggah file media signage.';
        res.status(400).json({ error: message });
        return;
      }

      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'Pilih minimal satu foto atau video.' });
        return;
      }

      const items: SignageMediaItem[] = files.map((file) => ({
        id: `med-${crypto.randomUUID().slice(0, 8)}`,
        type: VIDEO_MIME_TO_EXT[file.mimetype] ? 'video' : 'image',
        url: `/uploads/${file.filename}`,
        originalName: path.basename(file.originalname || file.filename).slice(0, 120),
        mimeType: file.mimetype,
      }));

      res.status(201).json({ items });
    });
  });

  app.delete('/api/signage/media/:filename', requireMenuPermission('signage'), (req, res) => {
    const rawName = String(req.params.filename || '');
    const safeName = path.basename(rawName);
    if (!safeName || safeName !== rawName || safeName.includes('..')) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }
    safeDeleteUnreferencedUploads([`/uploads/${safeName}`]);
    res.json({ ok: true });
  });

  function sanitizeMediaItems(items: unknown): SignageMediaItem[] {
    if (!Array.isArray(items)) return [];
    const cleaned: SignageMediaItem[] = [];
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Partial<SignageMediaItem>;
      const url = typeof item.url === 'string' ? item.url.trim() : '';
      const gdriveMatch = url.match(
        /^\/api\/signage\/gdrive\/([a-zA-Z0-9_-]{10,120})$/
      );
      const isLocalUpload = url.startsWith('/uploads/') && !url.includes('..');
      if (!gdriveMatch && !isLocalUpload) continue;
      const rawDriveId =
        typeof item.driveFileId === 'string' &&
        /^[a-zA-Z0-9_-]{10,120}$/.test(item.driveFileId.trim())
          ? item.driveFileId.trim()
          : gdriveMatch?.[1];
      const origName = String(item.originalName || 'media').slice(0, 120);
      const mimeType = String(item.mimeType || 'application/octet-stream').slice(0, 80);
      const inferredVideo =
        item.type === 'video' ||
        mimeType.toLowerCase().startsWith('video/') ||
        /\.(mp4|webm|mov|m4v)$/i.test(origName);
      cleaned.push({
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim().slice(0, 40)
            : `med-${crypto.randomUUID().slice(0, 8)}`,
        type: inferredVideo ? 'video' : 'image',
        url,
        ...(rawDriveId ? { driveFileId: rawDriveId } : {}),
        originalName: origName,
        mimeType,
      });
    }
    return cleaned;
  }

  app.post('/api/signage/events', requireMenuPermission('signage'), (req, res) => {
    const body = req.body as {
      title?: string;
      screenIds?: string[];
      durationSeconds?: number;
      transitionType?: SignageTransitionType;
      startDate?: string;
      endDate?: string;
      startTime?: string;
      endTime?: string;
      isActive?: boolean;
      mediaItems?: SignageMediaItem[];
    };

    const title = String(body.title || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Nama event atau promo wajib diisi.' });
      return;
    }

    const mediaItems = sanitizeMediaItems(body.mediaItems);
    if (mediaItems.length === 0) {
      res.status(400).json({
        error: 'Unggah minimal satu foto atau video untuk event/promo ini.',
      });
      return;
    }

    const created = createEvent({
      title: title.slice(0, 140),
      screenIds: Array.isArray(body.screenIds)
        ? body.screenIds.map((s) => String(s))
        : [],
      durationSeconds: Number(body.durationSeconds) || 8,
      transitionType: body.transitionType || 'fade',
      startDate: String(body.startDate || '').slice(0, 32),
      endDate: String(body.endDate || '').slice(0, 32),
      startTime: String(body.startTime || '').slice(0, 8),
      endTime: String(body.endTime || '').slice(0, 8),
      isActive: body.isActive ?? true,
      mediaItems,
    });
    autoSyncDashboardSheets();
    res.status(201).json(created);
  });

  app.put('/api/signage/events/:id', requireMenuPermission('signage'), (req, res) => {
    const id = String(req.params.id || '').trim();
    const body = req.body as Partial<{
      title: string;
      screenIds: string[];
      durationSeconds: number;
      transitionType: SignageTransitionType;
      startDate: string;
      endDate: string;
      startTime: string;
      endTime: string;
      isActive: boolean;
      mediaItems: SignageMediaItem[];
    }>;

    const patch: Parameters<typeof updateEvent>[1] = {};
    if (body.title !== undefined) {
      const cleanTitle = String(body.title).trim();
      if (!cleanTitle) {
        res.status(400).json({ error: 'Nama event atau promo wajib diisi.' });
        return;
      }
      patch.title = cleanTitle.slice(0, 140);
    }
    if (body.screenIds !== undefined) {
      patch.screenIds = Array.isArray(body.screenIds)
        ? body.screenIds.map((s) => String(s))
        : [];
    }
    if (body.durationSeconds !== undefined) {
      patch.durationSeconds = Number(body.durationSeconds) || 8;
    }
    if (body.transitionType !== undefined) {
      patch.transitionType = body.transitionType;
    }
    if (body.startDate !== undefined) {
      patch.startDate = String(body.startDate).slice(0, 32);
    }
    if (body.endDate !== undefined) {
      patch.endDate = String(body.endDate).slice(0, 32);
    }
    if (body.startTime !== undefined) {
      patch.startTime = String(body.startTime).slice(0, 8);
    }
    if (body.endTime !== undefined) {
      patch.endTime = String(body.endTime).slice(0, 8);
    }
    if (body.isActive !== undefined) {
      patch.isActive = Boolean(body.isActive);
    }
    if (body.mediaItems !== undefined) {
      patch.mediaItems = sanitizeMediaItems(body.mediaItems);
    }

    const updated = updateEvent(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Event atau promo tidak ditemukan.' });
      return;
    }
    autoSyncDashboardSheets();
    res.json(updated);
  });

  app.delete('/api/signage/events/:id', requireMenuPermission('signage'), (req, res) => {
    const id = String(req.params.id || '').trim();
    const removed = deleteEvent(id);
    if (!removed) {
      res.status(404).json({ error: 'Event atau promo tidak ditemukan.' });
      return;
    }
    autoSyncDashboardSheets();
    res.json({ ok: true });
  });

  // ============================================================================
  // DisplayGrid Google TV Fleet Management API & Live SSE Telemetry
  // ============================================================================
  app.get('/api/fleet', requireMenuPermission('dashboard-tv'), (_req, res) => {
    res.json(fleetStore.getSnapshot());
  });

  app.put('/api/fleet/sheets/config', requireAnyMenuPermission(['dashboard-tv', 'users']), (req, res) => {
    try {
      const sheetsSync = fleetStore.updateSheetsSyncConfig({
        enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined,
        scriptUrl: typeof req.body?.scriptUrl === 'string' ? req.body.scriptUrl : undefined,
        scriptSecret:
          typeof req.body?.scriptSecret === 'string' ? req.body.scriptSecret : undefined,
        clearSecret: Boolean(req.body?.clearSecret),
      });
      res.json({
        ok: true,
        sheetsSync,
        state: fleetStore.getSnapshot(),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan konfigurasi Spreadsheet TV.',
      });
    }
  });

  app.post('/api/fleet/sheets/test', requireAnyMenuPermission(['dashboard-tv', 'users']), async (req, res) => {
    try {
      const result = await fleetStore.testGoogleSheetsConnection({
        scriptUrl: typeof req.body?.scriptUrl === 'string' ? req.body.scriptUrl : undefined,
        scriptSecret:
          typeof req.body?.scriptSecret === 'string' ? req.body.scriptSecret : undefined,
      });
      res.json({
        ok: true,
        ...result,
        state: fleetStore.getSnapshot(),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'Gagal menguji koneksi Spreadsheet TV.',
      });
    }
  });

  app.post('/api/fleet/sheets/sync', requireAnyMenuPermission(['dashboard-tv', 'users']), async (_req, res) => {
    try {
      const result = await fleetStore.syncToGoogleSheetsNow();
      res.json({
        ok: true,
        ...result,
        state: fleetStore.getSnapshot(),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan data TV ke Spreadsheet.',
      });
    }
  });

  app.post('/api/fleet/sheets/pull', requireAnyMenuPermission(['dashboard-tv', 'users']), async (_req, res) => {
    try {
      const result = await fleetStore.pullFromGoogleSheets();
      res.json({
        ok: true,
        ...result,
        state: fleetStore.getSnapshot(),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memulihkan data TV dari Spreadsheet.',
      });
    }
  });

  app.get('/api/stream', requireMenuPermission('dashboard-tv'), (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent('snapshot', fleetStore.getSnapshot());

    const unsubscribe = fleetStore.subscribe((event, payload) => {
      sendEvent(event, payload);
    });

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  app.post('/api/devices/enroll', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { id, name, location, floor, groupId, model, adbTarget } = req.body ?? {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'TV name is required' });
      return;
    }
    try {
      const device = fleetStore.enrollRealTv({
        id: typeof id === 'string' ? id.trim().slice(0, 40) : undefined,
        name: name.trim().slice(0, 120),
        location: typeof location === 'string' ? location.trim().slice(0, 120) : 'Lantai 3 · Pool Access',
        floor: typeof floor === 'string' ? floor.trim().slice(0, 32) : 'L3',
        groupId: typeof groupId === 'string' ? groupId.slice(0, 80) : 'grp-l3-pool-access',
        model: typeof model === 'string' ? model.trim().slice(0, 120) : 'Google TV',
        adbTarget: typeof adbTarget === 'string' ? adbTarget.trim().slice(0, 64) : undefined,
      });
      void fleetStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({ ok: true, device });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to enroll TV' });
    }
  });

  app.post('/api/devices/clear-demo', requireMenuPermission('dashboard-tv'), (_req, res) => {
    const removed = fleetStore.clearDemoDevices();
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, removed });
  });

  app.post('/api/devices/seed-demo', requireMenuPermission('dashboard-tv'), (_req, res) => {
    const added = fleetStore.restoreDemo130();
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, added });
  });

  app.post('/api/agent/pair', (req, res) => {
    const body = req.body ?? {};
    if (!body.pairingCode || typeof body.pairingCode !== 'string') {
      res.status(400).json({ error: 'pairingCode is required' });
      return;
    }
    const clientIp =
      body.ipAddress ||
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress?.replace('::ffff:', '')) ||
      '0.0.0.0';

    const device = fleetStore.pairRealTv({
      pairingCode: body.pairingCode,
      agentVersion: body.agentVersion,
      model: body.model,
      osVersion: body.osVersion,
      serialNumber: body.serialNumber,
      ipAddress: String(clientIp),
      ssid: body.ssid,
      ramTotalMb: typeof body.ramTotalMb === 'number' ? body.ramTotalMb : undefined,
      ramUsedMb: typeof body.ramUsedMb === 'number' ? body.ramUsedMb : undefined,
      storageTotalGb: typeof body.storageTotalGb === 'number' ? body.storageTotalGb : undefined,
      storageUsedGb: typeof body.storageUsedGb === 'number' ? body.storageUsedGb : undefined,
      installedApps: Array.isArray(body.installedApps) ? body.installedApps : undefined,
    });
    if (!device) {
      res.status(404).json({ error: 'Invalid pairing code. Generate a pairing code in the Admin Console first.' });
      return;
    }
    res.json({ ok: true, device });
  });

  app.post('/api/agent/heartbeat', (req, res) => {
    const body = req.body ?? {};
    if (!body.deviceId || typeof body.deviceId !== 'string') {
      res.status(400).json({ error: 'deviceId is required' });
      return;
    }
    const clientIp =
      body.ipAddress ||
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress?.replace('::ffff:', '')) ||
      undefined;

    const result = fleetStore.handleAgentHeartbeat({
      deviceId: body.deviceId,
      ipAddress: clientIp ? String(clientIp) : undefined,
      ssid: body.ssid,
      rssiDbm: typeof body.rssiDbm === 'number' ? body.rssiDbm : undefined,
      latencyMs: typeof body.latencyMs === 'number' ? body.latencyMs : undefined,
      linkSpeedMbps: typeof body.linkSpeedMbps === 'number' ? body.linkSpeedMbps : undefined,
      ramUsedMb: typeof body.ramUsedMb === 'number' ? body.ramUsedMb : undefined,
      ramTotalMb: typeof body.ramTotalMb === 'number' ? body.ramTotalMb : undefined,
      storageUsedGb: typeof body.storageUsedGb === 'number' ? body.storageUsedGb : undefined,
      storageTotalGb: typeof body.storageTotalGb === 'number' ? body.storageTotalGb : undefined,
      temperatureC: typeof body.temperatureC === 'number' ? body.temperatureC : undefined,
      installedApps: Array.isArray(body.installedApps) ? body.installedApps : undefined,
    });

    if (!result) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    res.json({ ok: true, device: result.device, commands: result.commands });
  });

  app.post('/api/agent/ack', (req, res) => {
    const { deviceId, commandId, resultMessage } = req.body ?? {};
    if (!deviceId || !commandId) {
      res.status(400).json({ error: 'deviceId and commandId required' });
      return;
    }
    fleetStore.acknowledgeAgentCommand(
      String(deviceId),
      String(commandId),
      typeof resultMessage === 'string' ? resultMessage : 'Completed'
    );
    res.json({ ok: true });
  });

  app.post('/api/adb/test', requireMenuPermission('dashboard-tv'), async (req, res) => {
    const target = parseValidIpv4Target(req.body?.ipAddress);
    if (!target) {
      res.status(400).json({ error: 'Valid IPv4 address required (e.g., 192.168.50.101)' });
      return;
    }
    try {
      await execFileAsync('adb', ['version'], { timeout: 3000 });
    } catch {
      res.status(400).json({
        adbAvailable: false,
        error:
          'ADB binary tidak terpasang di host ini. Jalankan Hotel LAN ADB Relay di PC lokal dalam jaringan Wi-Fi TV hotel, atau buka /tv di browser Google TV.',
      });
      return;
    }

    try {
      const { stdout } = await execFileAsync('adb', ['connect', target], { timeout: 6000 });
      res.json({ adbAvailable: true, output: stdout.trim() });
    } catch (err) {
      res.status(500).json({
        adbAvailable: true,
        error: err instanceof Error ? err.message : 'ADB connection failed',
      });
    }
  });

  app.get(/^\/(download|Download)\/([^/]+\.apk)$/i, (req, res) => {
    const rawName = decodeURIComponent(String(req.params[1] || ''));
    if (!rawName || rawName.includes('/') || rawName.includes('\\') || rawName.includes('..')) {
      res.status(400).type('text/plain').send('Nama file APK tidak valid.');
      return;
    }
    const candidates = ['download', 'Download'].map((dir) =>
      path.resolve(__dirname, 'public', dir, rawName)
    );
    const allowedBases = ['download', 'Download'].map((dir) =>
      path.resolve(__dirname, 'public', dir) + path.sep
    );
    const foundPath = candidates.find(
      (p, idx) => p.startsWith(allowedBases[idx]) && fs.existsSync(p) && fs.statSync(p).isFile()
    );
    if (!foundPath) {
      res.status(404).type('text/plain').send('File APK tidak ditemukan di folder public/download/ atau public/Download/.');
      return;
    }
    const safeName = rawName.replace(/[^a-zA-Z0-9._ -]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(foundPath);
  });

  app.get('/api/agent/download/android-project-zip', (req, res) => {
    const projectDir = path.resolve(__dirname, 'android-tv-agent');
    if (!fs.existsSync(projectDir)) {
      res.status(404).json({
        error: 'Folder android-tv-agent belum tersedia di server. Salin folder android-tv-agent dari paket DisplayGrid ke direktori server PC Anda.',
      });
      return;
    }

    let requestedServer = 'https://astonim.my.id';
    if (typeof req.query.server === 'string' && req.query.server.trim()) {
      try {
        const parsed = new URL(req.query.server.trim());
        const isLocal =
          parsed.hostname === 'localhost' ||
          parsed.hostname === '127.0.0.1' ||
          parsed.hostname.endsWith('.local');
        if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !isLocal) {
          requestedServer = parsed.origin;
        }
      } catch {
        // fallback to default URL
      }
    }

    const entries = collectDirectoryEntries(projectDir, 'android-tv-agent', (relPath, content) => {
      if (relPath.endsWith('strings.xml') && requestedServer) {
        const updated = content
          .toString('utf8')
          .replace('https://YOUR-DISPLAYGRID-SERVER-URL', requestedServer)
          .replace('https://aston-inn-mataram-dashboard.mataramit.workers.dev', requestedServer)
          .replace('https://astonim.my.id', requestedServer);
        return Buffer.from(updated, 'utf8');
      }
      if (relPath.endsWith('.bat')) {
        return Buffer.from(content.toString('utf8').replace(/\r?\n/g, '\r\n'), 'utf8');
      }
      return content;
    });

    const zipBuffer = buildZipBuffer(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="DisplayGridAgent-AndroidProject.zip"');
    res.send(zipBuffer);
  });

  app.get('/api/agent/download/android-agent', (_req, res) => {
    const filePath = path.resolve(__dirname, 'android-tv-agent/app/src/main/java/com/displaygrid/agent/AgentForegroundService.kt');
    if (!fs.existsSync(filePath)) {
      res.status(404).json({
        error: 'File AgentForegroundService.kt belum tersedia di server. Salin folder android-tv-agent ke direktori server PC Anda.',
      });
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="AgentForegroundService.kt"');
    res.send(fs.readFileSync(filePath, 'utf8'));
  });

  app.get('/api/agent/download/provision-script', (_req, res) => {
    res.setHeader('Content-Type', 'text/x-shellscript; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="provision-hotel-tv.sh"');
    res.send(PROVISION_SCRIPT);
  });

  app.get('/api/agent/download/lan-relay', (_req, res) => {
    const filePath = path.resolve(__dirname, 'hotel-adb-relay.mjs');
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File hotel-adb-relay.mjs tidak ditemukan.' });
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="hotel-adb-relay.mjs"');
    res.send(fs.readFileSync(filePath, 'utf8'));
  });

  app.get('/api/agent/download/start-grid-bat', (_req, res) => {
    const filePath = path.resolve(__dirname, 'start-displaygrid.bat');
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File start-displaygrid.bat belum tersedia di server. Salin file .bat DisplayGrid ke direktori server PC Anda.' });
      return;
    }
    const content = fs.readFileSync(filePath, 'utf8').replace(/\r?\n/g, '\r\n');
    res.setHeader('Content-Type', 'application/bat; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="start-displaygrid.bat"');
    res.send(content);
  });

  app.get('/api/agent/download/start-relay-bat', (_req, res) => {
    const filePath = path.resolve(__dirname, 'start-adb-relay.bat');
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File start-adb-relay.bat belum tersedia di server. Salin file .bat DisplayGrid ke direktori server PC Anda.' });
      return;
    }
    const content = fs.readFileSync(filePath, 'utf8').replace(/\r?\n/g, '\r\n');
    res.setHeader('Content-Type', 'application/bat; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="start-adb-relay.bat"');
    res.send(content);
  });

  app.get('/api/agent/download/start-tunnel-bat', (_req, res) => {
    const filePath = path.resolve(__dirname, 'start-public-tunnel.bat');
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File start-public-tunnel.bat belum tersedia di server. Salin file .bat DisplayGrid ke direktori server PC Anda.' });
      return;
    }
    const content = fs.readFileSync(filePath, 'utf8').replace(/\r?\n/g, '\r\n');
    res.setHeader('Content-Type', 'application/bat; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="start-public-tunnel.bat"');
    res.send(content);
  });

  app.get('/api/agent/download/provision-bat', (_req, res) => {
    const filePath = path.resolve(__dirname, 'android-tv-agent/provision-tv-adb.bat');
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File provision-tv-adb.bat belum tersedia di folder android-tv-agent.' });
      return;
    }
    const content = fs.readFileSync(filePath, 'utf8').replace(/\r?\n/g, '\r\n');
    res.setHeader('Content-Type', 'application/bat; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="provision-tv-adb.bat"');
    res.send(content);
  });

  app.patch('/api/devices/:id', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { id } = req.params;
    const { newId, name, location, floor, groupId, model, ipAddress, adbTarget } = req.body ?? {};
    try {
      const device = fleetStore.updateDeviceDetails(id, {
        newId,
        name,
        location,
        floor,
        groupId,
        model,
        ipAddress,
        adbTarget,
      });
      if (!device) {
        res.status(404).json({ error: 'Device not found' });
        return;
      }
      void fleetStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({ ok: true, device });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update TV' });
    }
  });

  app.delete('/api/devices/:id', requireMenuPermission('dashboard-tv'), (req, res) => {
    const authUser = (
      req as express.Request & { authUser?: ResolvedSessionUser }
    ).authUser;
    const actor = authUser?.name || authUser?.email || 'admin@hotel.local';
    const removed = fleetStore.deleteDevice(String(req.params.id || '').trim(), actor);
    if (!removed) {
      res.status(404).json({ error: 'TV tidak ditemukan.' });
      return;
    }
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, deletedId: removed.id });
  });

  app.post('/api/fleet/bulk-delete', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { deviceIds } = req.body ?? {};
    if (!Array.isArray(deviceIds) || deviceIds.length === 0) {
      res.status(400).json({ error: 'deviceIds array is required' });
      return;
    }
    const authUser = (
      req as express.Request & { authUser?: ResolvedSessionUser }
    ).authUser;
    const actor = authUser?.name || authUser?.email || 'admin@hotel.local';
    const deletedCount = fleetStore.deleteDevices(
      deviceIds.map((id) => String(id || '').trim()).filter(Boolean),
      actor
    );
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, deletedCount });
  });

  app.post('/api/devices/:id/wifi', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { id } = req.params;
    const { ssid = 'Smart', security = 'WPA2-PSK', band = '2.4 GHz', passphrase = 'brilliant' } = req.body ?? {};
    if (!ssid || typeof ssid !== 'string') {
      res.status(400).json({ error: 'ssid is required' });
      return;
    }
    try {
      const updated = fleetStore.switchWifi([id], ssid.trim(), security, band, 'admin@hotel.local', typeof passphrase === 'string' ? passphrase : 'brilliant');
      if (updated.length === 0) {
        res.status(404).json({ error: 'Device not found' });
        return;
      }
      res.json({ ok: true, device: updated[0] });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Perubahan Wi-Fi dikunci.' });
    }
  });

  app.post('/api/fleet/bulk-wifi', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { deviceIds, ssid = 'Smart', security = 'WPA2-PSK', band = '2.4 GHz', passphrase = 'brilliant' } = req.body ?? {};
    if (!Array.isArray(deviceIds) || !ssid) {
      res.status(400).json({ error: 'deviceIds and ssid are required' });
      return;
    }
    const updated = fleetStore.switchWifi(deviceIds, String(ssid).trim(), security, band, 'admin@hotel.local', typeof passphrase === 'string' ? passphrase : 'brilliant');
    res.json({ ok: true, updatedCount: updated.length });
  });

  app.post('/api/devices/:id/lock', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { id } = req.params;
    const updated = fleetStore.updateLockPolicy([id], req.body ?? {});
    if (updated.length === 0) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, device: updated[0] });
  });

  app.post('/api/fleet/bulk-lock', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { deviceIds, policy } = req.body ?? {};
    if (!Array.isArray(deviceIds) || !policy) {
      res.status(400).json({ error: 'deviceIds and policy are required' });
      return;
    }
    const updated = fleetStore.updateLockPolicy(deviceIds, policy);
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, updatedCount: updated.length });
  });

  app.delete('/api/devices/:id/apps/:packageName', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { id, packageName } = req.params;
    const result = fleetStore.uninstallApp([id], decodeURIComponent(packageName));
    if (result.removedCount === 0) {
      res.status(404).json({ error: 'Removable app not found on device' });
      return;
    }
    res.json({ ok: true, ...result });
  });

  app.post('/api/fleet/bulk-uninstall', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { deviceIds, packageName } = req.body ?? {};
    if (!Array.isArray(deviceIds) || !packageName) {
      res.status(400).json({ error: 'deviceIds and packageName are required' });
      return;
    }
    const result = fleetStore.uninstallApp(deviceIds, packageName);
    res.json({ ok: true, ...result });
  });

  app.post('/api/devices/:id/apps/:packageName/clear-data', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { id, packageName } = req.params;
    const decodedPkg = decodeURIComponent(packageName);
    if (isForceLogoutExcludedPackage(decodedPkg)) {
      res.status(400).json({ error: 'YouTube and Spotify are excluded from clear data / force logout' });
      return;
    }
    const result = fleetStore.clearAppData([id], decodedPkg);
    if (result.clearedCount === 0) {
      res.status(404).json({ error: 'App not found on device' });
      return;
    }
    res.json({ ok: true, ...result });
  });

  app.post('/api/fleet/bulk-clear-data', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { deviceIds, packageName } = req.body ?? {};
    if (!Array.isArray(deviceIds) || !packageName) {
      res.status(400).json({ error: 'deviceIds and packageName are required' });
      return;
    }
    if (isForceLogoutExcludedPackage(String(packageName))) {
      res.status(400).json({ error: 'YouTube and Spotify are excluded from clear data / force logout' });
      return;
    }
    const result = fleetStore.clearAppData(deviceIds, packageName);
    res.json({ ok: true, ...result });
  });

  app.post('/api/devices/:id/checkout-reset', requireMenuPermission('dashboard-tv'), (req, res) => {
    const result = fleetStore.checkoutResetDevices([req.params.id]);
    if (result.devicesReset === 0) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    res.json({ ok: true, ...result });
  });

  app.post('/api/fleet/bulk-checkout-reset', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { deviceIds } = req.body ?? {};
    if (!Array.isArray(deviceIds) || deviceIds.length === 0) {
      res.status(400).json({ error: 'deviceIds array is required' });
      return;
    }
    const result = fleetStore.checkoutResetDevices(deviceIds);
    res.json({ ok: true, ...result });
  });

  app.post('/api/devices/:id/action', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { id } = req.params;
    const { action } = req.body ?? {};
    const allowed = ['reboot', 'clear_cache', 'refresh_dashboard', 'simulate_fault', 'restore_online'];
    if (!allowed.includes(action)) {
      res.status(400).json({ error: 'Invalid device action' });
      return;
    }
    const updated = fleetStore.performDeviceAction([id], action);
    if (updated.length === 0) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    res.json({ ok: true, device: updated[0] });
  });

  app.post('/api/fleet/bulk-action', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { deviceIds, action } = req.body ?? {};
    if (!Array.isArray(deviceIds) || !action) {
      res.status(400).json({ error: 'deviceIds and action are required' });
      return;
    }
    const updated = fleetStore.performDeviceAction(deviceIds, action);
    res.json({ ok: true, updatedCount: updated.length });
  });

  app.post('/api/fleet/assign-group', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { deviceIds, groupId } = req.body ?? {};
    if (!Array.isArray(deviceIds) || !groupId) {
      res.status(400).json({ error: 'deviceIds and groupId are required' });
      return;
    }
    fleetStore.assignGroup(deviceIds, groupId);
    res.json({ ok: true });
  });

  app.post('/api/groups', requireMenuPermission('dashboard-tv'), (req, res) => {
    const { name, floorZone, description, defaultSsid, defaultDashboardTitle, enforceSettingsLock } = req.body ?? {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Group name is required' });
      return;
    }
    try {
      const grp = fleetStore.createGroup({
        name: name.trim(),
        floorZone: typeof floorZone === 'string' && floorZone.trim() ? floorZone.trim() : 'Building Main',
        description: typeof description === 'string' ? description : '',
        defaultSsid: typeof defaultSsid === 'string' && defaultSsid.trim() ? defaultSsid.trim() : 'Smart',
        defaultDashboardTitle:
          typeof defaultDashboardTitle === 'string' && defaultDashboardTitle.trim()
            ? defaultDashboardTitle.trim()
            : 'Daily KPI Board',
        enforceSettingsLock: Boolean(enforceSettingsLock),
      });
      void fleetStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({ ok: true, group: grp });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create group' });
    }
  });

  app.patch('/api/groups/:id', requireMenuPermission('dashboard-tv'), (req, res) => {
    try {
      const grp = fleetStore.updateGroup(String(req.params.id || '').trim(), req.body ?? {});
      if (!grp) {
        res.status(404).json({ error: 'Group tidak ditemukan.' });
        return;
      }
      void fleetStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({ ok: true, group: grp });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memperbarui group' });
    }
  });

  app.delete('/api/groups/:id', requireMenuPermission('dashboard-tv'), (req, res) => {
    try {
      const result = fleetStore.deleteGroup(String(req.params.id || '').trim());
      if (!result.deleted) {
        res.status(404).json({ error: 'Group tidak ditemukan.' });
        return;
      }
      void fleetStore.autoSyncToGoogleSheetsIfEnabled();
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menghapus group' });
    }
  });

  app.post('/api/groups/:id/policy', requireMenuPermission('dashboard-tv'), (req, res) => {
    fleetStore.applyGroupPolicy(req.params.id, req.body ?? {});
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true });
  });

  app.post('/api/schedules', requireMenuPermission('dashboard-tv'), (req, res) => {
    const body = req.body ?? {};
    if (!body.name || !body.dashboardTitle || !Array.isArray(body.targetIds) || body.targetIds.length === 0) {
      res.status(400).json({ error: 'name, dashboardTitle, and targetIds are required' });
      return;
    }
    const sch = fleetStore.createSchedule({
      name: body.name,
      dashboardTitle: body.dashboardTitle,
      contentUrl: body.contentUrl || 'https://bi.hotel.internal/boards/custom',
      dataSourceId: body.dataSourceId || 'api-erp',
      targetType: body.targetType || 'group',
      targetIds: body.targetIds,
      startTime: body.startTime || '08:00',
      endTime: body.endTime || '18:00',
      days: Array.isArray(body.days) && body.days.length > 0 ? body.days : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      refreshIntervalSec: Number(body.refreshIntervalSec) || 60,
      priority: body.priority || 'normal',
      active: body.active !== false,
    });
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, schedule: sch });
  });

  app.post('/api/schedules/:id/toggle', requireMenuPermission('dashboard-tv'), (req, res) => {
    fleetStore.toggleSchedule(req.params.id);
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true });
  });

  app.post('/api/schedules/:id/push', requireMenuPermission('dashboard-tv'), (req, res) => {
    const pushedCount = fleetStore.pushSchedule(req.params.id);
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, pushedCount });
  });

  app.delete('/api/schedules/:id', requireMenuPermission('dashboard-tv'), (req, res) => {
    fleetStore.deleteSchedule(req.params.id);
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true });
  });

  app.post('/api/alerts/:id/acknowledge', requireMenuPermission('dashboard-tv'), (req, res) => {
    fleetStore.acknowledgeAlert(req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/alerts/acknowledge-all', requireMenuPermission('dashboard-tv'), (_req, res) => {
    fleetStore.acknowledgeAllAlerts();
    res.json({ ok: true });
  });

  app.post('/api/integrations', requireMenuPermission('dashboard-tv'), (req, res) => {
    const body = req.body ?? {};
    if (!body.name || !body.endpointUrl) {
      res.status(400).json({ error: 'name and endpointUrl are required' });
      return;
    }
    const ds = fleetStore.createIntegration({
      name: body.name,
      provider: body.provider || 'Custom REST API',
      endpointUrl: body.endpointUrl,
      method: body.method || 'GET',
      authHeader: body.authHeader || 'Bearer ••••••••',
      syncIntervalSec: Number(body.syncIntervalSec) || 60,
      mappedMetricLabel: body.mappedMetricLabel || 'Primary KPI',
    });
    void fleetStore.autoSyncToGoogleSheetsIfEnabled();
    res.json({ ok: true, integration: ds });
  });

  app.post('/api/integrations/:id/sync', requireMenuPermission('dashboard-tv'), (req, res) => {
    const ds = fleetStore.syncIntegration(req.params.id, req.body?.payload);
    if (!ds) {
      res.status(404).json({ error: 'Integration not found' });
      return;
    }
    res.json({ ok: true, integration: ds });
  });

  app.post('/api/webhook/kpi-push', (req, res) => {
    const { integrationId = 'api-erp', payload } = req.body ?? {};
    const ds = fleetStore.syncIntegration(integrationId, payload, 'External KPI Webhook');
    if (!ds) {
      res.status(404).json({ error: 'Target integrationId not found' });
      return;
    }
    res.json({
      ok: true,
      message: `Synced payload to dashboards linked with ${ds.name}`,
      latestPayload: ds.latestPayload,
    });
  });

  const dispatchedTvAlertIds = new Set<string>(
    fleetStore.getSnapshot().alerts.map((a) => a.id)
  );
  fleetStore.subscribe((event, payload) => {
    if (event === 'snapshot' && payload && typeof payload === 'object') {
      const snap = payload as {
        alerts?: Array<{
          id: string;
          deviceId: string;
          deviceName: string;
          severity: string;
          message: string;
          acknowledged: boolean;
        }>;
      };
      const fresh = (snap.alerts ?? [])
        .slice(0, 5)
        .filter(
          (a) =>
            !a.acknowledged &&
            a.id.startsWith('alt-offline-7d-') &&
            !dispatchedTvAlertIds.has(a.id)
        );
      for (const alt of fresh) {
        dispatchedTvAlertIds.add(alt.id);
        if (dispatchedTvAlertIds.size > 500) {
          const oldest = dispatchedTvAlertIds.values().next().value;
          if (oldest) dispatchedTvAlertIds.delete(oldest);
        }
        void dispatchPushToUsers(
          (u) => u.isOwner || u.permissions.includes('dashboard-tv'),
          {
            id: `tv-alert:${alt.id}`,
            category: 'tv_alert',
            severity: 'warning',
            title: `TV Offline > 7 Hari: ${alt.deviceName}`,
            body: alt.message,
            tag: `tv-offline-7d-${alt.deviceId}`,
            targetTab: 'it',
            targetSubTab: 'dashboard-tv',
          }
        );
      }
    }
  });

  setInterval(() => {
    fleetStore.tickTelemetry();
  }, 4000);

  // Auto-dispatch HK PA WA Approval (or empty-workflow notice when 0 areas filled) at End Shift + 1 Hour (WITA)
  let hkAutoSweepRunning = false;
  const runHkPaAutoApprovalSweep = async () => {
    if (hkAutoSweepRunning) return;
    hkAutoSweepRunning = true;
    try {
      const now = new Date();
      const todayWita = getHkWitaDateAndTime(now).hkDate;
      const yesterdayWita = getHkWitaDateAndTime(
        new Date(now.getTime() - 24 * 60 * 60 * 1000)
      ).hkDate;
      const dates = [yesterdayWita, todayWita];
      const shifts: Array<'pagi' | 'sore' | 'malam'> = ['pagi', 'sore', 'malam'];

      for (const reportDate of dates) {
        for (const shift of shifts) {
          const sentKey = `${reportDate}__${shift}`;
          if (hkStore.hasAutoApprovalBeenSent(sentKey)) continue;
          const cutoff = hkStore.getShiftCutoffInfo(reportDate, shift, now);
          if (!cutoff.isPastCutoff) continue;
          const summary = hkStore.computeShiftSummary(reportDate, shift);
          if (summary.approval) continue;

          if (summary.submittedCount < 1) {
            const matcher = matchesWaRuleRecipient(
              'hk_pa',
              (u) => u.isOwner || u.permissions.includes('hk-leader')
            );
            const waLeaders = usersStore.findApprovalLeaderPhones(matcher);
            if (waLeaders.length === 0) {
              hkStore.markAutoApprovalSent(sentKey);
              continue;
            }
            const cfg = usersStore.getApprovalEmailConfig();
            const waGateway = foStore.getWaGatewayConfig();
            const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(
              /\/+$/,
              ''
            );
            const envFallback = {
              fonnteToken: process.env.FONNTE_TOKEN,
              webhookUrl: process.env.WA_GATEWAY_URL,
              webhookToken: process.env.WA_GATEWAY_TOKEN,
            };
            const message = [
              '*⚠️ Info: Workflow HK PA Tidak Berjalan*',
              `Tanggal Laporan: ${reportDate}`,
              `Shift: ${summary.shiftLabel} (${cutoff.windowLabel})`,
              `Progress: 0 / ${summary.totalAreas} area (0%)`,
              `Batas Edit: ${cutoff.cutoffTimeWita} (Otomatis Terkunci)`,
              '',
              'Tidak ada checklist HK Public Area yang dikerjakan pada shift ini, sehingga *tidak ada permintaan approval* yang dikirim.',
              'Mohon tindak lanjut tim Housekeeping.',
              '',
              `Buka Dashboard: ${baseUrl}`,
            ].join('\n');
            const results = await Promise.allSettled(
              waLeaders.map((leader) =>
                sendDirectWhatsAppText({
                  targetPhone: leader.phone,
                  message,
                  gateway: waGateway,
                  envFallback,
                })
              )
            );
            const anySent = results.some(
              (r) => r.status === 'fulfilled' && r.value.ok
            );
            if (anySent) {
              hkStore.markAutoApprovalSent(sentKey);
            }
            continue;
          }

          // Mark sent first to guarantee single dispatch per shift+date
          hkStore.markAutoApprovalSent(sentKey);
          const captureBlock = hkStore.buildShiftCaptureBlock(reportDate, shift);
          await sendApprovalEmailForTarget({
            type: 'hk_pa',
            targetId: sentKey,
            meta: sentKey,
            badge: 'HK Public Area Approval',
            title: `Siap Approve HK PA · ${summary.shiftLabel}`,
            summary: `HK PA ${summary.shiftLabel} tanggal ${reportDate} (${summary.submittedCount}/${summary.totalAreas} area)`,
            subject: `[Aston Inn] Approval HK PA ${summary.shiftLabel} · ${reportDate}`,
            rows: [
              { label: 'Tanggal Laporan', value: reportDate },
              { label: 'Shift', value: `${summary.shiftLabel} (${cutoff.windowLabel})` },
              { label: 'Area Terisi', value: `${summary.submittedCount} / ${summary.totalAreas} area` },
              { label: 'Jam Berakhir + 1 Jam', value: `${cutoff.cutoffTimeWita} (Terkunci)` },
            ],
            captureBlock,
            note: `Section berakhir pukul ${cutoff.endTimeWita} dan otomatis terkunci 1 jam kemudian (${cutoff.cutoffTimeWita}). Hanya pemilik akses HK Approver yang dapat mengubah/approve.`,
            matcher: matchesWaRuleRecipient(
              'hk_pa',
              (u) => u.isOwner || u.permissions.includes('hk-leader')
            ),
          });
        }
      }
    } finally {
      hkAutoSweepRunning = false;
    }
  };
  // Auto-dispatch Kitchen Store expiring/expired WA reminder based on IT -> WhatsApp rules (once per item/rule-day from 07:00 WITA)
  let kitchenWaSweepRunning = false;
  let kitchenWaLastFailAt = 0;
  const runKitchenExpiryWaReminderSweep = async () => {
    if (kitchenWaSweepRunning) return;
    if (Date.now() - kitchenWaLastFailAt < 15 * 60 * 1000) return;
    kitchenWaSweepRunning = true;
    try {
      const now = new Date();
      if (getKitchenWitaHour(now) < 7) return;
      const waRules = foStore.getWaNotificationRules();
      const targetDays = waRules.kitchenExpiryDays;
      const snap = kitchenStore.getSnapshot();
      const expiring = snap.items.filter(
        (it) =>
          it.status === 'active' &&
          it.qty > 0 &&
          it.daysLeft !== null &&
          (it.daysLeft < 0 || targetDays.includes(it.daysLeft))
      );
      if (expiring.length === 0) return;

      const sentKeyFor = (it: (typeof expiring)[number]) =>
        `${snap.todayDate}__${it.id}__${it.expiryDate || 'na'}__d${it.daysLeft}`;
      const unsent = expiring.filter(
        (it) => !kitchenStore.hasWaReminderBeenSent(sentKeyFor(it))
      );
      if (unsent.length === 0) return;

      const waGateway = foStore.getWaGatewayConfig();
      const leaders = usersStore.findApprovalLeaderPhones(
        matchesWaRuleRecipient('kitchen_expiry', isKitchenReminderLeader)
      );
      if (leaders.length === 0) return;

      const cfg = usersStore.getApprovalEmailConfig();
      const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(
        /\/+$/,
        ''
      );
      const envFallback = {
        fonnteToken: process.env.FONNTE_TOKEN,
        webhookUrl: process.env.WA_GATEWAY_URL,
        webhookToken: process.env.WA_GATEWAY_TOKEN,
      };

      const results = await Promise.allSettled(
        leaders.map((leader) => {
          const markUsedLinks: Record<string, string> = {};
          for (const it of unsent) {
            const token = signApprovalToken(
              {
                type: 'kitchen_used',
                targetId: it.id,
                meta: it.expiryDate || undefined,
                approverName: leader.name,
                approverEmail: leader.email || `wa:${leader.phone}`,
                summary: `${it.itemName}${it.expiryDate ? ` (Exp: ${it.expiryDate})` : ''}`,
              },
              cfg.secretToken
            );
            markUsedLinks[it.id] =
              `${baseUrl}/api/kitchen/mark-used?token=${encodeURIComponent(token)}`;
          }
          const message = buildKitchenExpiryWaMessage(
            unsent,
            snap.todayDate,
            baseUrl,
            { markUsedLinks, daysBeforeList: targetDays }
          );
          return sendDirectWhatsAppText({
            targetPhone: leader.phone,
            message,
            gateway: waGateway,
            envFallback,
          });
        })
      );
      const anySent = results.some(
        (r) => r.status === 'fulfilled' && r.value.ok
      );
      if (anySent) {
        kitchenStore.markWaRemindersSent(unsent.map(sentKeyFor));
        kitchenWaLastFailAt = 0;
      } else {
        kitchenWaLastFailAt = Date.now();
      }
    } catch {
      kitchenWaLastFailAt = Date.now();
    } finally {
      kitchenWaSweepRunning = false;
    }
  };

  setTimeout(() => {
    void runHkPaAutoApprovalSweep();
    void runKitchenExpiryWaReminderSweep();
    arcadeStore.ensureMonthlyRollover();
    void arcadeStore.ensurePackFresh({ apiKey: process.env.GEMINI_API_KEY });
  }, 5000);
  setInterval(() => {
    void runHkPaAutoApprovalSweep();
    void runKitchenExpiryWaReminderSweep();
    arcadeStore.ensureMonthlyRollover();
  }, 60_000);
  // Check 48-hour pack rotation every 15 minutes
  setInterval(() => {
    void arcadeStore.ensurePackFresh({ apiKey: process.env.GEMINI_API_KEY });
  }, 15 * 60_000);
  // Tick active Trivia / Tebak Gambar server timers every 500ms
  setInterval(() => {
    if (!arcadeStore.hasActivePlayingRooms()) return;
    const changed = arcadeStore.tick();
    for (const code of changed) {
      broadcastArcadeRoom(code);
    }
  }, 500);

  const httpServer = http.createServer(app);

  // Real-time WebSocket server for Break Arcade multiplayer rooms
  const arcadeWss = new WebSocketServer({ noServer: true });
  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (reqUrl.pathname !== '/api/arcade/ws') return;

      const cookies = parseCookieHeader(req.headers.cookie);
      const tokenParam = reqUrl.searchParams.get('token') || '';
      const rawToken = tokenParam || cookies[SESSION_COOKIE_NAME] || '';
      const payload = rawToken ? verifySessionToken(rawToken) : null;
      if (!payload) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      const user = resolveSessionUser(payload);
      if (!user.isRegistered || !user.isActive) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      arcadeWss.handleUpgrade(req, socket, head, (ws) => {
        const client: ArcadeWsClient = {
          ws,
          userId: getActorKeyForUser(user),
          roomCode: reqUrl.searchParams.get('room')?.toUpperCase() || undefined,
        };
        arcadeWsClients.add(client);

        const sendSync = () => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const room = client.roomCode
            ? arcadeStore.getRoomProjected(client.roomCode, client.userId)
            : null;
          ws.send(
            JSON.stringify({
              type: 'arcade:update',
              room,
              lobbyRooms: arcadeStore.getOverviewForUser(client.userId).lobbyRooms,
            })
          );
        };
        sendSync();

        let lastPttSpeakingAt = 0;
        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(String(raw || '{}')) as {
              type?: string;
              roomCode?: string;
              speaking?: boolean;
              targetUserId?: string;
              signal?: unknown;
              displayName?: string;
            };
            if (msg.type === 'subscribe') {
              client.roomCode = msg.roomCode
                ? String(msg.roomCode).trim().toUpperCase()
                : undefined;
              sendSync();
            } else if (msg.type === 'ping') {
              ws.send(JSON.stringify({ type: 'pong', now: Date.now() }));
            } else if (msg.type === 'ptt:speaking') {
              const now = Date.now();
              if (now - lastPttSpeakingAt < 120) return;
              lastPttSpeakingAt = now;
              const targetRoom = client.roomCode || (msg.roomCode ? String(msg.roomCode).trim().toUpperCase() : '');
              if (!targetRoom) return;
              const payload = JSON.stringify({
                type: 'ptt:speaking',
                roomCode: targetRoom,
                userId: client.userId,
                displayName: user.name,
                speaking: Boolean(msg.speaking),
                at: now,
              });
              for (const peer of arcadeWsClients) {
                if (peer.roomCode === targetRoom && peer.ws.readyState === WebSocket.OPEN) {
                  peer.ws.send(payload);
                }
              }
            } else if (msg.type === 'ptt:signal') {
              const targetRoom = client.roomCode || (msg.roomCode ? String(msg.roomCode).trim().toUpperCase() : '');
              if (!targetRoom || !msg.targetUserId) return;
              const payload = JSON.stringify({
                type: 'ptt:signal',
                roomCode: targetRoom,
                fromUserId: client.userId,
                fromName: user.name,
                signal: msg.signal,
              });
              for (const peer of arcadeWsClients) {
                if (
                  peer.roomCode === targetRoom &&
                  peer.userId === msg.targetUserId &&
                  peer.ws.readyState === WebSocket.OPEN
                ) {
                  peer.ws.send(payload);
                }
              }
            }
          } catch {
            // Ignore malformed client message
          }
        });

        ws.on('close', () => {
          arcadeWsClients.delete(client);
        });
        ws.on('error', () => {
          arcadeWsClients.delete(client);
        });
      });
    } catch {
      socket.destroy();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE) ||
      Boolean(process.env.APPLET_ID);
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr
          ? { hmr: false, ws: false, watch: null }
          : { hmr: { server: httpServer } }),
      },
      appType: 'spa',
    });
    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(`const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    if (style.parentNode) style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Aston Inn Mataram - Dashboard server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
