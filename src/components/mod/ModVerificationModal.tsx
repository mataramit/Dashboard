import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Keyboard,
  Loader2,
  Play,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  SwitchCamera,
  X,
} from 'lucide-react';
import type { ModSubSectionTemplate } from '../../data/modTemplate';
import {
  verifyModCapture,
  verifyModQr,
  type ModTargetConfig,
} from '../../services/modClient';

interface ModVerificationModalProps {
  open: boolean;
  subSection: ModSubSectionTemplate | null;
  target: ModTargetConfig | null;
  skipFaceStage?: boolean;
  onSectionFaceVerified?: (sectionId: string) => void;
  onClose: () => void;
  onVerified: (result: {
    verificationToken: string;
    verifiedAt: string;
    detectedSummary: string;
    method: 'photo' | 'code' | 'qr';
  }) => void;
}

type ModalStage = 'preview' | 'face' | 'object' | 'done';

interface BrowserFaceDetector {
  detect: (
    source: CanvasImageSource
  ) => Promise<Array<{ boundingBox?: DOMRectReadOnly }>>;
}

declare global {
  interface Window {
    FaceDetector?: new (opts?: {
      fastMode?: boolean;
      maxDetectedFaces?: number;
    }) => BrowserFaceDetector;
  }
}

/**
 * Local human-face presence heuristic for browsers without native Shape Detection API.
 * Strictly local in memory; canvas buffer is wiped right after metric calculation.
 */
