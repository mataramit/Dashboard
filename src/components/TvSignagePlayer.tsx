import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivePlaylistSlide,
  PublicScreenPayload,
  SignageTransitionType,
} from '../types';

interface TvSignagePlayerProps {
  slug: string;
  onExitPreview?: () => void;
}

function getImageTransitionClass(type: SignageTransitionType): string {
  switch (type) {
    case 'fade':
      return 'signage-anim-fade';
    case 'slide-left':
      return 'signage-anim-slide-left';
    case 'slide-up':
      return 'signage-anim-slide-up';
    case 'zoom':
      return 'signage-anim-zoom';
    case 'none':
    default:
      return '';
  }
}

function buildPayloadSignature(data: PublicScreenPayload): string {
  return JSON.stringify({
    screen: data.screen
      ? {
          id: data.screen.id,
          slug: data.screen.slug,
          propertyName: data.screen.propertyName,
          location: data.screen.location,
          screenName: data.screen.screenName,
          isEnabled: data.screen.isEnabled,
          orientation: data.screen.orientation,
          fitMode: data.screen.fitMode,
          muteVideo: data.screen.muteVideo,
        }
      : null,
    slides: data.slides.map((s) => ({
      id: s.id,
      type: s.type,
      url: s.url,
      mimeType: s.mimeType || '',
      durationSeconds: s.durationSeconds,
      transitionType: s.transitionType,
    })),
  });
}

