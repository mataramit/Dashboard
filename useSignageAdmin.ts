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

export function isEventScheduledNow(event: SignageEvent, nowMs = Date.now()): boolean {
  if (!event.isActive || event.mediaItems.length === 0) return false;
  if (event.startDate) {
    const startMs = Date.parse(event.startDate);
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }
  if (event.endDate) {
    const rawEnd =
      event.endDate.length === 10 ? `${event.endDate}T23:59:59` : event.endDate;
    const endMs = Date.parse(rawEnd);
    if (!Number.isNaN(endMs) && nowMs > endMs) return false;
  }
  return true;
}

export function getEventScheduleStatus(
  event: SignageEvent,
  nowMs = Date.now()
): 'live' | 'scheduled' | 'expired' | 'paused' {
  if (!event.isActive) return 'paused';
  if (event.startDate) {
    const startMs = Date.parse(event.startDate);
    if (!Number.isNaN(startMs) && nowMs < startMs) return 'scheduled';
  }
  if (event.endDate) {
    const rawEnd =
      event.endDate.length === 10 ? `${event.endDate}T23:59:59` : event.endDate;
    const endMs = Date.parse(rawEnd);
    if (!Number.isNaN(endMs) && nowMs > endMs) return 'expired';
  }
  return event.mediaItems.length > 0 ? 'live' : 'paused';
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

  const fetchState = useCallback(async () => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }
    try {
      const res = await authFetch('/api/signage/state', { cache: 'no-store' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Gagal memuat data signage.');
      }
      const data = (await res.json()) as SignageStatePayload;
      setState(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat data signage.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setState({ screens: [], events: [], connectedScreenSlugs: [] });
      setIsLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let consecutiveSseErrors = 0;

    setIsLoading(true);
    fetchState();

    const startPollingFallback = () => {
      if (cancelled || pollTimer !== null) return;
      pollTimer = window.setInterval(() => {
        if (!cancelled) {
          void fetchState();
        }
      }, 5000);
    };

    const connectSse = () => {
      if (cancelled) return;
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
          startPollingFallback();
          return;
        }
        if (!cancelled && reconnectTimer === null) {
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            connectSse();
          }, 3000);
        }
      };
    };

    connectSse();

    return () => {
      cancelled = true;
      source?.close();
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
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
