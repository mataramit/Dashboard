import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, Loader2 } from 'lucide-react';
import { loadHkPhotoObjectUrl } from '../../services/hkClient';

interface HkPhotoThumbProps {
  photoId?: string;
  alt: string;
  className?: string;
  onPreview?: (src: string, caption: string) => void;
}

export const HkPhotoThumb: React.FC<HkPhotoThumbProps> = ({
  photoId,
  alt,
  className = 'w-14 h-14 rounded-lg object-cover border border-slate-200',
  onPreview,
}) => {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setSrc(null);
    setFailed(false);
    if (!photoId) return;
    void loadHkPhotoObjectUrl(photoId)
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [photoId]);

  if (!photoId) {
    return (
      <span className="inline-flex items-center justify-center w-12 h-12 rounded-lg border border-dashed border-slate-300 text-slate-400 text-[10px]">
        -
      </span>
    );
  }

  if (failed) {
    return (
      <span className="inline-flex items-center justify-center w-12 h-12 rounded-lg border border-slate-200 bg-slate-100 text-slate-400">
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
          className={`${className} transition-transform group-hover:scale-[1.03]`}
        />
      </button>
    );
  }

  return <img src={src} alt={alt} className={className} />;
};
