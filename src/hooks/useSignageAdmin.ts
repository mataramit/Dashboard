import { useCallback, useEffect, useState } from 'react';
import {
  authFetch,
  clearInMemoryDriveAccessToken,
  connectGoogleDriveWithPopup,
  getInMemoryDriveAccessToken,
} from '../services/authClient';
import {
  buildSignageDriveUrl,
  deleteGoogleDriveFile,
  ensureGoogleDriveFilePublic,
  GoogleDriveAuthExpiredError,
  listGoogleDriveSignageFiles,
  uploadSignageFilesToGoogleDrive,
  type DriveSignageFileEntry,
} from '../services/googleDriveSignageService';
import type {
  SignageEvent,
  SignageMediaItem,
  SignageScreen,
  SignageStatePayload,
  SignageTransitionType,
} from '../types';

import {
  evaluateSignageEventSchedule,
  isSignageEventCurrentlyActive,
  type SignageEventScheduleStatus,
} from '../utils/signageScheduleUtils';

export function isEventScheduledNow(event: SignageEvent, nowMs = Date.now()): boolean {
  return isSignageEventCurrentlyActive(event, nowMs);
}

export function getEventScheduleStatus(
  event: SignageEvent,
  nowMs = Date.now()
): SignageEventScheduleStatus {
  return evaluateSignageEventSchedule(event, nowMs);
}

export interface ScreenInput {
  propertyName: string;
  location: string;
  screenName: string;
  isEnabled: boolean;
  orientation: 'landscape' | 'portrait';
  fitMode: 'cover' | 'contain';
  muteVideo: boolean;
}

export interface EventInput {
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
}