function buildSlideMediaUrl(
  slide: ActivePlaylistSlide,
  retryNonce = 0
): string {
  const base = slide.url;
  if (!base.startsWith('/api/signage/gdrive/')) {
    if (retryNonce <= 0) return base;
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}v=${retryNonce}`;
  }
  const [pathPart, existingQuery] = base.split('?');
  const params = new URLSearchParams(existingQuery || '');
  params.set('type', slide.type);
  if (slide.mimeType) {
    params.set('mime', slide.mimeType);
  }
  if (retryNonce > 0) {
    params.set('v', String(retryNonce));
  }
  return `${pathPart}?${params.toString()}`;
}

export const TvSignagePlayer: React.FC<TvSignagePlayerProps> = ({
  slug,
  onExitPreview,
}) => {
  const [payload, setPayload] = useState<PublicScreenPayload | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [nowClock, setNowClock] = useState(() => new Date());
  const [videoRetryNonce, setVideoRetryNonce] = useState(0);
  const [videoPlaybackFailed, setVideoPlaybackFailed] = useState(false);

  const lastSignatureRef = useRef<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const advanceGuardRef = useRef<string>('');
  const lastVideoTimeRef = useRef<{ time: number; updatedAt: number }>({
    time: 0,
    updatedAt: 0,
  });

  const applyPayloadIfChanged = useCallback((data: PublicScreenPayload) => {
    const sig = buildPayloadSignature(data);
    if (sig === lastSignatureRef.current) return;
    lastSignatureRef.current = sig;
    setPayload(data);
  }, []);

  const fetchPlaylist = useCallback(async (): Promise<'ok' | 'quota' | 'error'> => {
    try {
      const res = await fetch(
        `/api/signage/screen/${encodeURIComponent(slug)}`,
        { cache: 'default' }
      );
      if (res.status === 429) {
        return 'quota';
      }
      if (!res.ok) return 'error';
      const data = (await res.json()) as PublicScreenPayload;
      applyPayloadIfChanged(data);
      return 'ok';
    } catch {
      // Keep previous playlist cached on transient network drop
      return 'error';
    }
  }, [slug, applyPayloadIfChanged]);

  useEffect(() => {
    let cancelled = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let sseFailures = 0;
    let sseDisabledForQuota = false;
    let quotaBackoffMs = 5 * 60_000;
    const MAX_SSE_RETRIES = 3;
    const NORMAL_POLL_MS = 5 * 60_000;
    const FALLBACK_POLL_MS = 3 * 60_000;

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
    };

    const schedulePoll = (delayMs: number) => {
      if (cancelled) return;
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
      const jitter = Math.floor(Math.random() * 15_000);
      pollTimer = window.setTimeout(async () => {
        pollTimer = null;
        if (cancelled) return;
        const status = await fetchPlaylist();
        if (cancelled) return;
        if (status === 'quota') {
          sseDisabledForQuota = true;
          source?.close();
          source = null;
          quotaBackoffMs = Math.min(quotaBackoffMs * 2, 30 * 60_000);
          schedulePoll(quotaBackoffMs);
          return;
        }
        quotaBackoffMs = 5 * 60_000;
        if (status === 'ok' && sseDisabledForQuota) {
          sseDisabledForQuota = false;
          sseFailures = 0;
          connectSse();
        }
        schedulePoll(source ? NORMAL_POLL_MS : FALLBACK_POLL_MS);
      }, delayMs + jitter);
    };

    const connectSse = () => {
      if (cancelled || sseDisabledForQuota || sseFailures >= MAX_SSE_RETRIES) {
        return;
      }
      source = new EventSource(
        `/api/signage/stream/${encodeURIComponent(slug)}`
      );

      source.addEventListener('playlist', (evt) => {
        if (cancelled) return;
        sseFailures = 0;
        try {
          const data = JSON.parse(
            (evt as MessageEvent<string>).data
          ) as PublicScreenPayload;
          applyPayloadIfChanged(data);
        } catch {
          // Ignore malformed event
        }
      });

      source.onerror = () => {
        source?.close();
        source = null;
        sseFailures += 1;
        if (cancelled || sseDisabledForQuota) return;
        if (sseFailures >= MAX_SSE_RETRIES) {
          // Fall back cleanly to low-frequency polling instead of hammering DO
          schedulePoll(FALLBACK_POLL_MS);
          return;
        }
        // Exponential backoff + jitter: ~15s, ~45s
        const baseDelay = sseFailures === 1 ? 15_000 : 45_000;
        const jitter = Math.floor(Math.random() * 10_000);
        if (reconnectTimer === null) {
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            connectSse();
          }, baseDelay + jitter);
        }
      };
    };

    lastSignatureRef.current = '';
    void (async () => {
      const initialStatus = await fetchPlaylist();
      if (cancelled) return;
      if (initialStatus === 'quota') {
        sseDisabledForQuota = true;
        schedulePoll(quotaBackoffMs);
        return;
      }
      connectSse();
      schedulePoll(NORMAL_POLL_MS);
    })();

    const clockTick = window.setInterval(() => {
      setNowClock(new Date());
    }, 30000);

    return () => {
      cancelled = true;
      source?.close();
      clearTimers();
      window.clearInterval(clockTick);
    };
  }, [slug, fetchPlaylist, applyPayloadIfChanged]);

  const slides = payload?.slides || [];
  const slideCount = slides.length;
  const safeIndex = slideCount > 0 ? currentIndex % slideCount : 0;
  const activeSlide: ActivePlaylistSlide | null =
    slideCount > 0 ? slides[safeIndex] : null;
  const screen = payload?.screen ?? null;
  const muteVideo = screen?.muteVideo ?? true;

  const activeSlideInstanceKey = activeSlide
    ? `${activeSlide.id}:${safeIndex}:${activeSlide.url}:${slideCount}`
    : '';

  const activeMediaUrl = useMemo(() => {
    if (!activeSlide) return '';
    return buildSlideMediaUrl(activeSlide, activeSlide.type === 'video' ? videoRetryNonce : 0);
  }, [activeSlide, videoRetryNonce]);

  const advanceSlide = useCallback(() => {
    if (slideCount <= 1) return;
    if (advanceGuardRef.current === activeSlideInstanceKey) return;
    advanceGuardRef.current = activeSlideInstanceKey;
    setCurrentIndex((prev) => (prev + 1) % slideCount);
  }, [slideCount, activeSlideInstanceKey]);

  // Reset retry state whenever moving to a new slide instance
  useEffect(() => {
    advanceGuardRef.current = '';
    setVideoRetryNonce(0);
    setVideoPlaybackFailed(false);
    lastVideoTimeRef.current = { time: 0, updatedAt: Date.now() };
  }, [activeSlideInstanceKey]);

  // Reset index cleanly if playlist shrinks
  useEffect(() => {
    if (slideCount > 0 && currentIndex >= slideCount) {
      setCurrentIndex(0);
    }
  }, [slideCount, currentIndex]);

  // Preload next slide & schedule photo duration timer
  useEffect(() => {
    if (!activeSlide || slideCount === 0 || !screen?.isEnabled) return;

    if (slideCount > 1) {
      const nextSlide = slides[(safeIndex + 1) % slideCount];
      if (nextSlide) {
        const nextUrl = buildSlideMediaUrl(nextSlide, 0);
        if (nextSlide.type === 'image') {
          const preloader = new Image();
          preloader.src = nextUrl;
        } else if (nextSlide.type === 'video' && nextUrl !== activeMediaUrl) {
          // Warm edge/browser cache with an initial range fetch without creating a second <video> decoder
          fetch(nextUrl, { headers: { Range: 'bytes=0-262143' } }).catch(() => {});
        }
      }
    }

    if (activeSlide.type === 'image' && slideCount > 1) {
      const durationMs = Math.max(2000, activeSlide.durationSeconds * 1000);
      const timer = window.setTimeout(advanceSlide, durationMs);
      return () => window.clearTimeout(timer);
    }
  }, [
    activeSlide,
    activeSlideInstanceKey,
    activeMediaUrl,
    safeIndex,
    slideCount,
    slides,
    screen?.isEnabled,
    advanceSlide,
  ]);

  const attemptVideoPlay = useCallback(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    if (muteVideo) {
      videoEl.defaultMuted = true;
      videoEl.muted = true;
    }

    try {
      const playResult = videoEl.play();
      if (playResult && typeof playResult.catch === 'function') {
        playResult.catch(() => {
          // Browser blocked unmuted autoplay -> fallback silently to muted autoplay
          videoEl.defaultMuted = true;
          videoEl.muted = true;
          try {
            const mutedPromise = videoEl.play();
            if (mutedPromise && typeof mutedPromise.catch === 'function') {
              mutedPromise.catch(() => {});
            }
          } catch {
            // Handled by stall watchdog
          }
        });
      }
    } catch {
      // Handled by loadeddata/canplay/watchdog
    }
  }, [muteVideo]);

  const handleVideoFailure = useCallback(() => {
    if (slideCount > 1) {
      window.setTimeout(advanceSlide, 1200);
      return;
    }
    if (videoRetryNonce < 1) {
      window.setTimeout(() => {
        setVideoRetryNonce((n) => n + 1);
      }, 2500);
    } else {
      setVideoPlaybackFailed(true);
    }
  }, [slideCount, advanceSlide, videoRetryNonce]);

  // Periodically retry single-video standby if playback previously failed
  useEffect(() => {
    if (!videoPlaybackFailed || slideCount !== 1) return;
    const retryTimer = window.setTimeout(() => {
      setVideoPlaybackFailed(false);
      setVideoRetryNonce((n) => n + 1);
    }, 20000);
    return () => window.clearTimeout(retryTimer);
  }, [videoPlaybackFailed, slideCount]);

  // Ensure video plays & recover cleanly from network stalls or unsupported TV codecs
  useEffect(() => {
    if (!activeSlide || activeSlide.type !== 'video' || !screen?.isEnabled || videoPlaybackFailed) {
      return;
    }

    lastVideoTimeRef.current = { time: 0, updatedAt: Date.now() };
    attemptVideoPlay();

    const watchdog = window.setInterval(() => {
      const videoEl = videoRef.current;
      if (!videoEl) return;

      const now = Date.now();
      const elapsed = now - lastVideoTimeRef.current.updatedAt;

      if (!videoEl.paused && videoEl.currentTime > lastVideoTimeRef.current.time + 0.05) {
        lastVideoTimeRef.current = {
          time: videoEl.currentTime,
          updatedAt: now,
        };
      }

      // Some TV browsers load audio track only (videoWidth === 0) for unsupported codecs (e.g. HEVC)
      if (
        videoEl.readyState >= 1 &&
        videoEl.videoWidth === 0 &&
        videoEl.videoHeight === 0 &&
        elapsed > 4500
      ) {
        handleVideoFailure();
        return;
      }

      // Retry play if buffered & still paused
      if (videoEl.paused && videoEl.readyState >= 2) {
        attemptVideoPlay();
      }

      // Skip or recover if completely stalled > 18 seconds
      if (elapsed > 18000) {
        handleVideoFailure();
      }
    }, 2000);

    return () => {
      window.clearInterval(watchdog);
    };
  }, [
    activeSlide,
    activeSlideInstanceKey,
    videoRetryNonce,
    videoPlaybackFailed,
    screen?.isEnabled,
    attemptVideoPlay,
    handleVideoFailure,
  ]);

  const handleSilentFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    if (!onExitPreview) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onExitPreview();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onExitPreview]);

  const fitClass =
    screen?.fitMode === 'contain' ? 'object-contain' : 'object-cover';

  const shouldShowMedia = Boolean(
    activeSlide && screen?.isEnabled && !(activeSlide.type === 'video' && videoPlaybackFailed)
  );

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      onDoubleClick={handleSilentFullscreen}
      className={`fixed inset-0 w-screen h-screen bg-black overflow-hidden select-none ${
        onExitPreview ? 'cursor-default' : 'cursor-none'
      }`}
    >
      {onExitPreview && (
        <button
          type="button"
          onClick={onExitPreview}
          className="fixed top-4 right-4 z-50 min-h-[40px] px-4 py-2 rounded-xl bg-black/70 border border-white/25 text-xs font-semibold text-white hover:bg-black/90 transition-colors"
        >
          Tutup Pratinjau
        </button>
      )}
      {shouldShowMedia && activeSlide ? (
        activeSlide.type === 'video' ? (
          /* Keep hardware <video> free of CSS transform/opacity keyframes to avoid TV GPU overlay blackouts */
          <div
            key={`${activeSlideInstanceKey}-${videoRetryNonce}`}
            className="relative w-full h-full bg-black overflow-hidden"
          >
            <video
              ref={videoRef}
              src={activeMediaUrl}
              autoPlay
              playsInline
              preload="auto"
              muted={muteVideo}
              loop={slideCount === 1}
              onLoadedMetadata={() => {
                attemptVideoPlay();
              }}
              onLoadedData={() => {
                attemptVideoPlay();
              }}
              onCanPlay={() => {
                attemptVideoPlay();
              }}
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                if (el.currentTime > 0) {
                  lastVideoTimeRef.current = {
                    time: el.currentTime,
                    updatedAt: Date.now(),
                  };
                }
              }}
              onEnded={(e) => {
                if (slideCount > 1) {
                  advanceSlide();
                  return;
                }
                // Explicit single-video loop fallback in case TV browser ignores native `loop` on HTTP streams
                const el = e.currentTarget;
                if (el.readyState >= 1) {
                  try {
                    el.currentTime = 0;
                  } catch {
                    // Ignore seek errors
                  }
                }
                attemptVideoPlay();
              }}
              onError={handleVideoFailure}
              className={`block w-full h-full ${fitClass}`}
            />
          </div>
        ) : (
          <div
            key={activeSlideInstanceKey}
            className={`relative w-full h-full flex items-center justify-center bg-black overflow-hidden ${
              slideCount > 1
                ? getImageTransitionClass(activeSlide.transitionType)
                : ''
            }`}
          >
            <img
              src={activeMediaUrl}
              alt={activeSlide.eventTitle}
              draggable={false}
              onError={() => {
                if (slideCount > 1) {
                  window.setTimeout(advanceSlide, 2000);
                }
              }}
              className={`block w-full h-full ${fitClass}`}
            />
          </div>
        )
      ) : (
        /* Serene View-Only Standby Screen when no active slide or screen paused */
        <div className="w-full h-full flex flex-col items-center justify-center bg-[#0B1324] text-white px-8 text-center">
          <p className="text-xs sm:text-sm tracking-[0.28em] uppercase text-[#C59B48] font-medium mb-3">
            {screen?.propertyName || 'Aston Inn Mataram'}
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
            {screen
              ? screen.isEnabled
                ? screen.screenName
                : 'Layar Sedang Dinonaktifkan'
              : 'Layar Signage Belum Terdaftar'}
          </h1>
          {screen && (
            <p className="mt-3 text-sm sm:text-lg text-slate-300">
              {screen.location}
            </p>
          )}
          <p className="mt-8 font-mono text-lg sm:text-2xl text-slate-400 tabular-nums">
            {nowClock.toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        </div>
      )}
    </div>
  );
};
