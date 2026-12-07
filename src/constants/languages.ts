import type { LanguageOption, MaleVoiceOption } from '../types';

export interface BilingualLanguage {
  code: string;
  shortCode: string;
  labelId: string;
  nativeLabel: string;
  speechCode: string;
  ttsCode: string;
}

export const BILINGUAL_LANGUAGES: BilingualLanguage[] = [
  {
    code: 'id',
    shortCode: 'ID',
    labelId: 'Indonesia',
    nativeLabel: 'Bahasa Indonesia',
    speechCode: 'id-ID',
    ttsCode: 'id',
  },
  {
    code: 'en',
    shortCode: 'EN',
    labelId: 'Inggris',
    nativeLabel: 'English',
    speechCode: 'en-US',
    ttsCode: 'en',
  },
  {
    code: 'ja',
    shortCode: 'JA',
    labelId: 'Jepang',
    nativeLabel: '日本語',
    speechCode: 'ja-JP',
    ttsCode: 'ja',
  },
  {
    code: 'ko',
    shortCode: 'KO',
    labelId: 'Korea',
    nativeLabel: '한국어',
    speechCode: 'ko-KR',
    ttsCode: 'ko',
  },
  {
    code: 'zh-CN',
    shortCode: 'ZH',
    labelId: 'Mandarin',
    nativeLabel: '中文',
    speechCode: 'zh-CN',
    ttsCode: 'zh-CN',
  },
  {
    code: 'ar',
    shortCode: 'AR',
    labelId: 'Arab',
    nativeLabel: 'العربية',
    speechCode: 'ar-SA',
    ttsCode: 'ar',
  },
  {
    code: 'nl',
    shortCode: 'NL',
    labelId: 'Belanda',
    nativeLabel: 'Nederlands',
    speechCode: 'nl-NL',
    ttsCode: 'nl',
  },
  {
    code: 'fr',
    shortCode: 'FR',
    labelId: 'Prancis',
    nativeLabel: 'Français',
    speechCode: 'fr-FR',
    ttsCode: 'fr',
  },
  {
    code: 'de',
    shortCode: 'DE',
    labelId: 'Jerman',
    nativeLabel: 'Deutsch',
    speechCode: 'de-DE',
    ttsCode: 'de',
  },
  {
    code: 'es',
    shortCode: 'ES',
    labelId: 'Spanyol',
    nativeLabel: 'Español',
    speechCode: 'es-ES',
    ttsCode: 'es',
  },
  {
    code: 'ru',
    shortCode: 'RU',
    labelId: 'Rusia',
    nativeLabel: 'Русский',
    speechCode: 'ru-RU',
    ttsCode: 'ru',
  },
  {
    code: 'ms',
    shortCode: 'MS',
    labelId: 'Melayu',
    nativeLabel: 'Bahasa Melayu',
    speechCode: 'ms-MY',
    ttsCode: 'ms',
  },
  {
    code: 'th',
    shortCode: 'TH',
    labelId: 'Thailand',
    nativeLabel: 'ไทย',
    speechCode: 'th-TH',
    ttsCode: 'th',
  },
  {
    code: 'vi',
    shortCode: 'VI',
    labelId: 'Vietnam',
    nativeLabel: 'Tiếng Việt',
    speechCode: 'vi-VN',
    ttsCode: 'vi',
  },
  {
    code: 'it',
    shortCode: 'IT',
    labelId: 'Italia',
    nativeLabel: 'Italiano',
    speechCode: 'it-IT',
    ttsCode: 'it',
  },
  {
    code: 'pt',
    shortCode: 'PT',
    labelId: 'Portugis',
    nativeLabel: 'Português',
    speechCode: 'pt-PT',
    ttsCode: 'pt',
  },
  {
    code: 'hi',
    shortCode: 'HI',
    labelId: 'Hindi',
    nativeLabel: 'हिन्दी',
    speechCode: 'hi-IN',
    ttsCode: 'hi',
  },
  {
    code: 'tr',
    shortCode: 'TR',
    labelId: 'Turki',
    nativeLabel: 'Türkçe',
    speechCode: 'tr-TR',
    ttsCode: 'tr',
  },
];

export function normalizeBilingualCode(raw?: string | null): string {
  if (!raw) return 'id';
  const trimmed = raw.trim();
  if (!trimmed) return 'id';
  const lower = trimmed.toLowerCase();
  if (lower === 'in' || lower.startsWith('id-') || lower.startsWith('in-')) {
    return 'id';
  }
  if (lower === 'zh' || lower.startsWith('zh-')) {
    return 'zh-CN';
  }
  const exact = BILINGUAL_LANGUAGES.find(
    (l) => l.code.toLowerCase() === lower
  );
  if (exact) return exact.code;
  const base = lower.split('-')[0];
  const byBase = BILINGUAL_LANGUAGES.find(
    (l) => l.code.toLowerCase().split('-')[0] === base
  );
  return byBase ? byBase.code : 'en';
}

export function getBilingualLanguageByCode(code?: string | null): BilingualLanguage {
  const norm = normalizeBilingualCode(code);
  return (
    BILINGUAL_LANGUAGES.find((l) => l.code === norm) ?? BILINGUAL_LANGUAGES[0]
  );
}

export const TARGET_LANGUAGES: LanguageOption[] = [
  { code: 'en', nameId: 'Inggris (English)', nativeName: 'English' },
  { code: 'id', nameId: 'Indonesia', nativeName: 'Bahasa Indonesia' },
  { code: 'ar', nameId: 'Arab (العربية)', nativeName: 'العربية' },
  { code: 'zh', nameId: 'Mandarin (中文)', nativeName: '中文' },
  { code: 'ja', nameId: 'Jepang (日本語)', nativeName: '日本語' },
  { code: 'ko', nameId: 'Korea (한국어)', nativeName: '한국어' },
  { code: 'fr', nameId: 'Prancis (Français)', nativeName: 'Français' },
  { code: 'de', nameId: 'Jerman (Deutsch)', nativeName: 'Deutsch' },
  { code: 'nl', nameId: 'Belanda (Nederlands)', nativeName: 'Nederlands' },
  { code: 'es', nameId: 'Spanyol (Español)', nativeName: 'Español' },
  { code: 'ru', nameId: 'Rusia (Русский)', nativeName: 'Русский' },
  { code: 'th', nameId: 'Thailand (ไทย)', nativeName: 'ไทย' },
  { code: 'it', nameId: 'Italia (Italiano)', nativeName: 'Italiano' },
  { code: 'ms', nameId: 'Melayu', nativeName: 'Bahasa Melayu' },
];

export const QUICK_LANGUAGE_CODES = ['en', 'id', 'ar', 'zh', 'ja', 'ko'];

export const MALE_VOICE_OPTIONS: {
  id: MaleVoiceOption;
  label: string;
  description: string;
}[] = [
  {
    id: 'Charon',
    label: 'Pria · Profesional',
    description: 'Suara pria ramah & jelas (standar resepsionis)',
  },
  {
    id: 'Fenrir',
    label: 'Pria · Tegas',
    description: 'Suara pria berwibawa & mantap',
  },
  {
    id: 'Puck',
    label: 'Pria · Energik',
    description: 'Suara pria ringan & bersahabat',
  },
];
