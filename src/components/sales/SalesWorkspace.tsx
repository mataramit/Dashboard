import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  History as HistoryIcon,
  Image as ImageIcon,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { ReportDatePicker } from '../common/ReportDatePicker';
import type { AuthUserSession } from '../../services/authClient';
import {
  getWitaDateString,
  getWitaMonthStartDateString,
  isWithinWitaDateRange,
} from '../../services/foClient';
import {
  createSalesCall,
  deleteSalesCall,
  fetchSalesCalls,
  loadSalesPhotoObjectUrl,
  reverseGeocodeCoords,
  type SalesCallRecord,
} from '../../services/salesClient';
import type { SupportedLocale } from '../../types/fleet';
import type { ReportExportPayload } from '../../utils/reportExporter';
import { FeatureManualButton } from '../FeatureManualButton';
import { ReportExportActions } from '../reports/ReportExportActions';

export type SalesSubTab = 'capture' | 'history';

interface SalesWorkspaceProps {
  user: AuthUserSession | null;
  locale?: SupportedLocale;
  requestedSubTab?: { tab: SalesSubTab; nonce: number } | null;
}

interface GpsSnapshot {
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  address: string;
  shortLabel: string;
  status: 'idle' | 'locating' | 'ready' | 'error';
  errorText?: string;
}

interface RawCapturedFrame {
  sourceDataUrl: string;
  width: number;
  height: number;
  capturedAt: string;
  capturedTimeWita: string;
}

