import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Keyboard,
  Loader2,
  QrCode,
  Send,
} from 'lucide-react';

interface MealQrScannerProps {
  disabled?: boolean;
  isSubmitting?: boolean;
  onDetected: (qrText: string) => Promise<void>;
}

export const MealQrScanner: React.FC<MealQrScannerProps> = ({
  disabled = false,
  isSubmitting = false,
  onDetected,
}) => {
  const reactId = useId().replace(/:/g, '');
  const regionId = `meal-qr-reader-${reactId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanLockRef = useRef(false);
  const lastDecodedRef = useRef<{ text: string; at: number } | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [manualCode, setManualCode] = useState('');

  const handleDecodedValue = useCallback(
    async (decodedText: string) => {
      const clean = decodedText.trim();
      if (!clean || disabled || scanLockRef.current) return;

      const now = Date.now();
      if (
        lastDecodedRef.current &&
        lastDecodedRef.current.text === clean &&
        now - lastDecodedRef.current.at < 3000
      ) {
        return;
      }

      scanLockRef.current = true;
      lastDecodedRef.current = { text: clean, at: now };
      try {
        await onDetected(clean);
      } finally {
        setTimeout(() => {
          scanLockRef.current = false;
        }, 1800);
      }
    },
    [disabled, onDetected]
  );

  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    if (!inst) {
      setCameraActive(false);
      return;
    }
    try {
      if (inst.isScanning) {
        await inst.stop();
      }
      await inst.clear();
    } catch {
      // Ignore cleanup errors on already-stopped scanner
    } finally {
      scannerRef.current = null;
      setCameraActive(false);
    }
  }, []);

  const startCamera = useCallback(async () => {
    if (disabled || cameraBusy) return;
    setCameraError(null);
    setCameraBusy(true);
    try {
      await stopCamera();
      const inst = new Html5Qrcode(regionId, { verbose: false });
      scannerRef.current = inst;
      const scanConfig = {
        fps: 10,
        qrbox: { width: 240, height: 240 },
        aspectRatio: 1.0,
      };
      const onScanSuccess = (decodedText: string) => {
        void handleDecodedValue(decodedText);
      };
      const onScanFailure = () => {
        // Ignore per-frame decode misses
      };

      try {
        await inst.start(
          { facingMode: 'user' },
          scanConfig,
          onScanSuccess,
          onScanFailure
        );
      } catch (frontErr) {
        const frontMsg =
          frontErr instanceof Error ? frontErr.message.toLowerCase() : '';
        if (
          frontMsg.includes('permission') ||
          frontMsg.includes('notallowed')
        ) {
          throw frontErr;
        }
        await inst.start(
          { facingMode: 'environment' },
          scanConfig,
          onScanSuccess,
          onScanFailure
        );
      }
      setCameraActive(true);
    } catch (err) {
      await stopCamera();
      const msg = err instanceof Error ? err.message : String(err);
      setCameraError(
        msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')
          ? 'Izin kamera ditolak. Izinkan akses kamera di browser atau gunakan Input Kode.'
          : 'Kamera tidak tersedia pada perangkat ini. Silakan gunakan Input Kode.'
      );
    } finally {
      setCameraBusy(false);
    }
  }, [cameraBusy, disabled, handleDecodedValue, regionId, stopCamera]);

  useEffect(() => {
    if (disabled) {
      void stopCamera();
    }
    return () => {
      void stopCamera();
    };
  }, [disabled, stopCamera]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim() || disabled || isSubmitting) return;
    await handleDecodedValue(manualCode.trim());
    setManualCode('');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#254578] bg-[#071122] p-4 flex flex-col items-center justify-center gap-3">
        <div
          id={regionId}
          className={`w-full max-w-[320px] min-h-[240px] rounded-xl overflow-hidden bg-[#0B1B36] border border-[#1E3A63] flex items-center justify-center ${
            cameraActive ? '' : 'p-6'
          }`}
        >
          {!cameraActive && (
            <div className="text-center space-y-2.5">
              <QrCode className="w-12 h-12 text-[#E7C675] mx-auto" aria-hidden="true" />
              <p className="text-xs sm:text-sm font-medium text-slate-200">
                Aktifkan kamera depan lalu arahkan ke QR Code kantin
              </p>
              <p className="text-[11px] text-slate-400">
                Absensi langsung tercatat otomatis begitu QR valid terbaca
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 w-full">
          {!cameraActive ? (
            <button
              type="button"
              disabled={disabled || cameraBusy || isSubmitting}
              onClick={() => void startCamera()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {cameraBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>Aktifkan Kamera Depan</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={cameraBusy}
              onClick={() => void stopCamera()}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-red-400/40 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CameraOff className="w-4 h-4" />
              <span>Hentikan Kamera</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-slate-300 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Keyboard className="w-4 h-4" />
            <span>Input Kode</span>
          </button>
        </div>

        {isSubmitting && (
          <div className="flex items-center gap-2 text-xs text-[#E7C675] font-medium">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Mencatat absensi makan...</span>
          </div>
        )}

        {cameraError && (
          <p className="text-xs text-amber-300 text-center max-w-md">{cameraError}</p>
        )}
      </div>

      {showManual && (
        <form
          onSubmit={(e) => void handleManualSubmit(e)}
          className="flex flex-col sm:flex-row gap-2 rounded-xl border border-[#1E3A63] bg-[#0B1B36] p-3"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Tempel kode QR kantin (contoh: ASTON-MEAL-...)"
            className="flex-1 min-h-[40px] px-3 py-2 rounded-lg border border-[#254578] bg-[#071122] text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
          />
          <button
            type="submit"
            disabled={!manualCode.trim() || disabled || isSubmitting}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Catat Absen</span>
          </button>
        </form>
      )}
    </div>
  );
};