export function useSignageAdmin(enabled = true) {
  const [state, setState] = useState<SignageStatePayload>({
    screens: [],
    events: [],
    connectedScreenSlugs: [],
  });
  const [isLoading, setIsLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [driveConnected, setDriveConnected] = useState<boolean>(() =>
    Boolean(getInMemoryDriveAccessToken())
  );

  useEffect(() => {
    setDriveConnected(Boolean(getInMemoryDriveAccessToken()));
  }, [enabled]);

  const fetchState = useCallback(async (): Promise<'ok' | 'quota' | 'error'> => {
    if (!enabled) {
      setIsLoading(false);
      return 'ok';
    }
    try {
      const res = await authFetch('/api/signage/state', { cache: 'no-store' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error || 'Gagal memuat data signage.');
        return res.status === 429 ? 'quota' : 'error';
      }
      const data = (await res.json()) as SignageStatePayload;
      setState(data);
      setError(null);
      return 'ok';
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat data signage.'
      );
      return 'error';
    } finally {
      setIsLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let consecutiveSseErrors = 0;
    let quotaPaused = false;

    setIsLoading(true);

    const startPollingFallback = (delayMs = 120_000) => {
      if (cancelled || pollTimer !== null) return;
      pollTimer = window.setTimeout(async () => {
        pollTimer = null;
        if (cancelled) return;
        if (document.visibilityState !== 'visible') {
          startPollingFallback(120_000);
          return;
        }
        const status = await fetchState();
        if (cancelled) return;
        if (status === 'quota') {
          quotaPaused = true;
          startPollingFallback(5 * 60_000);
          return;
        }
        quotaPaused = false;
        startPollingFallback(120_000);
      }, delayMs);
    };

    const connectSse = () => {
      if (cancelled || quotaPaused) return;
      source = new EventSource('/api/signage/stream/__admin__', {
        withCredentials: true,
      });

      source.addEventListener('state', (evt) => {
        if (cancelled) return;
        consecutiveSseErrors = 0;
        try {
          const parsed = JSON.parse(
            (evt as MessageEvent<string>).data
          ) as SignageStatePayload;
          setState(parsed);
          setIsLoading(false);
          setError(null);
        } catch {
          // Ignore malformed SSE frames
        }
      });

      source.onerror = () => {
        source?.close();
        source = null;
        consecutiveSseErrors += 1;
        if (consecutiveSseErrors >= 2) {
          startPollingFallback(120_000);
          return;
        }
        if (!cancelled && !quotaPaused && reconnectTimer === null) {
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            connectSse();
          }, 10_000);
        }
      };
    };

    void (async () => {
      const initial = await fetchState();
      if (cancelled) return;
      if (initial === 'quota') {
        quotaPaused = true;
        startPollingFallback(5 * 60_000);
        return;
      }
      connectSse();
    })();

    return () => {
      cancelled = true;
      source?.close();
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
    };
  }, [enabled, fetchState]);

  const connectGoogleDrive = useCallback(async (): Promise<string> => {
    const token = await connectGoogleDriveWithPopup();
    setDriveConnected(true);
    return token;
  }, []);

  const withDriveToken = useCallback(
    async <T>(operation: (token: string) => Promise<T>): Promise<T> => {
      let token = getInMemoryDriveAccessToken();
      if (!token) {
        token = await connectGoogleDrive();
      }
      try {
        const result = await operation(token);
        setDriveConnected(true);
        return result;
      } catch (err) {
        if (err instanceof GoogleDriveAuthExpiredError) {
          clearInMemoryDriveAccessToken();
          setDriveConnected(false);
          const refreshed = await connectGoogleDrive();
          return operation(refreshed);
        }
        throw err;
      }
    },
    [connectGoogleDrive]
  );

  const createScreen = useCallback(
    async (input: ScreenInput): Promise<SignageScreen> => {
      const res = await authFetch('/api/signage/screens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menambah screen.');
      }
      await fetchState();
      return data as SignageScreen;
    },
    [fetchState]
  );

  const updateScreen = useCallback(
    async (id: string, patch: Partial<ScreenInput>): Promise<SignageScreen> => {
      const res = await authFetch(`/api/signage/screens/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memperbarui screen.');
      }
      await fetchState();
      return data as SignageScreen;
    },
    [fetchState]
  );

  const deleteScreen = useCallback(
    async (id: string): Promise<void> => {
      const res = await authFetch(`/api/signage/screens/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghapus screen.');
      }
      await fetchState();
    },
    [fetchState]
  );

  const uploadMediaFiles = useCallback(
    async (files: File[]): Promise<SignageMediaItem[]> => {
      return withDriveToken((token) => uploadSignageFilesToGoogleDrive(files, token));
    },
    [withDriveToken]
  );

  const listDriveMediaFiles = useCallback(async (): Promise<
    DriveSignageFileEntry[]
  > => {
    return withDriveToken((token) => listGoogleDriveSignageFiles(token));
  }, [withDriveToken]);

  const pickDriveMediaEntry = useCallback(
    async (entry: DriveSignageFileEntry): Promise<SignageMediaItem> => {
      await withDriveToken((token) =>
        ensureGoogleDriveFilePublic(entry.fileId, token)
      );
      return {
        id: `med-${crypto.randomUUID().slice(0, 8)}`,
        type: entry.type,
        url: buildSignageDriveUrl(entry.fileId),
        driveFileId: entry.fileId,
        originalName: entry.name.slice(0, 120),
        mimeType: entry.mimeType.slice(0, 80),
      };
    },
    [withDriveToken]
  );

  const deleteDriveMediaFile = useCallback(
    async (fileId: string): Promise<void> => {
      await withDriveToken((token) => deleteGoogleDriveFile(fileId, token));
    },
    [withDriveToken]
  );

  const deleteMediaFile = useCallback(async (url: string): Promise<void> => {
    const filename = url.split('/').pop();
    if (!filename) return;
    await authFetch(`/api/signage/media/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
    });
  }, []);

  const createEvent = useCallback(
    async (input: EventInput): Promise<SignageEvent> => {
      const res = await authFetch('/api/signage/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal membuat event/promo.');
      }
      await fetchState();
      return data as SignageEvent;
    },
    [fetchState]
  );

  const updateEvent = useCallback(
    async (id: string, patch: Partial<EventInput>): Promise<SignageEvent> => {
      const res = await authFetch(`/api/signage/events/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memperbarui event/promo.');
      }
      await fetchState();
      return data as SignageEvent;
    },
    [fetchState]
  );

  const deleteEvent = useCallback(
    async (id: string): Promise<void> => {
      const res = await authFetch(`/api/signage/events/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghapus event/promo.');
      }
      await fetchState();
    },
    [fetchState]
  );

  return {
    screens: state.screens,
    events: state.events,
    connectedScreenSlugs: state.connectedScreenSlugs,
    isLoading,
    error,
    driveConnected,
    connectGoogleDrive,
    refreshState: fetchState,
    createScreen,
    updateScreen,
    deleteScreen,
    uploadMediaFiles,
    listDriveMediaFiles,
    pickDriveMediaEntry,
    deleteDriveMediaFile,
    deleteMediaFile,
    createEvent,
    updateEvent,
    deleteEvent,
  };
}