function analyzeCanvasForFacePresence(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): { detected: boolean; reason: string } {
  const boxW = Math.floor(width * 0.44);
  const boxH = Math.floor(height * 0.56);
  const startX = Math.floor((width - boxW) / 2);
  const startY = Math.floor((height - boxH) / 2);

  if (boxW <= 16 || boxH <= 16) {
    return { detected: false, reason: 'Resolusi kamera terlalu kecil.' };
  }

  const imageData = ctx.getImageData(startX, startY, boxW, boxH);
  const data = imageData.data;
  const totalPixels = boxW * boxH;

  let skinPixels = 0;
  let lumSum = 0;
  let lumSqSum = 0;
  let upperSkin = 0;
  let lowerSkin = 0;
  const midY = Math.floor(boxH / 2);

  let sampled = 0;
  for (let y = 0; y < boxH; y += 2) {
    for (let x = 0; x < boxW; x += 2) {
      const idx = (y * boxW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      sampled += 1;

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      lumSum += lum;
      lumSqSum += lum * lum;

      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      const isSkin =
        lum > 35 &&
        lum < 245 &&
        cb >= 77 &&
        cb <= 130 &&
        cr >= 132 &&
        cr <= 178 &&
        r > g * 0.95 &&
        r > b;

      if (isSkin) {
        skinPixels += 1;
        if (y < midY) upperSkin += 1;
        else lowerSkin += 1;
      }
    }
  }

  if (sampled === 0 || totalPixels === 0) {
    return { detected: false, reason: 'Menunggu frame kamera...' };
  }

  const meanLum = lumSum / sampled;
  const variance = Math.max(0, lumSqSum / sampled - meanLum * meanLum);
  const stdDev = Math.sqrt(variance);
  const skinRatio = skinPixels / sampled;

  if (meanLum < 28) {
    return {
      detected: false,
      reason: 'Pencahayaan terlalu gelap.',
    };
  }
  if (stdDev < 12) {
    return {
      detected: false,
      reason: 'Arahkan wajah ke bingkai.',
    };
  }
  if (skinRatio >= 0.16 && upperSkin > 8 && lowerSkin > 8) {
    return { detected: true, reason: 'Wajah terdeteksi.' };
  }
  return {
    detected: false,
    reason: 'Posisikan wajah di dalam bingkai.',
  };
}

export const ModVerificationModal: React.FC<ModVerificationModalProps> = ({
  open,
  subSection,
  target,
  skipFaceStage = false,
  onSectionFaceVerified,
  onClose,
  onVerified,
}) => {
  const reactId = useId().replace(/:/g, '');
  const qrRegionId = `mod-qr-verify-${reactId}`;

  const [stage, setStage] = useState<ModalStage>('preview');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [faceProgress, setFaceProgress] = useState(0);
  const [faceHint, setFaceHint] = useState('Posisikan wajah di bingkai.');
  const [verifyingCapture, setVerifyingCapture] = useState(false);
  const [objectStatus, setObjectStatus] = useState<{
    type: 'info' | 'error' | 'success';
    text: string;
  } | null>(null);
  const [showManualQr, setShowManualQr] = useState(false);
  const [manualQrInput, setManualQrInput] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const qrScannerRef = useRef<Html5Qrcode | null>(null);
  const faceIntervalRef = useRef<number | null>(null);
  const switchTimeoutRef = useRef<number | null>(null);
  const faceHitsRef = useRef(0);
  const qrLockRef = useRef(false);

  const stopAllCameras = useCallback(async () => {
    if (faceIntervalRef.current !== null) {
      window.clearInterval(faceIntervalRef.current);
      faceIntervalRef.current = null;
    }
    if (switchTimeoutRef.current !== null) {
      window.clearTimeout(switchTimeoutRef.current);
      switchTimeoutRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    const scanner = qrScannerRef.current;
    if (scanner) {
      qrScannerRef.current = null;
      try {
        if (scanner.isScanning) {
          await scanner.stop();
        }
        await scanner.clear();
      } catch {
        // Ignore cleanup failures
      }
    }
  }, []);

  useEffect(() => {
    if (!open) {
      void stopAllCameras();
      setStage('preview');
      setCameraError(null);
      setFaceProgress(0);
      faceHitsRef.current = 0;
      setObjectStatus(null);
      setShowManualQr(false);
      setManualQrInput('');
      qrLockRef.current = false;
    }
  }, [open, stopAllCameras]);

  useEffect(() => {
    return () => {
      void stopAllCameras();
    };
  }, [stopAllCameras]);

  const handleSuccessComplete = useCallback(
    async (payload: {
      verificationToken: string;
      verifiedAt: string;
      detectedSummary: string;
      method: 'photo' | 'code' | 'qr';
    }) => {
      await stopAllCameras();
      setStage('done');
      switchTimeoutRef.current = window.setTimeout(() => {
        onVerified(payload);
      }, 550);
    },
    [onVerified, stopAllCameras]
  );

  const startRearQrScanner = useCallback(async () => {
    if (!subSection) return;
    setCameraError(null);
    setObjectStatus({
      type: 'info',
      text: 'Pindai QR Code lokasi.',
    });
    qrLockRef.current = false;

    try {
      const scanner = new Html5Qrcode(qrRegionId, { verbose: false });
      qrScannerRef.current = scanner;

      const onScanSuccess = async (decodedText: string) => {
        const clean = decodedText.trim();
        if (!clean || qrLockRef.current) return;
        qrLockRef.current = true;
        setObjectStatus({
          type: 'info',
          text: 'Memvalidasi QR Code...',
        });
        try {
          const res = await verifyModQr(subSection.id, clean);
          setObjectStatus({
            type: 'success',
            text: res.reason || 'QR terverifikasi.',
          });
          await handleSuccessComplete({
            verificationToken: res.verificationToken!,
            verifiedAt: res.verifiedAt!,
            detectedSummary: res.detectedSummary,
            method: 'qr',
          });
        } catch (err) {
          setObjectStatus({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'QR Code tidak cocok.',
          });
          window.setTimeout(() => {
            qrLockRef.current = false;
          }, 1800);
        }
      };

      try {
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1.0 },
          (txt) => void onScanSuccess(txt),
          () => {}
        );
      } catch (rearErr) {
        const msg =
          rearErr instanceof Error ? rearErr.message.toLowerCase() : '';
        if (msg.includes('permission') || msg.includes('notallowed')) {
          throw rearErr;
        }
        await scanner.start(
          { facingMode: 'user' },
          { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1.0 },
          (txt) => void onScanSuccess(txt),
          () => {}
        );
      }
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Gagal membuka kamera belakang.'
      );
    }
  }, [handleSuccessComplete, qrRegionId, subSection]);

  const startRearPhotoCamera = useCallback(async () => {
    setCameraError(null);
    setObjectStatus(null);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { exact: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'environment',
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Gagal membuka kamera belakang.'
      );
    }
  }, []);

  const enterRearObjectStage = useCallback(async () => {
    await stopAllCameras();
    setStage('object');
    switchTimeoutRef.current = window.setTimeout(() => {
      if (target?.verificationType === 'qr') {
        void startRearQrScanner();
      } else {
        void startRearPhotoCamera();
      }
    }, 150);
  }, [
    startRearPhotoCamera,
    startRearQrScanner,
    stopAllCameras,
    target?.verificationType,
  ]);

  // Stage 1: Front Camera Local Face Detection (1x per Section)
  const startFrontFaceVerification = useCallback(async () => {
    if (!target || !subSection) return;
    await stopAllCameras();
    setStage('face');
    setCameraError(null);
    setFaceProgress(0);
    faceHitsRef.current = 0;
    setFaceHint('Arahkan wajah ke bingkai...');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      const detector =
        typeof window !== 'undefined' && typeof window.FaceDetector === 'function'
          ? new window.FaceDetector({ fastMode: true, maxDetectedFaces: 2 })
          : null;

      let running = false;
      faceIntervalRef.current = window.setInterval(async () => {
        if (running) return;
        const video = videoRef.current;
        if (!video || video.readyState < 2 || !video.videoWidth) return;

        running = true;
        try {
          let canvas = canvasRef.current;
          if (!canvas) {
            canvas = document.createElement('canvas');
            canvasRef.current = canvas;
          }
          const w = 320;
          const h = Math.max(
            200,
            Math.round((video.videoHeight / video.videoWidth) * w)
          );
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;

          ctx.drawImage(video, 0, 0, w, h);

          let faceFound = false;
          let hintText = 'Posisikan wajah di bingkai.';

          if (detector) {
            try {
              const faces = await detector.detect(canvas);
              if (faces.length > 0) {
                faceFound = true;
                hintText = 'Wajah terdeteksi...';
              }
            } catch {
              const fallback = analyzeCanvasForFacePresence(ctx, w, h);
              faceFound = fallback.detected;
              hintText = fallback.reason;
            }
          } else {
            const heuristic = analyzeCanvasForFacePresence(ctx, w, h);
            faceFound = heuristic.detected;
            hintText = heuristic.reason;
          }

          ctx.clearRect(0, 0, w, h);

          if (faceFound) {
            faceHitsRef.current = Math.min(3, faceHitsRef.current + 1);
            const pct = Math.round((faceHitsRef.current / 3) * 100);
            setFaceProgress(pct);
            setFaceHint(
              faceHitsRef.current >= 3
                ? 'Wajah terkonfirmasi. Membuka kamera belakang...'
                : `Wajah terdeteksi (${faceHitsRef.current}/3)...`
            );

            if (faceHitsRef.current >= 3) {
              if (faceIntervalRef.current !== null) {
                window.clearInterval(faceIntervalRef.current);
                faceIntervalRef.current = null;
              }
              onSectionFaceVerified?.(subSection.sectionId);
              switchTimeoutRef.current = window.setTimeout(() => {
                void enterRearObjectStage();
              }, 500);
            }
          } else {
            faceHitsRef.current = Math.max(0, faceHitsRef.current - 1);
            setFaceProgress(Math.round((faceHitsRef.current / 3) * 100));
            setFaceHint(hintText);
          }
        } finally {
          running = false;
        }
      }, 280);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Gagal membuka kamera depan.'
      );
    }
  }, [
    enterRearObjectStage,
    onSectionFaceVerified,
    stopAllCameras,
    subSection,
    target,
  ]);

  const handleStartVerificationClick = () => {
    if (skipFaceStage) {
      void enterRearObjectStage();
    } else {
      void startFrontFaceVerification();
    }
  };

  const handleCaptureAndVerifyObject = async () => {
    if (!subSection || !target || verifyingCapture) return;
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) {
      setObjectStatus({
        type: 'error',
        text: 'Kamera belakang belum siap.',
      });
      return;
    }

    setVerifyingCapture(true);
    setObjectStatus({
      type: 'info',
      text: 'Memverifikasi target...',
    });

    let canvas: HTMLCanvasElement | null = document.createElement('canvas');
    try {
      const maxW = 1024;
      const scale = Math.min(1, maxW / video.videoWidth);
      const w = Math.max(320, Math.round(video.videoWidth * scale));
      const h = Math.max(240, Math.round(video.videoHeight * scale));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Gagal membaca frame kamera.');
      }
      ctx.drawImage(video, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      ctx.clearRect(0, 0, w, h);
      canvas.width = 0;
      canvas.height = 0;
      canvas = null;

      const base64 = dataUrl.split(',')[1] || '';
      const result = await verifyModCapture(
        subSection.id,
        base64,
        'image/jpeg'
      );

      if (!result.verified || !result.verificationToken) {
        setObjectStatus({
          type: 'error',
          text: `${result.reason} (${result.detectedSummary})`,
        });
        return;
      }

      setObjectStatus({
        type: 'success',
        text: `${result.detectedSummary} (${result.confidence ?? 90}%)`,
      });
      await handleSuccessComplete({
        verificationToken: result.verificationToken,
        verifiedAt: result.verifiedAt || new Date().toISOString(),
        detectedSummary: result.detectedSummary,
        method: target.verificationType === 'code' ? 'code' : 'photo',
      });
    } catch (err) {
      setObjectStatus({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memverifikasi objek.',
      });
    } finally {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      setVerifyingCapture(false);
    }
  };

  const handleManualQrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subSection || !manualQrInput.trim() || verifyingCapture) return;
    setVerifyingCapture(true);
    try {
      const res = await verifyModQr(subSection.id, manualQrInput.trim());
      setObjectStatus({
        type: 'success',
        text: res.reason || 'QR valid.',
      });
      await handleSuccessComplete({
        verificationToken: res.verificationToken!,
        verifiedAt: res.verifiedAt!,
        detectedSummary: res.detectedSummary,
        method: 'qr',
      });
    } catch (err) {
      setObjectStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Kode QR tidak cocok.',
      });
    } finally {
      setVerifyingCapture(false);
    }
  };

  if (!open || !subSection || !target || target.verificationType === 'none') return null;

  const isQrMode = target.verificationType === 'qr';
  const modeLabel =
    target.verificationType === 'qr'
      ? 'QR Code Area'
      : target.verificationType === 'code'
        ? 'Kode Area'
        : 'Foto Objek Unik';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mod-verify-title"
    >
      <div className="w-full max-w-xl bg-[#0B1B36] border border-[#254578] rounded-2xl shadow-2xl overflow-hidden my-auto">
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-[#1E3A63] bg-[#081428]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[#E7C675] text-xs font-bold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                Verifikasi MOD
                {skipFaceStage ? ' · Selfie Section ✓' : ''}
              </span>
            </div>
            <h2
              id="mod-verify-title"
              className="font-display text-sm sm:text-base font-bold text-white mt-0.5 truncate"
            >
              No. {subSection.no} — {subSection.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void onClose()}
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg border border-[#254578] text-slate-300 hover:text-white hover:bg-[#132B52] cursor-pointer"
            aria-label="Tutup modal verifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {stage === 'preview' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#254578] bg-[#081428] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-slate-400">
                      {modeLabel}
                      {skipFaceStage ? ' · Langsung kamera belakang' : ''}
                    </p>
                    <p className="text-sm font-bold text-white mt-0.5">
                      {target.targetLabel}
                    </p>
                  </div>
                  {target.expectedCode && target.verificationType === 'code' && (
                    <span className="font-mono text-xs text-[#E7C675] font-bold">
                      {target.expectedCode}
                    </span>
                  )}
                </div>

                {!isQrMode && target.referenceImageUrl && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-[#E7C675]" />
                      <span>Contoh Foto Target</span>
                    </p>
                    <div className="rounded-xl overflow-hidden border border-[#254578] bg-black/40 max-h-56 flex items-center justify-center">
                      <img
                        src={target.referenceImageUrl}
                        alt={`Contoh target ${target.targetLabel}`}
                        className="max-h-56 w-auto object-contain"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#254578] text-slate-200 hover:bg-[#132B52] text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleStartVerificationClick}
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>Mulai Verifikasi</span>
                </button>
              </div>
            </div>
          )}

          {stage === 'face' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#E7C675]">
                  <ScanFace className="w-4 h-4" />
                  <span>Selfie Section (1x)</span>
                </span>
                <span className="text-xs font-mono font-bold text-emerald-300 tabular-nums">
                  {faceProgress}%
                </span>
              </div>

              <div className="relative rounded-2xl overflow-hidden border border-[#254578] bg-black aspect-[4/3] max-h-72 mx-auto flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className={`w-40 h-52 rounded-[999px] border-2 transition-colors ${
                      faceProgress >= 100
                        ? 'border-emerald-400 shadow-[0_0_25px_rgba(16,185,129,0.5)]'
                        : 'border-[#E7C675]/80 border-dashed'
                    }`}
                  />
                </div>
              </div>

              <div className="w-full h-2 rounded-full bg-[#081428] overflow-hidden border border-[#1E3A63]">
                <div
                  className="h-full bg-emerald-400 transition-all duration-200"
                  style={{ width: `${faceProgress}%` }}
                />
              </div>

              {cameraError ? (
                <div className="rounded-xl border border-red-400/40 bg-red-500/15 p-3 text-xs text-red-200 space-y-2">
                  <p className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
                    <span>{cameraError}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => void startFrontFaceVerification()}
                    className="px-3 py-1.5 rounded-lg bg-[#132B52] border border-[#254578] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Coba Lagi</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs text-center text-slate-200">{faceHint}</p>
              )}
            </div>
          )}

          {stage === 'object' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#E7C675]">
                  <SwitchCamera className="w-4 h-4" />
                  <span>
                    {isQrMode ? 'Scan QR Lokasi' : 'Foto Objek Unik Area'}
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-emerald-300">
                  Selfie ✓
                </span>
              </div>

              <div className="rounded-xl border border-[#254578] bg-[#081428] px-3 py-2 text-xs">
                <p className="font-bold text-white">{target.targetLabel}</p>
              </div>

              {isQrMode ? (
                <div className="space-y-3">
                  <div className="rounded-2xl overflow-hidden border border-[#254578] bg-black">
                    <div id={qrRegionId} className="w-full min-h-[250px]" />
                  </div>

                  {!showManualQr ? (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setShowManualQr(true)}
                        className="text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Keyboard className="w-3.5 h-3.5 text-[#E7C675]" />
                        <span>Input Kode QR</span>
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleManualQrSubmit} className="flex gap-2">
                      <input
                        type="text"
                        value={manualQrInput}
                        onChange={(e) => setManualQrInput(e.target.value)}
                        placeholder="ASTON-MOD-XX-..."
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#081428] text-xs font-mono text-white"
                      />
                      <button
                        type="submit"
                        disabled={verifyingCapture || !manualQrInput.trim()}
                        className="min-h-[40px] px-4 rounded-xl bg-[#D4A853] text-[#081428] text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Verifikasi
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="relative rounded-2xl overflow-hidden border border-[#254578] bg-black aspect-[4/3] max-h-72 mx-auto flex items-center justify-center">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-4 border border-dashed border-[#E7C675]/75 rounded-xl" />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void startRearPhotoCamera()}
                      disabled={verifyingCapture}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Muat Ulang</span>
                    </button>
                    <button
                      type="button"
                      disabled={verifyingCapture || Boolean(cameraError)}
                      onClick={() => void handleCaptureAndVerifyObject()}
                      className="min-h-[42px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      {verifyingCapture ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Camera className="w-4 h-4" />
                      )}
                      <span>
                        {verifyingCapture ? 'Memverifikasi...' : 'Verifikasi Foto'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {cameraError && (
                <div className="rounded-xl border border-red-400/40 bg-red-500/15 p-3 text-xs text-red-200">
                  {cameraError}
                </div>
              )}

              {objectStatus && (
                <div
                  className={`rounded-xl border p-3 text-xs flex items-start gap-2 ${
                    objectStatus.type === 'error'
                      ? 'border-red-400/40 bg-red-500/15 text-red-200'
                      : objectStatus.type === 'success'
                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-[#254578] bg-[#081428] text-slate-200'
                  }`}
                >
                  {objectStatus.type === 'error' ? (
                    <AlertTriangle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
                  ) : objectStatus.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                  ) : (
                    <Camera className="w-4 h-4 text-[#E7C675] shrink-0 mt-0.5" />
                  )}
                  <span>{objectStatus.text}</span>
                </div>
              )}
            </div>
          )}

          {stage === 'done' && (
            <div className="py-8 text-center space-y-2">
              <CheckCircle2 className="w-11 h-11 text-emerald-400 mx-auto" />
              <h3 className="font-display text-base font-bold text-white">
                Terverifikasi
              </h3>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