function formatWitaStamp(iso: string): string {
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(iso))} WITA`;
  } catch {
    return iso;
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) {
          lines[lines.length - 1] = `${lines[lines.length - 1].slice(0, -1)}…`;
          return lines;
        }
      }
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

async function renderWatermarkedPhoto(opts: {
  sourceDataUrl: string;
  salesName: string;
  clientLocation: string;
  capturedTimeWita: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  gpsAddress: string;
}): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal memproses foto kamera.'));
    el.src = opts.sourceDataUrl;
  });

  const maxSide = 1280;
  const natW = Math.max(1, img.naturalWidth || img.width || 960);
  const natH = Math.max(1, img.naturalHeight || img.height || 720);
  const scale = Math.min(1, maxSide / Math.max(natW, natH));
  const width = Math.max(360, Math.round(natW * scale));
  const height = Math.max(360, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas tidak tersedia di browser.');
  }

  ctx.drawImage(img, 0, 0, width, height);

  const fontScale = Math.max(0.85, Math.min(1.25, width / 960));
  const padX = Math.round(18 * fontScale);
  const padY = Math.round(14 * fontScale);
  const lineGap = Math.round(6 * fontScale);
  const headerSize = Math.round(13 * fontScale);
  const mainSize = Math.round(16 * fontScale);
  const subSize = Math.round(13.5 * fontScale);
  const maxTextW = width - padX * 2 - Math.round(8 * fontScale);

  const salesLabel = `Sales: ${opts.salesName || 'Sales'}`;
  const locText = opts.clientLocation.trim()
    ? `Lokasi Kunjungan: ${opts.clientLocation.trim()}`
    : 'Lokasi Kunjungan: (Belum diisi)';

  ctx.font = `600 ${mainSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const locLines = wrapTextLines(ctx, locText, maxTextW, 2);

  ctx.font = `500 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const areaLines = opts.gpsAddress.trim()
    ? wrapTextLines(ctx, `Area GPS: ${opts.gpsAddress.trim()}`, maxTextW, 2)
    : [];

  const coordsText =
    opts.latitude !== null && opts.longitude !== null
      ? `Geotag: ${opts.latitude.toFixed(6)}, ${opts.longitude.toFixed(6)}${
          opts.accuracyMeters !== null ? ` (±${opts.accuracyMeters} m)` : ''
        }`
      : 'Geotag GPS: Koordinat belum tersedia';

  const blockHeight =
    padY * 2 +
    headerSize +
    lineGap +
    mainSize +
    lineGap +
    locLines.length * (mainSize + 4) +
    (areaLines.length > 0 ? areaLines.length * (subSize + 4) + 2 : 0) +
    subSize +
    8;

  const topY = Math.max(0, height - blockHeight);

  // Dark gradient scrim for guaranteed legibility on bright/dark photos
  const grad = ctx.createLinearGradient(0, topY - 28, 0, height);
  grad.addColorStop(0, 'rgba(7, 17, 34, 0.0)');
  grad.addColorStop(0.18, 'rgba(7, 17, 34, 0.78)');
  grad.addColorStop(1, 'rgba(7, 17, 34, 0.92)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, topY - 28, width, blockHeight + 28);

  // Thin top gold accent rule matching Aston Inn Mataram brand
  ctx.fillStyle = '#D4A853';
  ctx.fillRect(padX, topY + padY - 6, Math.round(48 * fontScale), 3);

  let y = topY + padY + headerSize;

  // Row 1: Brand badge text (left) + Timestamp (right)
  ctx.font = `700 ${headerSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#E7C675';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('ASTON INN MATARAM · SALES CALL', padX, y);

  const timeMetrics = ctx.measureText(opts.capturedTimeWita);
  if (padX * 2 + timeMetrics.width + 240 < width) {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(opts.capturedTimeWita, width - padX - timeMetrics.width, y);
  } else {
    y += headerSize + 4;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(opts.capturedTimeWita, padX, y);
  }

  y += lineGap + mainSize;

  // Row 2: Sales Name (auto)
  ctx.font = `700 ${mainSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(salesLabel, padX, y);

  // Row 3: Client Location
  ctx.font = `600 ${mainSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#F1F5F9';
  for (const line of locLines) {
    y += mainSize + 4;
    ctx.fillText(line, padX, y);
  }

  // Row 4: Reverse-Geocoded Location Name (if available)
  if (areaLines.length > 0) {
    ctx.font = `500 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#CBD5E1';
    for (const line of areaLines) {
      y += subSize + 4;
      ctx.fillText(line, padX, y);
    }
  }

  // Row 5: Geotag Coordinates
  y += subSize + 6;
  ctx.font = `600 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = '#E7C675';
  ctx.fillText(coordsText, padX, y);

  let dataUrl = canvas.toDataURL('image/jpeg', 0.86);
  if (dataUrl.length > 780_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.72);
  }
  return dataUrl;
}

const SalesPhotoThumb: React.FC<{
  photoId: string;
  driveFileId?: string;
  alt: string;
  className?: string;
}> = ({ photoId, driveFileId, alt, className = '' }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const gdriveFallbackUrl = driveFileId
    ? `/api/signage/gdrive/${encodeURIComponent(driveFileId)}`
    : null;

  useEffect(() => {
    let active = true;
    setFailed(false);
    setSrc(null);
    void loadSalesPhotoObjectUrl(photoId)
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (!active) return;
        if (gdriveFallbackUrl) {
          setSrc(gdriveFallbackUrl);
        } else {
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [gdriveFallbackUrl, photoId]);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#071122] text-slate-400 text-[11px] gap-1 ${className}`}
      >
        <ImageIcon className="w-5 h-5" />
        <span>Foto tidak tersedia</span>
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={`flex items-center justify-center bg-[#071122] text-slate-400 ${className}`}
      >
        <Loader2 className="w-5 h-5 animate-spin text-[#E7C675]" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (gdriveFallbackUrl && src !== gdriveFallbackUrl) {
          setSrc(gdriveFallbackUrl);
        } else {
          setFailed(true);
        }
      }}
      className={className}
    />
  );
};

export const SalesWorkspace: React.FC<SalesWorkspaceProps> = ({
  user,
  locale = 'id',
  requestedSubTab = null,
}) => {
  const [subTab, setSubTab] = useState<SalesSubTab>('capture');
  useEffect(() => {
    if (requestedSubTab?.tab) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);
  const [calls, setCalls] = useState<SalesCallRecord[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [salesName, setSalesName] = useState(user?.name || 'Sales');
  const [salesDepartment, setSalesDepartment] = useState(
    user?.department || 'Sales & Marketing'
  );
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Capture form state
  const [clientLocation, setClientLocation] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [notes, setNotes] = useState('');
  const [gps, setGps] = useState<GpsSnapshot>({
    latitude: null,
    longitude: null,
    accuracyMeters: null,
    address: '',
    shortLabel: '',
    status: 'idle',
  });
  const [rawFrame, setRawFrame] = useState<RawCapturedFrame | null>(null);
  const [watermarkedDataUrl, setWatermarkedDataUrl] = useState<string | null>(null);
  const [renderingWatermark, setRenderingWatermark] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Live selfie (front camera) modal/inline state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveTimeLabel, setLiveTimeLabel] = useState(() =>
    formatWitaStamp(new Date().toISOString())
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // History & Report state
  const [searchText, setSearchText] = useState('');
  const [salesFilter, setSalesFilter] = useState('all');
  const [startDate, setStartDate] = useState(() => getWitaMonthStartDateString());
  const [endDate, setEndDate] = useState(() => getWitaDateString());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [lightboxCall, setLightboxCall] = useState<SalesCallRecord | null>(null);

  const effectiveSalesName = user?.name || salesName;

  const loadCalls = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchSalesCalls();
      setCalls(data.calls);
      setIsAdmin(data.isAdmin);
      setSalesName(data.salesName || user?.name || 'Sales');
      setSalesDepartment(
        data.salesDepartment || user?.department || 'Sales & Marketing'
      );
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat data Sales Call.'
      );
    } finally {
      setLoading(false);
    }
  }, [user?.department, user?.name]);

  useEffect(() => {
    void loadCalls();
  }, [loadCalls]);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, [stopCameraStream]);

  // Live WITA clock while camera is open
  useEffect(() => {
    if (!cameraOpen) return;
    setLiveTimeLabel(formatWitaStamp(new Date().toISOString()));
    const timer = window.setInterval(() => {
      setLiveTimeLabel(formatWitaStamp(new Date().toISOString()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cameraOpen]);

  const refreshGpsLocation = useCallback(async (): Promise<GpsSnapshot> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const errSnap: GpsSnapshot = {
        latitude: null,
        longitude: null,
        accuracyMeters: null,
        address: '',
        shortLabel: '',
        status: 'error',
        errorText: 'Browser/perangkat tidak mendukung GPS.',
      };
      setGps(errSnap);
      return errSnap;
    }

    setGps((prev) => ({
      ...prev,
      status: 'locating',
      errorText: undefined,
    }));

    return await new Promise<GpsSnapshot>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          const acc = Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : null;

          const baseSnap: GpsSnapshot = {
            latitude: lat,
            longitude: lng,
            accuracyMeters: acc,
            address: '',
            shortLabel: '',
            status: 'ready',
          };
          setGps(baseSnap);

          try {
            const geo = await reverseGeocodeCoords(lat, lng);
            const enriched: GpsSnapshot = {
              ...baseSnap,
              address: geo.address,
              shortLabel: geo.shortLabel,
            };
            setGps(enriched);
            resolve(enriched);
          } catch {
            resolve(baseSnap);
          }
        },
        (geoErr) => {
          const errText =
            geoErr.code === 1
              ? 'Izin lokasi GPS ditolak. Izinkan Lokasi di pengaturan browser HP agar geotag tampil di foto.'
              : 'Tidak bisa membaca titik GPS saat ini. Pastikan GPS HP aktif lalu tekan Muat Ulang GPS.';
          const failSnap: GpsSnapshot = {
            latitude: null,
            longitude: null,
            accuracyMeters: null,
            address: '',
            shortLabel: '',
            status: 'error',
            errorText: errText,
          };
          setGps(failSnap);
          resolve(failSnap);
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 25000 }
      );
    });
  }, []);

  // Automatically fetch GPS once when opening Sales Call tab
  const autoGpsTriedRef = useRef(false);
  useEffect(() => {
    if (subTab === 'capture' && !autoGpsTriedRef.current) {
      autoGpsTriedRef.current = true;
      void refreshGpsLocation();
    }
  }, [refreshGpsLocation, subTab]);

  // Re-compose watermark whenever photo frame, clientLocation, or GPS state changes
  useEffect(() => {
    if (!rawFrame) {
      setWatermarkedDataUrl(null);
      return;
    }
    let cancelled = false;
    setRenderingWatermark(true);
    void renderWatermarkedPhoto({
      sourceDataUrl: rawFrame.sourceDataUrl,
      salesName: effectiveSalesName,
      clientLocation,
      capturedTimeWita: rawFrame.capturedTimeWita,
      latitude: gps.latitude,
      longitude: gps.longitude,
      accuracyMeters: gps.accuracyMeters,
      gpsAddress: gps.address,
    })
      .then((out) => {
        if (!cancelled) setWatermarkedDataUrl(out);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Gagal membuat watermark foto.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setRenderingWatermark(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    clientLocation,
    effectiveSalesName,
    gps.accuracyMeters,
    gps.address,
    gps.latitude,
    gps.longitude,
    rawFrame,
  ]);

  const startSelfieCamera = useCallback(async () => {
    stopCameraStream();
    setCameraError(null);
    setCameraStarting(true);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraStarting(false);
      setCameraError(
        'Browser tidak mendukung kamera depan langsung. Buka halaman melalui HTTPS (Chrome/Safari) lalu izinkan akses kamera.'
      );
      return;
    }

    const isPermissionErr = (err: unknown): boolean => {
      const name = err instanceof Error ? err.name.toLowerCase() : '';
      const msg =
        err instanceof Error
          ? err.message.toLowerCase()
          : String(err).toLowerCase();
      return (
        name.includes('notallowed') ||
        msg.includes('permission') ||
        msg.includes('notallowed') ||
        msg.includes('denied')
      );
    };

    try {
      let stream: MediaStream;
      try {
        // Strictly request front (selfie) camera first
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { exact: 'user' },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
      } catch (exactErr) {
        if (isPermissionErr(exactErr)) {
          throw exactErr;
        }
        // Fallback: look for explicit front/selfie/webcam deviceId when exact facingMode fails (e.g. desktop webcam)
        const devices = navigator.mediaDevices.enumerateDevices
          ? await navigator.mediaDevices.enumerateDevices().catch(() => [])
          : [];
        const videoInputs = devices.filter((d) => d.kind === 'videoinput');
        const frontDevice = videoInputs.find((d) =>
          /front|user|selfie|facetime|integrated|webcam/i.test(d.label)
        );
        const hasOnlyRearLabeled =
          videoInputs.length > 0 &&
          videoInputs.every((d) => /back|rear|environment/i.test(d.label));

        if (frontDevice) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: { exact: frontDevice.deviceId },
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
            audio: false,
          });
        } else if (hasOnlyRearLabeled) {
          throw new Error(
            'Kamera depan (selfie) tidak terdeteksi. Sales Call wajib menggunakan kamera depan.'
          );
        } else {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: 'user',
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
            audio: false,
          });
        }
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch (err) {
      if (isPermissionErr(err)) {
        setCameraError(
          'Izin kamera ditolak. Aktifkan izin Kamera pada pengaturan browser HP lalu coba buka kamera selfie lagi.'
        );
      } else {
        setCameraError(
          err instanceof Error
            ? `Kamera depan gagal dibuka: ${err.message}`
            : 'Kamera depan (selfie) tidak dapat dibuka pada perangkat ini.'
        );
      }
    } finally {
      setCameraStarting(false);
    }
  }, [stopCameraStream]);

  const handleOpenCamera = () => {
    setCameraOpen(true);
    setSuccessMsg(null);
    if (gps.status !== 'ready') {
      void refreshGpsLocation();
    }
    window.setTimeout(() => {
      void startSelfieCamera();
    }, 60);
  };

  const handleCloseCamera = () => {
    stopCameraStream();
    setCameraOpen(false);
    setCameraError(null);
  };

  const handleSnapFromVideo = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) {
      setCameraError('Kamera depan belum siap menampilkan gambar.');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCameraError('Canvas tidak tersedia.');
      return;
    }

    // Draw natural un-mirrored front-camera frame so background office signs stay readable
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const capturedAt = new Date().toISOString();
    const capturedTimeWita = formatWitaStamp(capturedAt);
    const sourceDataUrl = canvas.toDataURL('image/jpeg', 0.92);

    setRawFrame({
      sourceDataUrl,
      width: canvas.width,
      height: canvas.height,
      capturedAt,
      capturedTimeWita,
    });

    stopCameraStream();
    setCameraOpen(false);

    if (gps.latitude === null || gps.longitude === null) {
      void refreshGpsLocation();
    }
  };

  const handleDownloadPreviewPhoto = () => {
    if (!watermarkedDataUrl) return;
    const link = document.createElement('a');
    const cleanLoc = (clientLocation.trim() || 'kunjungan')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 32);
    link.href = watermarkedDataUrl;
    link.download = `sales-call-${cleanLoc}-${getWitaDateString()}.jpg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleDownloadSavedPhoto = async (call: SalesCallRecord) => {
    try {
      let url: string;
      try {
        url = await loadSalesPhotoObjectUrl(call.photoId);
      } catch (localErr) {
        if (call.driveFileId) {
          const resp = await fetch(
            `/api/signage/gdrive/${encodeURIComponent(call.driveFileId)}`
          );
          if (!resp.ok) throw localErr;
          const blob = await resp.blob();
          url = URL.createObjectURL(blob);
        } else {
          throw localErr;
        }
      }
      const link = document.createElement('a');
      const cleanLoc = call.clientLocation
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 32);
      link.href = url;
      link.download = `sales-call-${cleanLoc}-${call.id}.jpg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengunduh foto.'
      );
    }
  };

  const handleSubmitSalesCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanLocation = clientLocation.trim();
    if (cleanLocation.length < 2) {
      setErrorMsg('Isi Lokasi Sales Call terlebih dahulu.');
      return;
    }
    if (!rawFrame || !watermarkedDataUrl) {
      setErrorMsg('Ambil foto kunjungan (Take Picture) terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await createSalesCall({
        clientLocation: cleanLocation,
        contactPerson: contactPerson.trim(),
        notes: notes.trim(),
        latitude: gps.latitude,
        longitude: gps.longitude,
        gpsAccuracyMeters: gps.accuracyMeters,
        gpsAddress: gps.address,
        capturedAt: rawFrame.capturedAt,
        photoDataUrl: watermarkedDataUrl,
      });
      setCalls(res.calls);
      setClientLocation('');
      setContactPerson('');
      setNotes('');
      setRawFrame(null);
      setWatermarkedDataUrl(null);
      setSuccessMsg(
        `Sales Call "${res.call.clientLocation}" atas nama ${res.call.salesName} berhasil disimpan${
          res.call.driveFileId ? ' & tersinkron ke Google Sheet + Drive' : ''
        }.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan Sales Call.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCall = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    setErrorMsg(null);
    try {
      const updated = await deleteSalesCall(id);
      setCalls(updated);
      setConfirmDeleteId(null);
      if (lightboxCall?.id === id) setLightboxCall(null);
      setSuccessMsg('Catatan Sales Call berhasil dihapus.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menghapus catatan Sales Call.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const uniqueSalesNames = useMemo(() => {
    const names = new Set<string>();
    for (const c of calls) {
      if (c.salesName) names.add(c.salesName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [calls]);

  const [sortBy, setSortBy] = useState<
    'newest' | 'oldest' | 'sales_asc' | 'client_asc'
  >('newest');

  const filteredCalls = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return calls
      .filter((c) => {
        if (!isWithinWitaDateRange(c.capturedAt || c.createdAt, startDate, endDate)) {
          return false;
        }
        if (isAdmin && salesFilter !== 'all' && c.salesName !== salesFilter) {
          return false;
        }
        if (!q) return true;
        return (
          c.salesName.toLowerCase().includes(q) ||
          c.clientLocation.toLowerCase().includes(q) ||
          (c.gpsAddress || '').toLowerCase().includes(q) ||
          (c.contactPerson || '').toLowerCase().includes(q) ||
          (c.notes || '').toLowerCase().includes(q)
        );
      })
      .slice()
      .sort((a, b) => {
        if (sortBy === 'oldest') {
          return (a.capturedAt || a.createdAt).localeCompare(b.capturedAt || b.createdAt);
        }
        if (sortBy === 'sales_asc') return a.salesName.localeCompare(b.salesName, 'id');
        if (sortBy === 'client_asc') return a.clientLocation.localeCompare(b.clientLocation, 'id');
        return (b.capturedAt || b.createdAt).localeCompare(a.capturedAt || a.createdAt);
      });
  }, [calls, endDate, isAdmin, salesFilter, searchText, sortBy, startDate]);

  const todayWita = getWitaDateString();
  const todayCallsCount = useMemo(
    () =>
      calls.filter(
        (c) => getWitaDateString(c.capturedAt || c.createdAt) === todayWita
      ).length,
    [calls, todayWita]
  );
  const geotaggedCount = useMemo(
    () =>
      filteredCalls.filter(
        (c) => c.latitude !== null && c.longitude !== null
      ).length,
    [filteredCalls]
  );

  const buildReportPayload = useCallback((): ReportExportPayload => {
    return {
      title: 'Laporan Sales Call - Aston Inn Mataram',
      subtitle: `Periode ${startDate || '-'} s/d ${endDate || '-'}${
        isAdmin && salesFilter !== 'all' ? ` · Sales: ${salesFilter}` : ''
      }`,
      fileBaseName: `Sales-Call-Aston-Inn-Mataram-${startDate}-sd-${endDate}`,
      metaLines: [
        `Dicetak oleh: ${effectiveSalesName}`,
        `Total Kunjungan: ${filteredCalls.length} (${geotaggedCount} dengan GPS Geotag)`,
      ],
      summaryMetrics: [
        { label: 'Total Kunjungan', value: String(filteredCalls.length) },
        { label: 'Dengan Geotag GPS', value: String(geotaggedCount) },
        {
          label: 'Total Sales Aktif',
          value: String(new Set(filteredCalls.map((c) => c.salesName)).size),
        },
      ],
      pdfOrientation: 'landscape',
      sheets: [
        {
          name: 'Sales Call',
          columns: [
            'No',
            'Waktu (WITA)',
            'Nama Sales',
            'Lokasi Sales Call',
            'PIC / Kontak',
            'Area GPS',
            'Koordinat Geotag',
            'Link Foto Drive',
            'Catatan',
          ],
          rows: filteredCalls.map((c, idx) => [
            idx + 1,
            c.capturedTimeWita,
            c.salesName,
            c.clientLocation,
            c.contactPerson || '-',
            c.gpsAddress || '-',
            c.latitude !== null && c.longitude !== null
              ? `${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)}`
              : 'Tidak ada GPS',
            c.driveUrl || '-',
            c.notes || '-',
          ]),
        },
      ],
    };
  }, [
    effectiveSalesName,
    endDate,
    filteredCalls,
    geotaggedCount,
    isAdmin,
    salesFilter,
    startDate,
  ]);

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Header Menu Sales & Sub-Menu Sales Call */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3.5 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
              <h2 className="font-display text-base sm:text-xl font-bold text-white truncate">
                Menu Sales
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-300">
              Sub-menu Sales Call: catat kunjungan sales langsung dari HP dengan nama user otomatis, lokasi kunjungan, foto selfie ber-geotagging, area GPS, dan stempel waktu.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <FeatureManualButton feature="sales" locale={locale} />
            <button
              type="button"
              onClick={() => void loadCalls()}
              disabled={loading}
              aria-label="Muat ulang data Sales Call"
              className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl border border-[#254578] bg-[#132B52] text-slate-200 hover:text-white hover:bg-[#193768] disabled:opacity-50 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Sub-Menu Sales + Sub-Tab Sales Call */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="Sub-menu Sales"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#071122] border border-[#1E3A63]"
          >
            <button
              type="button"
              role="tab"
              aria-selected="true"
              onClick={() => setSubTab('capture')}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 bg-[#D4A853] text-[#081428] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Briefcase className="w-3.5 h-3.5 shrink-0" />
              <span>Sales Call</span>
            </button>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#071122] border border-[#1E3A63] max-w-full">
            <button
              type="button"
              onClick={() => setSubTab('capture')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'capture'
                  ? 'bg-[#193768] text-[#E7C675] border border-[#D4A853]/50'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>Kunjungan &amp; Foto</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('history')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'history'
                  ? 'bg-[#193768] text-[#E7C675] border border-[#D4A853]/50'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              <HistoryIcon className="w-3.5 h-3.5 shrink-0" />
              <span>
                Riwayat &amp; Laporan ({calls.length})
              </span>
            </button>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-xs sm:text-sm text-red-200 flex items-start justify-between gap-2"
        >
          <span className="min-w-0 break-words">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-200 hover:text-white p-0.5 shrink-0"
            aria-label="Tutup pesan error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-start justify-between gap-2"
        >
          <div className="flex items-start gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
            <span className="min-w-0 break-words">{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-200 hover:text-white p-0.5 shrink-0"
            aria-label="Tutup pemberitahuan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {subTab === 'capture' && (
        <form
          onSubmit={handleSubmitSalesCall}
          className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start"
        >
          {/* Left Column: Sales Form & GPS */}
          <section className="lg:col-span-6 bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">
            <h3 className="font-display text-sm sm:text-base font-bold text-white">
              Detail Sales Call
            </h3>

            {/* Auto Sales Name (Locked from logged-in user) */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nama Sales (Otomatis dari Akun)
              </label>
              <div className="flex items-center justify-between gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#071122] border border-[#1E3A63]">
                <div className="flex items-center gap-2 min-w-0">
                  <UserCheck className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
                  <span className="text-sm font-semibold text-white truncate">
                    {effectiveSalesName}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 shrink-0 truncate max-w-[140px]">
                  {salesDepartment}
                </span>
              </div>
            </div>

            {/* Client Location filled by Sales */}
            <div>
              <label
                htmlFor="sales-client-location"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Lokasi Sales Call <span className="text-[#E7C675]">*</span>
              </label>
              <input
                id="sales-client-location"
                type="text"
                required
                maxLength={180}
                value={clientLocation}
                onChange={(e) => setClientLocation(e.target.value)}
                placeholder="Misal: PT Bank NTB Syariah / Dinas Pariwisata NTB"
                className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:bg-[#071122] focus:border-[#D4A853] focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30"
              />
            </div>

            {/* Optional PIC / Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label
                  htmlFor="sales-pic"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  PIC / Kontak Klien (Opsional)
                </label>
                <input
                  id="sales-pic"
                  type="text"
                  maxLength={120}
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder="Nama & jabatan / WA"
                  className="w-full min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:bg-[#071122] focus:border-[#D4A853] focus:outline-none"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Waktu Kunjungan (WITA)
                </label>
                <div className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#071122] border border-[#1E3A63] flex items-center gap-2 text-xs font-mono text-slate-200 tabular-nums truncate">
                  <Clock className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
                  <span className="truncate">
                    {rawFrame
                      ? rawFrame.capturedTimeWita
                      : formatWitaStamp(new Date().toISOString())}
                  </span>
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="sales-notes"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Catatan Kunjungan (Opsional)
              </label>
              <textarea
                id="sales-notes"
                rows={2}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ringkasan pertemuan, kebutuhan acara/kamar, atau rencana tindak lanjut..."
                className="w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:bg-[#071122] focus:border-[#D4A853] focus:outline-none"
              />
            </div>

            {/* Geotag GPS Card */}
            <div className="rounded-xl border border-[#1E3A63] bg-[#071122] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-4 h-4 text-[#E7C675] shrink-0" />
                  <span className="text-xs font-semibold text-white truncate">
                    Geotagging Lokasi GPS
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshGpsLocation()}
                  disabled={gps.status === 'locating'}
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#254578] bg-[#132B52] text-[11px] font-semibold text-[#E7C675] hover:bg-[#193768] disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${gps.status === 'locating' ? 'animate-spin' : ''}`}
                  />
                  <span>Perbarui GPS</span>
                </button>
              </div>

              {gps.status === 'locating' && (
                <p className="text-xs text-slate-300 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E7C675]" />
                  <span>Mengambil titik GPS dan nama jalan/area...</span>
                </p>
              )}

              {gps.status === 'ready' &&
                gps.latitude !== null &&
                gps.longitude !== null && (
                  <div className="space-y-1 text-xs">
                    {gps.address && (
                      <p className="text-slate-100 font-medium break-words">
                        {gps.address}
                      </p>
                    )}
                    <p className="font-mono text-[11px] text-[#E7C675] tabular-nums">
                      {gps.latitude.toFixed(6)}, {gps.longitude.toFixed(6)}
                      {gps.accuracyMeters !== null
                        ? ` (±${gps.accuracyMeters} m)`
                        : ''}
                    </p>
                  </div>
                )}

              {gps.status === 'error' && (
                <p className="text-xs text-amber-300 leading-relaxed break-words">
                  {gps.errorText}
                </p>
              )}

              {gps.status === 'idle' && (
                <p className="text-xs text-slate-400">
                  Menunggu koordinat GPS perangkat...
                </p>
              )}
            </div>
          </section>

          {/* Right Column: Mandatory Front-Camera Selfie + Live Watermark Preview + Submit */}
          <section className="lg:col-span-6 bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-sm sm:text-base font-bold text-white">
                  Take Picture · Wajib Selfie (Kamera Depan)
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Wajib ambil foto selfie langsung lewat kamera depan (tanpa upload dari folder/galeri). Watermark koordinat GPS, nama area, nama sales, lokasi kunjungan, dan jam WITA otomatis tercetak di foto.
                </p>
              </div>
            </div>

            {/* Front Camera Viewfinder OR Watermarked Selfie Preview OR Empty Trigger */}
            {cameraOpen ? (
              <div key="sales-camera-open" className="space-y-3">
                <div className="relative rounded-xl overflow-hidden bg-black border border-[#254578] aspect-[4/3]">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                  {cameraStarting && (
                    <div
                      key="sales-cam-starting"
                      className="absolute inset-0 bg-[#071122]/85 flex flex-col items-center justify-center gap-2 text-xs text-slate-200"
                    >
                      <Loader2 className="w-6 h-6 animate-spin text-[#E7C675]" />
                      <span>Membuka kamera depan (selfie)...</span>
                    </div>
                  )}

                  {/* Front-camera badge & close button */}
                  <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-[#071122]/80 border border-[#D4A853]/40 text-[11px] font-semibold text-[#E7C675]">
                      Selfie · Kamera Depan
                    </span>
                    <button
                      type="button"
                      onClick={handleCloseCamera}
                      aria-label="Tutup kamera"
                      className="min-h-[38px] min-w-[38px] rounded-lg bg-[#071122]/80 border border-white/20 text-white hover:bg-red-600/80 inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Live Watermark HUD preview at bottom of viewfinder */}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/88 via-black/60 to-transparent px-3 py-2.5 text-[11px] text-white space-y-0.5 pointer-events-none">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[#E7C675] font-semibold">
                      <span>ASTON INN MATARAM · SALES CALL</span>
                      <span className="tabular-nums text-white">{liveTimeLabel}</span>
                    </div>
                    <p className="truncate font-medium">
                      {effectiveSalesName}
                      {clientLocation.trim() ? ` · ${clientLocation.trim()}` : ''}
                    </p>
                    <p className="font-mono text-[10px] text-[#E7C675] truncate">
                      {gps.latitude !== null && gps.longitude !== null
                        ? `${gps.latitude.toFixed(6)}, ${gps.longitude.toFixed(6)}${
                            gps.shortLabel ? ` · ${gps.shortLabel}` : ''
                          }`
                        : gps.status === 'locating'
                          ? 'Mencari titik GPS...'
                          : 'GPS belum aktif'}
                    </p>
                  </div>
                </div>

                {cameraError && (
                  <p className="text-xs text-amber-300 leading-relaxed">
                    {cameraError}
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => void handleSnapFromVideo()}
                  disabled={cameraStarting || Boolean(cameraError)}
                  className="w-full min-h-[46px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>Ambil Foto Selfie Sekarang</span>
                </button>
              </div>
            ) : watermarkedDataUrl ? (
              <div key="sales-photo-preview" className="space-y-3">
                <div className="relative rounded-xl overflow-hidden border border-[#254578] bg-[#071122]">
                  <img
                    src={watermarkedDataUrl}
                    alt="Hasil foto selfie Sales Call dengan watermark geotag"
                    className="w-full h-auto max-h-[380px] object-contain mx-auto"
                  />
                  {renderingWatermark && (
                    <div className="absolute inset-0 bg-[#071122]/60 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-[#E7C675]" />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenCamera}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#E7C675]" />
                    <span>Selfie Ulang</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPreviewPhoto}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-[#E7C675] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Foto</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRawFrame(null);
                      setWatermarkedDataUrl(null);
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-red-400/30 bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Foto</span>
                  </button>
                </div>
              </div>
            ) : (
              <div
                key="sales-camera-empty"
                className="rounded-xl border border-dashed border-[#254578] bg-[#071122] p-5 text-center space-y-3"
              >
                <div className="w-11 h-11 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center mx-auto">
                  <Camera className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs sm:text-sm font-semibold text-white">
                    Belum ada foto selfie kunjungan
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Wajib selfie langsung menggunakan kamera depan (upload foto dari folder/galeri dinonaktifkan).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenCamera}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>Buka Kamera Selfie (Take Picture)</span>
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={
                submitting ||
                renderingWatermark ||
                !watermarkedDataUrl ||
                clientLocation.trim().length < 2
              }
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting ? (
                <Loader2 key="save-busy" className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <CheckCircle2 key="save-idle" className="w-4 h-4 shrink-0" />
              )}
              {submitting ? (
                <span key="label-saving">Menyimpan Sales Call...</span>
              ) : (
                <span key="label-save">Simpan Catatan Sales Call</span>
              )}
            </button>
          </section>
        </form>
      )}

      {subTab === 'history' && (
        <section className="space-y-4">
          {/* Summary Strip + Filters + Exports */}
          <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
              <div className="rounded-xl bg-[#071122] border border-[#1E3A63] p-3">
                <p className="text-[11px] text-slate-400">Hari Ini (WITA)</p>
                <p className="text-lg sm:text-2xl font-bold text-white tabular-nums mt-0.5">
                  {todayCallsCount}
                </p>
              </div>
              <div className="rounded-xl bg-[#071122] border border-[#1E3A63] p-3">
                <p className="text-[11px] text-slate-400">Total Tersaring</p>
                <p className="text-lg sm:text-2xl font-bold text-[#E7C675] tabular-nums mt-0.5">
                  {filteredCalls.length}
                </p>
              </div>
              <div className="rounded-xl bg-[#071122] border border-[#1E3A63] p-3">
                <p className="text-[11px] text-slate-400">Dengan Geotag GPS</p>
                <p className="text-lg sm:text-2xl font-bold text-emerald-300 tabular-nums mt-0.5">
                  {geotaggedCount}
                </p>
              </div>
            </div>

            {/* Filter Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Cari lokasi, area GPS, sales..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <div className="min-w-0">
                <ReportDatePicker
                  ariaLabel="Dari tanggal laporan Sales"
                  value={startDate}
                  dataDates={calls.map((c) => getWitaDateString(c.capturedAt || c.createdAt))}
                  clearable
                  placeholder="Dari tanggal"
                  onChange={setStartDate}
                  className="w-full min-h-[42px]"
                />
              </div>

              <div className="min-w-0">
                <ReportDatePicker
                  ariaLabel="Sampai tanggal laporan Sales"
                  value={endDate}
                  dataDates={calls.map((c) => getWitaDateString(c.capturedAt || c.createdAt))}
                  clearable
                  placeholder="Sampai tanggal"
                  onChange={setEndDate}
                  className="w-full min-h-[42px]"
                />
              </div>

              {isAdmin && (
                <div className="min-w-0">
                  <select
                    aria-label="Filter nama sales"
                    value={salesFilter}
                    onChange={(e) => setSalesFilter(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                  >
                    <option value="all">Semua Sales ({calls.length})</option>
                    {uniqueSalesNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="min-w-0">
                <select
                  aria-label="Urutkan laporan sales"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(
                      e.target.value as 'newest' | 'oldest' | 'sales_asc' | 'client_asc'
                    )
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                >
                  <option value="newest">Urut: Terbaru</option>
                  <option value="oldest">Urut: Terlama</option>
                  <option value="sales_asc">Urut: Nama Sales (A–Z)</option>
                  <option value="client_asc">Urut: Lokasi Klien (A–Z)</option>
                </select>
              </div>
            </div>

            <ReportExportActions buildExportPayload={buildReportPayload} />
          </div>

          {/* List */}
          {loading ? (
            <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-10 text-center space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#E7C675] mx-auto" />
              <p className="text-xs text-slate-300">Memuat riwayat Sales Call...</p>
            </div>
          ) : filteredCalls.length === 0 ? (
            <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-10 text-center space-y-1.5">
              <Briefcase className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-sm font-semibold text-white">
                Belum ada catatan Sales Call pada filter ini
              </p>
              <p className="text-xs text-slate-400">
                Buka tab Kunjungan &amp; Foto untuk mencatat kunjungan baru.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCalls.map((call) => {
                const mapsUrl =
                  call.latitude !== null && call.longitude !== null
                    ? `https://www.google.com/maps?q=${call.latitude},${call.longitude}`
                    : null;
                return (
                  <article
                    key={call.id}
                    className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxCall(call)}
                      className="w-full aspect-[16/10] bg-[#071122] overflow-hidden block cursor-pointer"
                    >
                      <SalesPhotoThumb
                        photoId={call.photoId}
                        driveFileId={call.driveFileId}
                        alt={`Foto Sales Call ${call.clientLocation}`}
                        className="w-full h-full object-cover hover:scale-[1.02] transition-transform"
                      />
                    </button>

                    <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between min-w-0">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-display text-sm sm:text-base font-bold text-white break-words">
                            {call.clientLocation}
                          </h4>
                        </div>
                        <p className="text-xs text-[#E7C675] font-medium">
                          {call.salesName} · {call.capturedTimeWita}
                        </p>
                        {call.contactPerson && (
                          <p className="text-xs text-slate-200 break-words">
                            PIC: {call.contactPerson}
                          </p>
                        )}
                        {call.gpsAddress && (
                          <p className="text-xs text-slate-300 break-words">
                            Area GPS: {call.gpsAddress}
                          </p>
                        )}
                        {call.latitude !== null && call.longitude !== null && (
                          <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {call.latitude.toFixed(6)}, {call.longitude.toFixed(6)}
                            {call.gpsAccuracyMeters !== null
                              ? ` (±${call.gpsAccuracyMeters} m)`
                              : ''}
                          </p>
                        )}
                        {call.notes && (
                          <p className="text-xs text-slate-300 pt-1 border-t border-[#1E3A63] break-words">
                            {call.notes}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E3A63]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDownloadSavedPhoto(call)}
                            className="min-h-[36px] px-2.5 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-[11px] font-semibold text-[#E7C675] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Unduh Foto</span>
                          </button>
                          {call.driveUrl && (
                            <a
                              href={call.driveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[36px] px-2.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 text-[11px] font-semibold text-emerald-200 inline-flex items-center gap-1"
                            >
                              <span>Drive</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {mapsUrl && (
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[36px] px-2.5 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1"
                            >
                              <MapPin className="w-3.5 h-3.5 text-[#E7C675]" />
                              <span>Peta</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>

                        {confirmDeleteId === call.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteCall(call.id)}
                              disabled={deletingId === call.id}
                              className="min-h-[34px] px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer"
                            >
                              {deletingId === call.id ? (
                                <span key="del-busy">Menghapus...</span>
                              ) : (
                                <span key="del-confirm">Ya, Hapus</span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[34px] px-2 rounded-lg bg-[#132B52] text-slate-300 text-[11px] font-semibold cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(call.id)}
                            aria-label="Hapus catatan Sales Call"
                            className="min-h-[36px] min-w-[36px] px-2 rounded-lg border border-red-400/30 bg-red-500/10 hover:bg-red-500/20 text-red-200 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Lightbox Modal for Full Photo View */}
      {lightboxCall && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Foto ${lightboxCall.clientLocation}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxCall(null);
          }}
          className="fixed inset-0 z-50 bg-[#040B16]/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div className="w-full max-w-3xl max-h-[92dvh] bg-[#0E2242] border border-[#254578] rounded-2xl overflow-hidden flex flex-col shadow-2xl">
            <div className="px-4 py-3 border-b border-[#1E3A63] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-white truncate">
                  {lightboxCall.clientLocation}
                </h3>
                <p className="text-xs text-[#E7C675] truncate">
                  {lightboxCall.salesName} · {lightboxCall.capturedTimeWita}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxCall(null)}
                aria-label="Tutup pratinjau foto"
                className="min-h-[38px] min-w-[38px] rounded-xl border border-[#254578] bg-[#132B52] text-slate-200 hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-auto bg-[#071122] p-2 sm:p-4 flex items-center justify-center">
              <SalesPhotoThumb
                photoId={lightboxCall.photoId}
                driveFileId={lightboxCall.driveFileId}
                alt={lightboxCall.clientLocation}
                className="max-w-full max-h-[70dvh] object-contain rounded-lg"
              />
            </div>
            <div className="px-4 py-3 border-t border-[#1E3A63] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <p className="text-xs text-slate-300 truncate min-w-0">
                {lightboxCall.gpsAddress ||
                  (lightboxCall.latitude !== null && lightboxCall.longitude !== null
                    ? `${lightboxCall.latitude.toFixed(6)}, ${lightboxCall.longitude.toFixed(6)}`
                    : 'Tanpa koordinat GPS')}
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {lightboxCall.driveUrl && (
                  <a
                    href={lightboxCall.driveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <span>Lihat di Drive</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void handleDownloadSavedPhoto(lightboxCall)}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Foto JPG</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
