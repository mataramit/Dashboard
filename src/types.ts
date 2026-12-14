export type ConnectionState = 'online' | 'degraded' | 'offline' | 'checking';

export interface PmsStatusResult {
  ok: boolean;
  host: string;
  status: 'online' | 'degraded' | 'offline';
  latencyMs: number | null;
  httpLatencyMs: number | null;
  httpStatus: number | null;
  checkedAt: string;
  error?: string;
}

export type MaleVoiceOption = 'Charon' | 'Fenrir' | 'Puck';

export interface LanguageOption {
  code: string;
  nameId: string;
  nativeName: string;
}

export interface TranslationResponse {
  detectedLanguage: string;
  detectedLanguageCode: string;
  sourceText: string;
  translatedText: string;
  audioBase64?: string;
  audioMimeType?: string;
  voiceUsed: MaleVoiceOption;
}

export interface HistoryItem {
  id: string;
  createdAt: string;
  inputMode: 'voice' | 'text';
  detectedLanguage: string;
  detectedLanguageCode: string;
  targetLanguageCode: string;
  targetLanguageName: string;
  sourceText: string;
  translatedText: string;
  voiceUsed: MaleVoiceOption;
  isFavorite: boolean;
}

export type SignageTransitionType =
  | 'fade'
  | 'slide-left'
  | 'slide-up'
  | 'zoom'
  | 'none';

export interface SignageMediaItem {
  id: string;
  type: 'image' | 'video';
  url: string;
  driveFileId?: string;
  originalName: string;
  mimeType: string;
}

export interface SignageScreen {
  id: string;
  slug: string;
  propertyName: string;
  location: string;
  screenName: string;
  isEnabled: boolean;
  orientation: 'landscape' | 'portrait';
  fitMode: 'cover' | 'contain';
  muteVideo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SignageEvent {
  id: string;
  title: string;
  screenIds: string[];
  durationSeconds: number;
  transitionType: SignageTransitionType;
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
  isActive: boolean;
  mediaItems: SignageMediaItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SignageStatePayload {
  screens: SignageScreen[];
  events: SignageEvent[];
  connectedScreenSlugs: string[];
}

export interface ActivePlaylistSlide {
  id: string;
  eventId: string;
  eventTitle: string;
  type: 'image' | 'video';
  url: string;
  mimeType?: string;
  durationSeconds: number;
  transitionType: SignageTransitionType;
}

export interface PublicScreenPayload {
  screen: SignageScreen | null;
  slides: ActivePlaylistSlide[];
  serverTime: string;
}
