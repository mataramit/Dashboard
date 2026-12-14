import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Response } from 'express';
import type {
  ActivePlaylistSlide,
  PublicScreenPayload,
  SignageEvent,
  SignageMediaItem,
  SignageScreen,
  SignageStatePayload,
  SignageTransitionType,
} from '../src/types';
import {
  isSignageEventCurrentlyActive,
  normalizeSignageDate,
  normalizeSignageHHMM,
} from '../src/utils/signageScheduleUtils';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DB_FILE = path.join(DATA_DIR, 'signage-db.json');

interface SignageDatabase {
  screens: SignageScreen[];
  events: SignageEvent[];
}

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function createInitialSeed(): SignageDatabase {
  const now = new Date().toISOString();
  return {
    screens: [
      {
        id: 'scr-lobi-1',
        slug: 'lobi-utama-tv-1',
        propertyName: 'Aston Inn Mataram',
        location: 'Lobi Utama',
        screenName: 'TV Lobi Utama 1',
        isEnabled: true,
        orientation: 'landscape',
        fitMode: 'cover',
        muteVideo: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'scr-lobi-2',
        slug: 'lobi-utama-tv-2',
        propertyName: 'Aston Inn Mataram',
        location: 'Lobi Utama',
        screenName: 'TV Lobi Utama 2',
        isEnabled: true,
        orientation: 'landscape',
        fitMode: 'cover',
        muteVideo: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    events: [],
  };
}

function loadDatabase(): SignageDatabase {
  ensureDirectories();
  if (!fs.existsSync(DB_FILE)) {
    const seed = createInitialSeed();
    saveDatabase(seed);
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<SignageDatabase>;
    return {
      screens: Array.isArray(parsed.screens) ? parsed.screens : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
    };
  } catch {
    const seed = createInitialSeed();
    saveDatabase(seed);
    return seed;
  }
}

function saveDatabase(db: SignageDatabase): void {
  ensureDirectories();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

let db: SignageDatabase = loadDatabase();

// SSE clients map: channel ('__admin__' or screen slug) -> Set of Express Responses
const sseChannels = new Map<string, Set<Response>>();

export function getConnectedScreenSlugs(): string[] {
  const active: string[] = [];
  for (const [channel, clients] of sseChannels.entries()) {
    if (channel !== '__admin__' && clients.size > 0) {
      active.push(channel);
    }
  }
  return active;
}

export function getSignageState(): SignageStatePayload {
  return {
    screens: db.screens,
    events: db.events,
    connectedScreenSlugs: getConnectedScreenSlugs(),
  };
}

export function getSignageSnapshotForSync(): {
  screens: SignageScreen[];
  events: SignageEvent[];
} {
  return {
    screens: db.screens,
    events: db.events,
  };
}

export function restoreSignageFromSync(input: {
  screens?: SignageScreen[];
  events?: SignageEvent[];
}): { screens: number; events: number } {
  const nextScreens = Array.isArray(input.screens)
    ? input.screens.filter(
        (s) => s && typeof s.id === 'string' && typeof s.slug === 'string'
      )
    : db.screens;
  const nextEvents = Array.isArray(input.events)
    ? input.events.filter(
        (e) => e && typeof e.id === 'string' && typeof e.title === 'string'
      )
    : db.events;

  db = {
    screens: nextScreens,
    events: nextEvents,
  };
  saveDatabase(db);
  broadcastSignageUpdates();
  return { screens: nextScreens.length, events: nextEvents.length };
}

function isEventCurrentlyActive(event: SignageEvent, nowMs: number): boolean {
  return isSignageEventCurrentlyActive(event, nowMs);
}

export function getPublicScreenPayload(slug: string): PublicScreenPayload {
  const screen = db.screens.find((s) => s.slug === slug) || null;
  const nowIso = new Date().toISOString();

  if (!screen || !screen.isEnabled) {
    return {
      screen,
      slides: [],
      serverTime: nowIso,
    };
  }

  const nowMs = Date.now();
  const activeEvents = db.events.filter(
    (ev) => ev.screenIds.includes(screen.id) && isEventCurrentlyActive(ev, nowMs)
  );

  const slides: ActivePlaylistSlide[] = [];
  for (const ev of activeEvents) {
    for (const media of ev.mediaItems) {
      const isVideo =
        media.type === 'video' ||
        (media.mimeType || '').toLowerCase().startsWith('video/') ||
        /\.(mp4|webm|mov|m4v)$/i.test(media.originalName || '');
      slides.push({
        id: `${ev.id}-${media.id}`,
        eventId: ev.id,
        eventTitle: ev.title,
        type: isVideo ? 'video' : 'image',
        url: media.url,
        ...(media.mimeType ? { mimeType: media.mimeType } : {}),
        durationSeconds: Math.max(2, Number(ev.durationSeconds) || 8),
        transitionType: ev.transitionType || 'fade',
      });
    }
  }

  return {
    screen,
    slides,
    serverTime: nowIso,
  };
}

function sendSseEvent(res: Response, eventName: string, data: unknown): void {
  try {
    res.write(`event: ${eventName}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  } catch {
    // Client disconnected
  }
}

export function broadcastAdminState(): void {
  const adminClients = sseChannels.get('__admin__');
  if (!adminClients || adminClients.size === 0) return;
  const payload = getSignageState();
  for (const res of adminClients) {
    sendSseEvent(res, 'state', payload);
  }
}

export function broadcastSignageUpdates(): void {
  for (const [channel, clients] of sseChannels.entries()) {
    if (clients.size === 0) continue;
    if (channel === '__admin__') {
      const payload = getSignageState();
      for (const res of clients) {
        sendSseEvent(res, 'state', payload);
      }
    } else {
      const payload = getPublicScreenPayload(channel);
      for (const res of clients) {
        sendSseEvent(res, 'playlist', payload);
      }
    }
  }
}

export function registerSseClient(channel: string, res: Response): void {
  let set = sseChannels.get(channel);
  if (!set) {
    set = new Set();
    sseChannels.set(channel, set);
  }
  set.add(res);

  if (channel === '__admin__') {
    sendSseEvent(res, 'state', getSignageState());
  } else {
    sendSseEvent(res, 'playlist', getPublicScreenPayload(channel));
    broadcastAdminState();
  }
}

export function unregisterSseClient(channel: string, res: Response): void {
  const set = sseChannels.get(channel);
  if (set) {
    set.delete(res);
    if (set.size === 0) {
      sseChannels.delete(channel);
    }
  }
  if (channel !== '__admin__') {
    broadcastAdminState();
  }
}

function generateUniqueSlug(location: string, screenName: string, excludeId?: string): string {
  const base = `${location}-${screenName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'screen';

  let candidate = base;
  let counter = 2;
  while (
    db.screens.some(
      (s) => s.slug === candidate && (!excludeId || s.id !== excludeId)
    )
  ) {
    candidate = `${base}-${counter}`;
    counter++;
  }
  return candidate;
}

export function createScreen(input: {
  propertyName: string;
  location: string;
  screenName: string;
  isEnabled?: boolean;
  orientation?: 'landscape' | 'portrait';
  fitMode?: 'cover' | 'contain';
  muteVideo?: boolean;
}): SignageScreen {
  const now = new Date().toISOString();
  const id = `scr-${crypto.randomUUID().slice(0, 8)}`;
  const propertyName = input.propertyName.trim() || 'Aston Inn Mataram';
  const location = input.location.trim();
  const screenName = input.screenName.trim();
  const slug = generateUniqueSlug(location, screenName);

  const screen: SignageScreen = {
    id,
    slug,
    propertyName,
    location,
    screenName,
    isEnabled: input.isEnabled ?? true,
    orientation: input.orientation === 'portrait' ? 'portrait' : 'landscape',
    fitMode: input.fitMode === 'contain' ? 'contain' : 'cover',
    muteVideo: input.muteVideo ?? true,
    createdAt: now,
    updatedAt: now,
  };

  db.screens = [...db.screens, screen];
  saveDatabase(db);
  broadcastSignageUpdates();
  return screen;
}

export function updateScreen(
  id: string,
  patch: Partial<{
    propertyName: string;
    location: string;
    screenName: string;
    isEnabled: boolean;
    orientation: 'landscape' | 'portrait';
    fitMode: 'cover' | 'contain';
    muteVideo: boolean;
  }>
): SignageScreen | null {
  const idx = db.screens.findIndex((s) => s.id === id);
  if (idx === -1) return null;

  const existing = db.screens[idx];
  const updated: SignageScreen = {
    ...existing,
    ...(patch.propertyName !== undefined
      ? { propertyName: patch.propertyName.trim() || 'Aston Inn Mataram' }
      : {}),
    ...(patch.location !== undefined
      ? { location: patch.location.trim() || existing.location }
      : {}),
    ...(patch.screenName !== undefined
      ? { screenName: patch.screenName.trim() || existing.screenName }
      : {}),
    ...(patch.isEnabled !== undefined ? { isEnabled: Boolean(patch.isEnabled) } : {}),
    ...(patch.orientation !== undefined
      ? { orientation: patch.orientation === 'portrait' ? 'portrait' : 'landscape' }
      : {}),
    ...(patch.fitMode !== undefined
      ? { fitMode: patch.fitMode === 'contain' ? 'contain' : 'cover' }
      : {}),
    ...(patch.muteVideo !== undefined ? { muteVideo: Boolean(patch.muteVideo) } : {}),
    updatedAt: new Date().toISOString(),
  };

  db.screens[idx] = updated;
  saveDatabase(db);
  broadcastSignageUpdates();
  return updated;
}

export function deleteScreen(id: string): boolean {
  const exists = db.screens.some((s) => s.id === id);
  if (!exists) return false;

  db.screens = db.screens.filter((s) => s.id !== id);
  db.events = db.events.map((ev) => ({
    ...ev,
    screenIds: ev.screenIds.filter((sid) => sid !== id),
  }));
  saveDatabase(db);
  broadcastSignageUpdates();
  return true;
}

const VALID_TRANSITIONS = new Set<SignageTransitionType>([
  'fade',
  'slide-left',
  'slide-up',
  'zoom',
  'none',
]);

function sanitizeTransition(val?: string): SignageTransitionType {
  if (val && VALID_TRANSITIONS.has(val as SignageTransitionType)) {
    return val as SignageTransitionType;
  }
  return 'fade';
}

export function safeDeleteUnreferencedUploads(urlsToCheck: string[]): void {
  const stillUsed = new Set<string>();
  for (const ev of db.events) {
    for (const item of ev.mediaItems) {
      stillUsed.add(item.url);
    }
  }

  for (const url of urlsToCheck) {
    if (stillUsed.has(url)) continue;
    if (!url.startsWith('/uploads/')) continue;
    const filename = path.basename(url);
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) continue;
    if (fs.existsSync(resolved)) {
      try {
        fs.unlinkSync(resolved);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

export function createEvent(input: {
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
}): SignageEvent {
  const now = new Date().toISOString();
  const event: SignageEvent = {
    id: `evt-${crypto.randomUUID().slice(0, 8)}`,
    title: input.title.trim(),
    screenIds: Array.isArray(input.screenIds) ? input.screenIds : [],
    durationSeconds: Math.min(300, Math.max(2, Number(input.durationSeconds) || 8)),
    transitionType: sanitizeTransition(input.transitionType),
    startDate: normalizeSignageDate(input.startDate),
    endDate: normalizeSignageDate(input.endDate),
    startTime: normalizeSignageHHMM(input.startTime),
    endTime: normalizeSignageHHMM(input.endTime),
    isActive: Boolean(input.isActive),
    mediaItems: Array.isArray(input.mediaItems) ? input.mediaItems : [],
    createdAt: now,
    updatedAt: now,
  };

  db.events = [event, ...db.events];
  saveDatabase(db);
  broadcastSignageUpdates();
  return event;
}

export function updateEvent(
  id: string,
  patch: Partial<{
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
  }>
): SignageEvent | null {
  const idx = db.events.findIndex((e) => e.id === id);
  if (idx === -1) return null;

  const existing = db.events[idx];
  const oldUrls = existing.mediaItems.map((m) => m.url);

  const updated: SignageEvent = {
    ...existing,
    ...(patch.title !== undefined ? { title: patch.title.trim() || existing.title } : {}),
    ...(patch.screenIds !== undefined
      ? { screenIds: Array.isArray(patch.screenIds) ? patch.screenIds : existing.screenIds }
      : {}),
    ...(patch.durationSeconds !== undefined
      ? { durationSeconds: Math.min(300, Math.max(2, Number(patch.durationSeconds) || 8)) }
      : {}),
    ...(patch.transitionType !== undefined
      ? { transitionType: sanitizeTransition(patch.transitionType) }
      : {}),
    ...(patch.startDate !== undefined ? { startDate: normalizeSignageDate(patch.startDate) } : {}),
    ...(patch.endDate !== undefined ? { endDate: normalizeSignageDate(patch.endDate) } : {}),
    ...(patch.startTime !== undefined ? { startTime: normalizeSignageHHMM(patch.startTime) } : {}),
    ...(patch.endTime !== undefined ? { endTime: normalizeSignageHHMM(patch.endTime) } : {}),
    ...(patch.isActive !== undefined ? { isActive: Boolean(patch.isActive) } : {}),
    ...(patch.mediaItems !== undefined
      ? { mediaItems: Array.isArray(patch.mediaItems) ? patch.mediaItems : existing.mediaItems }
      : {}),
    updatedAt: new Date().toISOString(),
  };

  db.events[idx] = updated;
  saveDatabase(db);

  if (patch.mediaItems !== undefined) {
    const removedUrls = oldUrls.filter(
      (u) => !updated.mediaItems.some((m) => m.url === u)
    );
    safeDeleteUnreferencedUploads(removedUrls);
  }

  broadcastSignageUpdates();
  return updated;
}

export function deleteEvent(id: string): boolean {
  const existing = db.events.find((e) => e.id === id);
  if (!existing) return false;

  const urls = existing.mediaItems.map((m) => m.url);
  db.events = db.events.filter((e) => e.id !== id);
  saveDatabase(db);
  safeDeleteUnreferencedUploads(urls);
  broadcastSignageUpdates();
  return true;
}
