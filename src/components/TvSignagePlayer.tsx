import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActivePlaylistSlide,
  PublicScreenPayload,
  SignageTransitionType,
} from '../types';

interface TvSignagePlayerProps {
  slug: string;
  onExitPreview?: () => void;
}

function getTransitionClass(type: SignageTransitionType): string {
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

export const TvSignagePlayer: React.FC<TvSignagePlayerProps> = ({
  slug,
  onExitPreview,
}) => {
  const [payload, setPayload] = useState<PublicScreenPayload | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [nowClock, setNowClock] = useState(() => new Date());
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const fetchPlaylist = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/signage/screen/${encodeURIComponent(slug)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = (await res.json()) as PublicScreenPayload;
      setPayload(data);
    } catch {
      // Keep previous playlist cached on transient network drop
    }
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;

    fetchPlaylist();

    const connectSse = () => {
      if (cancelled) return;
      source = new EventSource(
        `/api/signage/stream/${encodeURIComponent(slug)}`
      );

      source.addEventListener('playlist', (evt) => {
        if (cancelled) return;
        try {
          const data = JSON.parse(
            (evt as MessageEvent<string>).data
          ) as PublicScreenPayload;
          setPayload(data);
        } catch {
          // Ignore malformed event
        }
      });

      source.onerror = () => {
        source?.close();
        source = null;
        if (!cancelled && reconnectTimer === null) {
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            connectSse();
          }, 4000);
        }
      };
    };

    connectSse();

    // Re-evaluate date-based schedule expiration every 60 seconds
    const scheduleRefresh = window.setInterval(() => {
      fetchPlaylist();
    }, 60000);

    const clockTick = window.setInterval(() => {
      setNowClock(new Date());
    }, 30000);

    return () => {
      cancelled = true;
      source?.close();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      window.clearInterval(scheduleRefresh);
      window.clearInterval(clockTick);
    };
  }, [slug, fetchPlaylist]);

  const slides = payload?.slides || [];
  const safeIndex = slides.length > 0 ? currentIndex % slides.length : 0;
  const activeSlide: ActivePlaylistSlide | null =
    slides.length > 0 ? slides[safeIndex] : null;

  const advanceSlide = useCallback(() => {
    setCurrentIndex((prev) =>
      slides.length > 0 ? (prev + 1) % slides.length : 0
    );
  }, [slides.length]);

  // Reset index cleanly if playlist shrinks or updates
  useEffect(() => {
    if (slides.length > 0 && currentIndex >= slides.length) {
      setCurrentIndex(0);
    }
  }, [slides.length, currentIndex]);

  // Preload next image slide & schedule photo timer
  useEffect(() => {
    if (!activeSlide || slides.length === 0) return;

    if (slides.length > 1) {
      const nextSlide = slides[(safeIndex + 1) % slides.length];
      if (nextSlide?.type === 'image') {
        const preloader = new Image();
        preloader.src = nextSlide.url;
      }
    }

    if (activeSlide.type === 'image' && slides.length > 1) {
      const durationMs = Math.max(2000, activeSlide.durationSeconds * 1000);
      const timer = window.setTimeout(advanceSlide, durationMs);
      return () => window.clearTimeout(timer);
    }
  }, [activeSlide, safeIndex, slides, advanceSlide]);

  // Ensure video autoplays smoothly even if browser restricts unmuted playback
  useEffect(() => {
    if (!activeSlide || activeSlide.type !== 'video') return;
    const videoEl = videoRef.current;
    if (!videoEl) return;

    videoEl.currentTime = 0;
    const playPromise = videoEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        videoEl.muted = true;
        videoEl.play().catch(() => {});
      });
    }
  }, [activeSlide]);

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

  const screen = payload?.screen;
  const fitClass =
    screen?.fitMode === 'contain' ? 'object-contain' : 'object-cover';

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
      {activeSlide && screen?.isEnabled ? (
        <div
          key={`${activeSlide.id}-${safeIndex}`}
          className={`w-full h-full flex items-center justify-center bg-black ${getTransitionClass(
            activeSlide.transitionType
          )}`}
        >
          {activeSlide.type === 'video' ? (
            <video
              ref={videoRef}
              src={activeSlide.url}
              autoPlay
              playsInline
              muted={screen.muteVideo}
              loop={slides.length === 1}
              onEnded={() => {
                if (slides.length > 1) advanceSlide();
              }}
              onError={() => {
                if (slides.length > 1) {
                  window.setTimeout(advanceSlide, 2000);
                }
              }}
              className={`w-full h-full ${fitClass}`}
            />
          ) : (
            <img
              src={activeSlide.url}
              alt={activeSlide.eventTitle}
              draggable={false}
              onError={() => {
                if (slides.length > 1) {
                  window.setTimeout(advanceSlide, 2000);
                }
              }}
              className={`w-full h-full ${fitClass}`}
            />
          )}
        </div>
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
