import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  History,
  ImagePlus,
  Loader2,
  Mail,
  Phone,
  QrCode,
  RotateCcw,
  Trash2,
  Wifi,
} from 'lucide-react';

interface ScanHistoryItem {
  id: string;
  text: string;
  source: 'camera' | 'gallery';
  scannedAt: string;
}

const HISTORY_STORAGE_KEY = 'aston_public_qr_history_v1';
const MAX_HISTORY = 10;

function loadHistory(): ScanHistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ScanHistoryItem =>
          Boolean(
            item &&
              typeof item.id === 'string' &&
              typeof item.text === 'string' &&
              typeof item.scannedAt === 'string'
          )
      )
      .slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}

function saveHistory(items: ScanHistoryItem[]): void {
  try {
    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_HISTORY))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function formatWita(iso: string): string {
  try {
    return (
      new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Makassar',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(iso)) + ' WITA'
    );
  } catch {
    return iso;
  }
}

function getSafeHref(text: string): {
  kind: 'url' | 'tel' | 'mailto' | 'wifi' | 'text';
  href?: string;
  wifi?: { ssid: string; auth: string; password: string };
} {
  const trimmed = text.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return { kind: 'url', href: parsed.toString() };
      }
    } catch {
      return { kind: 'text' };
    }
  }
  if (/^tel:[+\d\-() ]{3,}$/i.test(trimmed)) {
    return { kind: 'tel', href: trimmed };
  }
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+/i.test(trimmed)) {
    return { kind: 'mailto', href: trimmed };
  }
  if (/^WIFI:/i.test(trimmed)) {
    const body = trimmed.slice(5);
    const getField = (key: string) => {
      const match = body.match(new RegExp(`(?:^|;)${key}:((?:\\\\.|[^;])*)`, 'i'));
      return match ? match[1].replace(/\\([\\;,:"])/g, '$1') : '';
    };
    const ssid = getField('S');
    const auth = getField('T') || 'nopass';
    const password = getField('P');
    if (ssid) {
      return { kind: 'wifi', wifi: { ssid, auth, password } };
    }
  }
  return { kind: 'text' };
}

export const PublicQrScannerView: React.FC = () => {
  const reactId = useId().replace(/:/g, '');
  const cameraRegionId = `public-qr-camera-${reactId}`;
  const fileRegionId = `public-qr-file-${reactId}`;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const mountedRef = useRef(true);
  const startSeqRef = useRef(0);
  const lastScanRef = useRef<{ text: string; at: number } | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [fileBusy, setFileBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<ScanHistoryItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [history, setHistory] = useState<ScanHistoryItem[]>(() => loadHistory());

  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    if (inst) {
      try {
        if (inst.isScanning) {
          await inst.stop();
        }
      } catch {
        // Ignore already-stopped scanner errors
      }
      try {
        const host = document.getElementById(cameraRegionId);
        if (host) {
          inst.clear();
          host.replaceChildren();
        }
      } catch {
        // Ignore cleanup errors
      }
    }
    if (mountedRef.current) {
      setCameraActive(false);
    }
  }, [cameraRegionId]);

  const recordDecoded = useCallback(
    (rawText: string, source: 'camera' | 'gallery') => {
      const clean = rawText.trim();
      if (!clean) return;
      const now = Date.now();
      if (
        source === 'camera' &&
        lastScanRef.current &&
        lastScanRef.current.text === clean &&
        now - lastScanRef.current.at < 2500
      ) {
        return;
      }
      lastScanRef.current = { text: clean, at: now };
      const entry: ScanHistoryItem = {
        id: `qr-${now}-${Math.random().toString(36).slice(2, 6)}`,
        text: clean,
        source,
        scannedAt: new Date(now).toISOString(),
      };
      setLatestResult(entry);
      setErrorMsg(null);
      setHistory((prev) => {
        const next = [entry, ...prev.filter((p) => p.text !== clean)].slice(
          0,
          MAX_HISTORY
        );
        saveHistory(next);
        return next;
      });
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(80);
        } catch {
          // Ignore unsupported vibrate
        }
      }
    },
    []
  );

  const startCamera = useCallback(
    async (preferredFacing: 'environment' | 'user' = facingMode) => {
      if (cameraBusy) return;
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg(
          'Browser ini tidak mendukung kamera langsung. Silakan gunakan tombol "Upload dari Galeri" atau buka melalui HTTPS.'
        );
        return;
      }

      const seq = ++startSeqRef.current;
      setErrorMsg(null);
      setCameraBusy(true);
      setPreviewUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return null;
      });

      try {
        await stopCamera();
        if (!mountedRef.current || startSeqRef.current !== seq) return;
        if (!document.getElementById(cameraRegionId)) {
          throw new Error('Area kamera belum siap.');
        }

        const inst = new Html5Qrcode(cameraRegionId, { verbose: false });
        scannerRef.current = inst;
        const scanConfig = {
          fps: 12,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
            const size = Math.max(180, Math.min(280, Math.floor(minEdge * 0.72)));
            return { width: size, height: size };
          },
        };

        const onSuccess = (decodedText: string) => {
          recordDecoded(decodedText, 'camera');
          void stopCamera();
        };
        const onFailure = () => {
          // Ignore per-frame decode misses
        };

        const isPermissionErr = (err: unknown) => {
          const name = err instanceof Error ? err.name.toLowerCase() : '';
          const msg =
            err instanceof Error
              ? err.message.toLowerCase()
              : String(err).toLowerCase();
          return (
            name.includes('notallowed') ||
            msg.includes('permission') ||
            msg.includes('denied')
          );
        };

        const fallbackFacing = preferredFacing === 'environment' ? 'user' : 'environment';

        try {
          await inst.start(
            { facingMode: preferredFacing },
            scanConfig,
            onSuccess,
            onFailure
          );
        } catch (primaryErr) {
          if (isPermissionErr(primaryErr)) throw primaryErr;
          try {
            await inst.start(
              { facingMode: fallbackFacing },
              scanConfig,
              onSuccess,
              onFailure
            );
            if (mountedRef.current) setFacingMode(fallbackFacing);
          } catch (secondaryErr) {
            if (isPermissionErr(secondaryErr)) throw secondaryErr;
            const cameras = await Html5Qrcode.getCameras().catch(() => []);
            if (!cameras || cameras.length === 0) throw secondaryErr;
            const pick =
              preferredFacing === 'environment'
                ? cameras.find((c) => /back|rear|environment|belakang/i.test(c.label)) ||
                  cameras[cameras.length - 1]
                : cameras.find((c) => /front|user|selfie|depan/i.test(c.label)) ||
                  cameras[0];
            await inst.start(pick.id, scanConfig, onSuccess, onFailure);
          }
        }

        if (!mountedRef.current || startSeqRef.current !== seq) {
          await stopCamera();
          return;
        }
        setCameraActive(true);
      } catch (err) {
        await stopCamera();
        if (!mountedRef.current || startSeqRef.current !== seq) return;
        const name = err instanceof Error ? err.name.toLowerCase() : '';
        const msg =
          err instanceof Error
            ? err.message.toLowerCase()
            : String(err).toLowerCase();
        if (
          name.includes('notallowed') ||
          msg.includes('permission') ||
          msg.includes('denied')
        ) {
          setErrorMsg(
            'Izin kamera ditolak oleh browser. Izinkan akses kamera atau gunakan fitur "Upload dari Galeri".'
          );
        } else if (name.includes('notreadable') || msg.includes('in use')) {
          setErrorMsg(
            'Kamera sedang dipakai aplikasi lain. Tutup aplikasi tersebut atau gunakan "Upload dari Galeri".'
          );
        } else {
          setErrorMsg(
            'Kamera tidak dapat diakses pada perangkat ini. Silakan gunakan tombol "Upload dari Galeri".'
          );
        }
      } finally {
        if (mountedRef.current && startSeqRef.current === seq) {
          setCameraBusy(false);
        }
      }
    },
    [cameraBusy, cameraRegionId, facingMode, recordDecoded, stopCamera]
  );

  const handleToggleCameraFacing = async () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (cameraActive) {
      await startCamera(nextFacing);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    await stopCamera();
    setErrorMsg(null);
    setFileBusy(true);

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return objectUrl;
    });

    try {
      const host = document.getElementById(fileRegionId);
      if (host) host.replaceChildren();
      const fileScanner = new Html5Qrcode(fileRegionId, { verbose: false });
      try {
        const decodedText = await fileScanner.scanFile(file, false);
        recordDecoded(decodedText, 'gallery');
      } finally {
        try {
          fileScanner.clear();
        } catch {
          // Ignore clear errors
        }
      }
    } catch {
      setErrorMsg(
        'QR Code tidak ditemukan pada gambar tersebut. Pastikan foto jelas, terang, tidak terpotong, dan tidak buram.'
      );
    } finally {
      if (mountedRef.current) {
        setFileBusy(false);
      }
    }
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // Ignore copy fallback failure
      }
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === id ? null : cur));
    }, 1800);
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveHistory([]);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      startSeqRef.current += 1;
      void stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const parsedLatest = useMemo(
    () => (latestResult ? getSafeHref(latestResult.text) : null),
    [latestResult]
  );

  return (
    <div className="space-y-4 sm:space-y-5 max-w-2xl mx-auto">
      {/* Header Card */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-lg font-bold text-white leading-tight">
              Scan QR Code
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
              Pindai QR Code langsung dengan kamera atau unggah foto/screenshot dari galeri — tanpa perlu login.
            </p>
          </div>
        </div>
      </section>

      {/* Scanner Area */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
        {/* Hidden container for gallery file decoding */}
        <div id={fileRegionId} className="hidden" aria-hidden="true" />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
          aria-label="Pilih gambar QR Code dari galeri"
        />

        {/* Camera / Preview Box */}
        <div className="relative w-full min-h-[260px] sm:min-h-[300px] rounded-2xl overflow-hidden border border-[#254578] bg-[#071122] flex items-center justify-center">
          <div
            id={cameraRegionId}
            translate="no"
            className="w-full min-h-[260px] sm:min-h-[300px]"
          />

          {!cameraActive && previewUrl && (
            <div className="absolute inset-0 bg-[#071122] flex items-center justify-center p-3">
              <img
                src={previewUrl}
                alt="Pratinjau gambar QR dari galeri"
                className="max-h-[280px] max-w-full rounded-xl object-contain"
              />
            </div>
          )}

          {!cameraActive && !previewUrl && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-2.5 bg-[#0B1B36]">
              <div className="w-16 h-16 rounded-2xl border border-[#254578] bg-[#132B52] flex items-center justify-center text-[#E7C675]">
                <QrCode className="w-9 h-9" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-white">
                Siap memindai QR Code
              </p>
              <p className="text-xs text-slate-300 max-w-xs">
                Tekan <strong className="text-[#E7C675]">Buka Kamera</strong> untuk scan langsung atau{' '}
                <strong className="text-white">Upload dari Galeri</strong> untuk membaca foto QR.
              </p>
            </div>
          )}

          {fileBusy && (
            <div className="absolute inset-0 bg-[#081428]/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-xs text-[#E7C675] font-semibold">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span>Membaca QR Code dari gambar...</span>
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {!cameraActive ? (
            <button
              type="button"
              disabled={cameraBusy || fileBusy}
              onClick={() => void startCamera(facingMode)}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {cameraBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>Buka Kamera</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={cameraBusy}
              onClick={() => void stopCamera()}
              className="min-h-[46px] px-4 py-2.5 rounded-xl border border-red-400/40 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <CameraOff className="w-4 h-4" />
              <span>Hentikan Kamera</span>
            </button>
          )}

          <button
            type="button"
            disabled={fileBusy}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 text-[#E7C675]" />
            <span>Upload dari Galeri</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <button
            type="button"
            disabled={cameraBusy}
            onClick={() => void handleToggleCameraFacing()}
            className="inline-flex items-center gap-1.5 text-slate-300 hover:text-[#E7C675] font-medium cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              Kamera: {facingMode === 'environment' ? 'Belakang' : 'Depan'} (Ganti)
            </span>
          </button>
          <span>Format didukung: Link, Teks, WiFi, Telepon, Email</span>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Latest Decoded Result */}
      {latestResult && parsedLatest && (
        <section className="bg-[#0E2242] border border-emerald-400/50 rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-300 text-sm font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>QR Code Terbaca</span>
            </div>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {latestResult.source === 'camera' ? 'Kamera' : 'Galeri'} ·{' '}
              {formatWita(latestResult.scannedAt)}
            </span>
          </div>

          {parsedLatest.kind === 'wifi' && parsedLatest.wifi ? (
            <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3.5 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-[#E7C675] font-bold">
                <Wifi className="w-4 h-4" />
                <span>Info Jaringan WiFi</span>
              </div>
              <div className="grid grid-cols-[88px_1fr] gap-y-1.5 text-slate-300">
                <span className="text-slate-400">Nama WiFi</span>
                <span className="font-semibold text-white break-all">
                  {parsedLatest.wifi.ssid}
                </span>
                <span className="text-slate-400">Keamanan</span>
                <span>{parsedLatest.wifi.auth}</span>
                {parsedLatest.wifi.password && (
                  <>
                    <span className="text-slate-400">Password</span>
                    <span className="font-mono text-white break-all">
                      {parsedLatest.wifi.password}
                    </span>
                  </>
                )}
              </div>
              {parsedLatest.wifi.password && (
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(parsedLatest.wifi!.password, 'wifi-pass')
                  }
                  className="mt-2 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedId === 'wifi-pass' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Password Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Password WiFi</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3.5 text-sm text-white break-all select-all leading-relaxed">
              {latestResult.text}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {parsedLatest.kind === 'url' && parsedLatest.href && (
              <a
                href={parsedLatest.href}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Buka Link</span>
              </a>
            )}
            {parsedLatest.kind === 'tel' && parsedLatest.href && (
              <a
                href={parsedLatest.href}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors"
              >
                <Phone className="w-4 h-4" />
                <span>Hubungi Nomor</span>
              </a>
            )}
            {parsedLatest.kind === 'mailto' && parsedLatest.href && (
              <a
                href={parsedLatest.href}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors"
              >
                <Mail className="w-4 h-4" />
                <span>Kirim Email</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => void handleCopy(latestResult.text, latestResult.id)}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {copiedId === latestResult.id ? (
                <>
                  <Check className="w-4 h-4 text-emerald-300" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-[#E7C675]" />
                  <span>Salin Hasil</span>
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Recent Local Scan History */}
      {history.length > 0 && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-[#E7C675]" />
              <span>Riwayat Scan di Perangkat Ini</span>
            </h2>
            <button
              type="button"
              onClick={handleClearHistory}
              className="text-[11px] font-medium text-slate-400 hover:text-red-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus</span>
            </button>
          </div>

          <div className="divide-y divide-[#1E3A63]">
            {history.map((item) => {
              const info = getSafeHref(item.text);
              return (
                <div
                  key={item.id}
                  className="py-2.5 flex items-start justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => setLatestResult(item)}
                    className="min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <p className="text-xs sm:text-sm text-slate-100 group-hover:text-[#E7C675] truncate">
                      {item.text}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                      {item.source === 'camera' ? 'Kamera' : 'Galeri'} ·{' '}
                      {formatWita(item.scannedAt)}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {info.kind === 'url' && info.href && (
                      <a
                        href={info.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Buka link"
                        className="w-8 h-8 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-[#E7C675] flex items-center justify-center"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.text, item.id)}
                      aria-label="Salin hasil scan"
                      className="w-8 h-8 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
