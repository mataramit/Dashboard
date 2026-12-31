import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, Loader2 } from 'lucide-react';
import { loadHkPhotoObjectUrl } from '../../services/hkClient';

interface HkPhotoThumbProps {
  photoId?: string;
  driveFileId?: string;
  driveUrl?: string;
  alt: string;
  className?: string;
  onPreview?: (src: string, caption: string) => void;
}

function buildFallbackImageUrls(driveFileId?: string, driveUrl?: string): string[] {
  const urls: string[] = [];
  const cleanId = (driveFileId || '').trim();
  if (/^[a-zA-Z0-9_-]{10,120}$/.test(cleanId)) {
    urls.push(`/api/signage/gdrive-media/${encodeURIComponent(cleanId)}?type=image`);
    urls.push(`https://lh3.googleusercontent.com/d/${encodeURIComponent(cleanId)}=s800`);
  } else if (driveUrl) {
    const m = driveUrl.match(/\/d\/([a-zA-Z0-9_-]{10,120})|[?&]id=([a-zA-Z0-9_-]{10,120})/);
    const extracted = m?.[1] || m?.[2] || '';
    if (extracted) {
      urls.push(`/api/signage/gdrive-media/${encodeURIComponent(extracted)}?type=image`);
      urls.push(`https://lh3.googleusercontent.com/d/${encodeURIComponent(extracted)}=s800`);
    }
  }
  return urls;
}

export const HkPhotoThumb: React.FC<HkPhotoThumbProps> = ({
  photoId,
  driveFileId,
  driveUrl,
  alt,
  className = 'w-14 h-14 rounded-lg object-cover border border-slate-200',
  onPreview,
}) => {
  const [src, setSrc] = useState<string | null>(null);
  const [fallbackIdx, setFallbackIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  const fallbackUrls = React.useMemo(
    () => buildFallbackImageUrls(driveFileId, driveUrl),
    [driveFileId, driveUrl]
  );

  useEffect(() => {
    let active = true;
    setSrc(null);
    setFallbackIdx(0);
    setFailed(false);

    if (!photoId) {
      if (fallbackUrls.length > 0) {
        setSrc(fallbackUrls[0]);
      }
      return;
    }

    const load = async () => {
      try {
        const url = await loadHkPhotoObjectUrl(photoId);
        if (active && url) {
          setSrc(url);
          return;
        }
      } catch {
        // Retry once after short pause in case of transient auth/network hiccup
        try {
          await new Promise((r) => setTimeout(r, 350));
          const url = await loadHkPhotoObjectUrl(photoId);
          if (active && url) {
            setSrc(url);
            return;
          }
        } catch {
          // Proceed to Drive fallback
        }
      }
      if (!active) return;
      if (fallbackUrls.length > 0) {
        setSrc(fallbackUrls[0]);
      } else {
        setFailed(true);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [photoId, fallbackUrls]);

  if (!photoId && fallbackUrls.length === 0) {
    return (
      <span className="inline-flex items-center justify-center w-12 h-12 rounded-lg border border-dashed border-slate-300 text-slate-400 text-[10px]">
        -
      </span>
    );
  }

  if (failed) {
    return (
      <span
        className="inline-flex flex-col items-center justify-center w-12 h-12 rounded-lg border border-slate-200 bg-slate-100 text-slate-400"
        title="Foto belum tersinkron atau file tidak tersedia di server."
      >
        <ImageIcon className="w-4 h-4" />
      </span>
    );
  }

  if (!src) {
    return (
      <span className="inline-flex items-center justify-center w-12 h-12 rounded-lg border border-slate-200 bg-slate-50 text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin" />
      </span>
    );
  }

  const handleImgError = () => {
    const nextIdx = fallbackIdx + 1;
    if (nextIdx < fallbackUrls.length) {
      setFallbackIdx(nextIdx);
      setSrc(fallbackUrls[nextIdx]);
    } else if (src.startsWith('data:') && fallbackUrls.length > 0) {
      setFallbackIdx(0);
      setSrc(fallbackUrls[0]);
    } else {
      setFailed(true);
    }
  };

  if (onPreview) {
    return (
      <button
        type="button"
        onClick={() => onPreview(src, alt)}
        className="group relative inline-block cursor-pointer focus:outline-none"
        title={`Perbesar foto: ${alt}`}
      >
        <img
          src={src}
          alt={alt}
          onError={handleImgError}
          className={`${className} transition-transform group-hover:scale-[1.03]`}
        />
      </button>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={handleImgError}
      className={className}
    />
  );
};
