import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Car,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  Fuel,
  History as HistoryIcon,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  Mic,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings as SettingsIcon,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  authFetch,
  connectGoogleDriveWithPopup,
  getInMemoryDriveAccessToken,
  type AuthUserSession,
} from '../../services/authClient';
import {
  acknowledgeOfferHandle,
  buildActorKeyFromSessionUser,
  createCarLog,
  createFuelLog,
  createOfferHandle,
  deleteOfferHandle,
  fetchFoState,
  getMataramCycleKey,
  hasUserAckedCycle,
  isOfferOverdueOrNewCycle,
  pullCardSheets,
  pullFoSheets,
  saveCardConfig,
  saveFoSettings,
  syncCardSheetsNow,
  syncFoSheetsNow,
  testCardSheetsConnection,
  testFoSheetsConnection,
  testFoWaGateway,
  updateOfferHandleStatus,
  type CarLogDirection,
  type FoFuelType,
  type FoHistoryCategory,
  type FoSettings,
  type FoStateResponse,
  type FoVehicle,
  type OfferHandleStatus,
  type WaGatewayProvider,
} from '../../services/foClient';
import { uploadFuelReceiptToGoogleDrive } from '../../services/googleDriveFoService';
import { GoogleDriveAuthExpiredError } from '../../services/googleDriveSignageService';
import type { SupportedLocale } from '../../types/fleet';
import { FeatureManualButton } from '../FeatureManualButton';
import {
  OperationalReportPrintView,
  type ReportModuleKey,
  type ReportModuleOption,
} from '../reports/OperationalReportPrintView';

import { FoCarChecklistPanel } from './FoCarChecklistPanel';
import { FoCardInventoryPanel } from './FoCardInventoryPanel';

export type FoSubTab =
  | 'fuel'
  | 'car-log'
  | 'car-checklist'
  | 'card'
  | 'offer-handle'
  | 'reports'
  | 'history'
  | 'settings'
  | 'manual';

interface FoWorkspaceProps {
  user: AuthUserSession | null;
  locale?: SupportedLocale;
  initialTab?: FoSubTab;
  requestedSubTab?: { tab: FoSubTab; nonce: number } | null;
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Math.round(value || 0));
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file rekaman suara.'));
    reader.readAsDataURL(blob);
  });
}

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

const HISTORY_FILTER_OPTIONS: Array<{
  key: 'all' | FoHistoryCategory;
  label: string;
}> = [
  { key: 'all', label: 'Semua' },
  { key: 'fuel', label: 'Isi BBM' },
  { key: 'car_log', label: 'Car Log' },
  { key: 'car_checklist', label: 'Car Checklist' },
  { key: 'card', label: 'Card' },
  { key: 'offer_handle', label: 'Offer Handle' },
  { key: 'settings', label: 'Pengaturan' },
];

export const FoWorkspace: React.FC<FoWorkspaceProps> = ({
  user,
  locale = 'id',
  initialTab = 'fuel',
  requestedSubTab = null,
}) => {
  const [subTab, setSubTab] = useState<FoSubTab>(initialTab);
  const [reportDefaultModule, setReportDefaultModule] = useState<
    ReportModuleKey | undefined
  >(undefined);
  const [state, setState] = useState<FoStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Fuel form state
  const [fuelVehicleId, setFuelVehicleId] = useState('');
  const [fuelCurrentKm, setFuelCurrentKm] = useState('');
  const [fuelAmountIdr, setFuelAmountIdr] = useState('');
  const [fuelLocationLabel, setFuelLocationLabel] = useState('');
  const [fuelLat, setFuelLat] = useState<number | null>(null);
  const [fuelLng, setFuelLng] = useState<number | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptLocalPreview, setReceiptLocalPreview] = useState<string | null>(
    null
  );
  const [receiptUploaded, setReceiptUploaded] = useState<{
    fileId: string;
    fileName: string;
    previewUrl: string;
  } | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [submittingFuel, setSubmittingFuel] = useState(false);

  // Car Log form state
  const [carVehicleId, setCarVehicleId] = useState('');
  const [carDept, setCarDept] = useState(user?.department || '');
  const [carCurrentKm, setCarCurrentKm] = useState('');
  const [carDirection, setCarDirection] = useState<CarLogDirection>('OUT');
  const [carNotes, setCarNotes] = useState('');
  const [submittingCarLog, setSubmittingCarLog] = useState(false);

  // Offer Handle form state
  const [offerRoom, setOfferRoom] = useState('');
  const [offerGuest, setOfferGuest] = useState('');
  const [offerDetail, setOfferDetail] = useState('');
  const [offerCategory, setOfferCategory] = useState('');
  const [offerDepartment, setOfferDepartment] = useState('');
  const [offerPriority, setOfferPriority] = useState('');
  const [submittingOffer, setSubmittingOffer] = useState(false);
  const [busyOfferId, setBusyOfferId] = useState<string | null>(null);
  const [confirmDeleteOfferId, setConfirmDeleteOfferId] = useState<
    string | null
  >(null);

  // Voice-to-Text state for Offer Handle
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isTranscribingVoice, setIsTranscribingVoice] = useState(false);
  const [voicePreview, setVoicePreview] = useState('');
  const speechRecRef = useRef<{
    stop: () => void;
    abort: () => void;
  } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // History state
  const [historyFilter, setHistoryFilter] = useState<
    'all' | FoHistoryCategory
  >('all');
  const [historyQuery, setHistoryQuery] = useState('');

  // Settings Draft state
  const [draftSettings, setDraftSettings] = useState<FoSettings | null>(null);
  const [newFuelName, setNewFuelName] = useState('');
  const [newFuelPrice, setNewFuelPrice] = useState('');
  const [newVehicleName, setNewVehicleName] = useState('');
  const [newVehiclePlate, setNewVehiclePlate] = useState('');
  const [newVehicleFuelId, setNewVehicleFuelId] = useState('');
  const [newVehicleKm, setNewVehicleKm] = useState('');
  const [newCategoryItem, setNewCategoryItem] = useState('');
  const [newDeptItem, setNewDeptItem] = useState('');
  const [newPriorityItem, setNewPriorityItem] = useState('');
  const [waProvider, setWaProvider] = useState<WaGatewayProvider>('none');
  const [waEnabled, setWaEnabled] = useState(false);
  const [waApiUrl, setWaApiUrl] = useState('');
  const [waPhoneNumberId, setWaPhoneNumberId] = useState('');
  const [waTokenInput, setWaTokenInput] = useState('');
  const [waClearToken, setWaClearToken] = useState(false);
  const [waTestPhone, setWaTestPhone] = useState('');
  const [waTesting, setWaTesting] = useState(false);
  const [waTestNotice, setWaTestNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [sheetsEnabled, setSheetsEnabled] = useState(false);
  const [sheetsWebAppUrl, setSheetsWebAppUrl] = useState('');
  const [sheetsSecretInput, setSheetsSecretInput] = useState('');
  const [sheetsClearSecret, setSheetsClearSecret] = useState(false);
  const [savingSheetsConfig, setSavingSheetsConfig] = useState(false);
  const [testingSheets, setTestingSheets] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [pullingSheets, setPullingSheets] = useState(false);
  const [cardBaselineInput, setCardBaselineInput] = useState('300');
  const [savingCardBaseline, setSavingCardBaseline] = useState(false);
  const [cardSheetsEnabled, setCardSheetsEnabled] = useState(false);
  const [cardSheetsWebAppUrl, setCardSheetsWebAppUrl] = useState('');
  const [cardSheetsSecretInput, setCardSheetsSecretInput] = useState('');
  const [cardSheetsClearSecret, setCardSheetsClearSecret] = useState(false);
  const [savingCardSheets, setSavingCardSheets] = useState(false);
  const [testingCardSheets, setTestingCardSheets] = useState(false);
  const [syncingCardSheets, setSyncingCardSheets] = useState(false);
  const [pullingCardSheets, setPullingCardSheets] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const actorKey = useMemo(() => buildActorKeyFromSessionUser(user), [user]);

  const userPerms = user?.permissions ?? [];
  const hasLegacyFo = userPerms.includes('fo');
  const canFuel = hasLegacyFo || userPerms.includes('fo-fuel');
  const canCarLog = hasLegacyFo || userPerms.includes('fo-car-log');
  const canCarChecklist =
    hasLegacyFo ||
    userPerms.includes('fo-car-log') ||
    userPerms.includes('fo-car-checklist');
  const canOfferHandle = hasLegacyFo || userPerms.includes('fo-offer-handle');
  const canFoSettings = hasLegacyFo || userPerms.includes('fo-settings');
  const canCard = hasLegacyFo || userPerms.includes('fo-card') || canFoSettings;
  const canWorkOrder = userPerms.includes('workorder');
  const canReports = canFuel || canCarLog || canCarChecklist || canOfferHandle;

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (requestedSubTab?.tab) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);

  useEffect(() => {
    if (user?.department) {
      setCarDept(user.department);
    }
  }, [user?.department]);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchFoState();
      setState(next);
      setDraftSettings(structuredClone(next.settings));
      const gw = next.settings.whatsappGateway;
      setWaProvider(gw?.provider ?? 'none');
      setWaEnabled(Boolean(gw?.enabled));
      setWaApiUrl(gw?.apiUrl ?? '');
      setWaPhoneNumberId(gw?.phoneNumberId ?? '');
      setWaTokenInput('');
      setWaClearToken(false);
      const sh = next.settings.sheetsSync;
      setSheetsEnabled(Boolean(sh?.enabled));
      setSheetsWebAppUrl(sh?.scriptUrl ?? '');
      setSheetsSecretInput('');
      setSheetsClearSecret(false);
      setCardBaselineInput(String(Math.max(0, Math.round(Number(next.cardConfig?.totalBaselineCards ?? 300)))));
      const cardSh = next.cardConfig?.sheetsSync;
      setCardSheetsEnabled(Boolean(cardSh?.enabled));
      setCardSheetsWebAppUrl(cardSh?.scriptUrl ?? '');
      setCardSheetsSecretInput('');
      setCardSheetsClearSecret(false);
      setError(null);

      // Initialize default selects if empty
      const vehicles = next.settings.vehicles;
      if (vehicles.length > 0) {
        setFuelVehicleId((prev) =>
          prev && vehicles.some((v) => v.id === prev) ? prev : vehicles[0].id
        );
        setCarVehicleId((prev) =>
          prev && vehicles.some((v) => v.id === prev) ? prev : vehicles[0].id
        );
      }
      if (next.settings.fuelTypes.length > 0) {
        setNewVehicleFuelId((prev) =>
          prev && next.settings.fuelTypes.some((f) => f.id === prev)
            ? prev
            : next.settings.fuelTypes[0].id
        );
      }
      if (next.settings.offerCategories.length > 0) {
        setOfferCategory((prev) => prev || next.settings.offerCategories[0]);
      }
      if (next.settings.departments.length > 0) {
        setOfferDepartment((prev) => prev || next.settings.departments[0]);
        setCarDept((prev) => prev || user?.department || next.settings.departments[0]);
      }
      if (next.settings.priorities.length > 0) {
        setOfferPriority((prev) => prev || next.settings.priorities[0]);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat data Menu FO.'
      );
    } finally {
      setLoading(false);
    }
  }, [user?.department]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  // Live clock for Car Log submit timestamp & 02:00 WITA check
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  // Cleanup local preview blob URL and active voice recording on unmount
  useEffect(() => {
    return () => {
      if (receiptLocalPreview) {
        URL.revokeObjectURL(receiptLocalPreview);
      }
      try {
        speechRecRef.current?.abort();
      } catch {
        // Ignore
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [receiptLocalPreview]);

  const settings = state?.settings;
  const currentCycleKey = getMataramCycleKey(nowMs);

  const selectedFuelVehicle = useMemo(
    () => settings?.vehicles.find((v) => v.id === fuelVehicleId) ?? null,
    [fuelVehicleId, settings?.vehicles]
  );

  const selectedFuelType = useMemo(() => {
    if (!selectedFuelVehicle || !settings) return null;
    return (
      settings.fuelTypes.find((f) => f.id === selectedFuelVehicle.fuelTypeId) ??
      null
    );
  }, [selectedFuelVehicle, settings]);

  const selectedCarVehicle = useMemo(
    () => settings?.vehicles.find((v) => v.id === carVehicleId) ?? null,
    [carVehicleId, settings?.vehicles]
  );

  const computedLiters = useMemo(() => {
    const amount = Number(fuelAmountIdr);
    const price = selectedFuelType?.pricePerLiter ?? 0;
    if (!Number.isFinite(amount) || amount <= 0 || price <= 0) return 0;
    return Number((amount / price).toFixed(2));
  }, [fuelAmountIdr, selectedFuelType?.pricePerLiter]);

  const fuelKmDelta = useMemo(() => {
    const cur = Number(fuelCurrentKm);
    const prev = selectedFuelVehicle?.lastKm ?? 0;
    if (!Number.isFinite(cur) || cur <= 0) return null;
    return cur - prev;
  }, [fuelCurrentKm, selectedFuelVehicle?.lastKm]);

  const fetchGeotagLocation = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Perangkat/browser ini tidak mendukung GPS geotagging.');
      return;
    }
    setGpsLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setFuelLat(lat);
        setFuelLng(lng);

        const coordFallback = `GPS ${lat}, ${lng}`;
        setFuelLocationLabel(coordFallback);
        try {
          const geoRes = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=id`
          );
          if (geoRes.ok) {
            const geo = (await geoRes.json()) as {
              display_name?: string;
              address?: {
                amenity?: string;
                road?: string;
                suburb?: string;
                city?: string;
              };
            };
            const parts = [
              geo.address?.amenity,
              geo.address?.road,
              geo.address?.suburb,
              geo.address?.city,
            ].filter(Boolean);
            const label =
              parts.length > 0
                ? parts.join(', ')
                : geo.display_name || coordFallback;
            setFuelLocationLabel(label.slice(0, 180));
          }
        } catch {
          // Keep coordinate label fallback
        } finally {
          setGpsLoading(false);
        }
      },
      (geoErr) => {
        setGpsLoading(false);
        setError(
          geoErr.code === 1
            ? 'Izin lokasi GPS ditolak. Izinkan lokasi di browser atau ketik lokasi SPBU secara manual.'
            : 'Tidak dapat menarik titik GPS saat ini. Pastikan GPS aktif atau ketik manual.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, []);

  // Automatically attempt geotag once when entering Fuel tab if location is empty
  const autoTriedGpsRef = useRef(false);
  useEffect(() => {
    if (
      subTab === 'fuel' &&
      !autoTriedGpsRef.current &&
      !fuelLocationLabel &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      autoTriedGpsRef.current = true;
      void fetchGeotagLocation();
    }
  }, [fetchGeotagLocation, fuelLocationLabel, subTab]);

  const uploadReceiptNow = async (
    fileToUpload: File
  ): Promise<{ fileId: string; fileName: string; previewUrl: string }> => {
    setUploadingReceipt(true);
    try {
      let token = getInMemoryDriveAccessToken();
      if (!token) {
        token = await connectGoogleDriveWithPopup();
      }
      try {
        const result = await uploadFuelReceiptToGoogleDrive(
          fileToUpload,
          token,
          { vehicleName: selectedFuelVehicle?.name }
        );
        setReceiptUploaded(result);
        return result;
      } catch (err) {
        if (err instanceof GoogleDriveAuthExpiredError) {
          const freshToken = await connectGoogleDriveWithPopup();
          const retried = await uploadFuelReceiptToGoogleDrive(
            fileToUpload,
            freshToken,
            { vehicleName: selectedFuelVehicle?.name }
          );
          setReceiptUploaded(retried);
          return retried;
        }
        throw err;
      }
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSelectReceiptFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (receiptLocalPreview) {
      URL.revokeObjectURL(receiptLocalPreview);
    }
    setReceiptFile(file);
    setReceiptUploaded(null);
    setReceiptLocalPreview(URL.createObjectURL(file));
    setError(null);
  };

  const handleUploadReceiptButton = async () => {
    if (!receiptFile) return;
    setError(null);
    try {
      const uploaded = await uploadReceiptNow(receiptFile);
      setSuccessMsg(
        `Struk BBM "${uploaded.fileName}" berhasil diunggah ke Google Drive.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal mengunggah struk BBM ke Google Drive.'
      );
    }
  };

  const handleFuelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!selectedFuelVehicle) {
      setError('Tambahkan kendaraan terlebih dahulu di Pengaturan FO.');
      return;
    }
    const km = Number(fuelCurrentKm);
    const amount = Number(fuelAmountIdr);
    if (!Number.isFinite(km) || km < selectedFuelVehicle.lastKm) {
      setError(
        `ODO/KM saat ini (${fuelCurrentKm || 0}) tidak boleh lebih kecil dari KM terakhir (${selectedFuelVehicle.lastKm} km).`
      );
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Masukkan nominal pembelian BBM yang valid.');
      return;
    }

    setSubmittingFuel(true);
    try {
      let uploaded = receiptUploaded;
      if (receiptFile && !uploaded) {
        uploaded = await uploadReceiptNow(receiptFile);
      }

      const nextState = await createFuelLog({
        vehicleId: selectedFuelVehicle.id,
        currentKm: km,
        totalAmountIdr: amount,
        locationLabel:
          fuelLocationLabel.trim() ||
          (fuelLat !== null && fuelLng !== null
            ? `GPS ${fuelLat}, ${fuelLng}`
            : 'Lokasi tidak terdeteksi'),
        latitude: fuelLat,
        longitude: fuelLng,
        receiptDriveFileId: uploaded?.fileId,
        receiptDriveUrl: uploaded?.previewUrl,
        receiptFileName: uploaded?.fileName,
      });

      setState(nextState);
      setDraftSettings(structuredClone(nextState.settings));
      setFuelCurrentKm('');
      setFuelAmountIdr('');
      setReceiptFile(null);
      if (receiptLocalPreview) {
        URL.revokeObjectURL(receiptLocalPreview);
        setReceiptLocalPreview(null);
      }
      setReceiptUploaded(null);
      setSuccessMsg('Data pengisian bahan bakar berhasil disimpan.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan pengisian bahan bakar.'
      );
    } finally {
      setSubmittingFuel(false);
    }
  };

  const handleCarLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!selectedCarVehicle) {
      setError('Tambahkan kendaraan terlebih dahulu di Pengaturan FO.');
      return;
    }
    const km = Number(carCurrentKm);
    if (!Number.isFinite(km) || km < selectedCarVehicle.lastKm) {
      setError(
        `KM saat ini tidak boleh kurang dari KM terakhir kendaraan (${selectedCarVehicle.lastKm} km).`
      );
      return;
    }

    setSubmittingCarLog(true);
    try {
      const nextState = await createCarLog({
        vehicleId: selectedCarVehicle.id,
        currentKm: km,
        direction: carDirection,
        department: (user?.department || carDept || 'Front Office').trim(),
        notes: carNotes.trim(),
      });
      setState(nextState);
      setDraftSettings(structuredClone(nextState.settings));
      setCarCurrentKm('');
      setCarNotes('');
      setSuccessMsg(
        `Car Log (${carDirection}) berhasil dicatat untuk ${user?.name || 'Staf'}.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan Car Log.'
      );
    } finally {
      setSubmittingCarLog(false);
    }
  };

  // Voice-to-Text for Offer Handle (Web Speech API -> fallback MediaRecorder + /api/transcribe)
  const stopVoiceDictation = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // Ignore
      }
      speechRecRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    setIsRecordingVoice(false);
    setVoicePreview('');
  }, []);

  const startFallbackMediaRecorder = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        setIsRecordingVoice(false);

        const blob = new Blob(chunks, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        if (blob.size < 800) return;

        setIsTranscribingVoice(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await authFetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || 'audio/webm',
              sourceLang: 'id',
            }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok) {
            throw new Error(data.error || 'Gagal mengonversi suara ke teks.');
          }
          const clean = (data.text || '').trim();
          if (clean) {
            setOfferDetail((prev) => (prev ? `${prev.trim()} ${clean}` : clean));
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Gagal mengonversi pesan suara menjadi teks.'
          );
        } finally {
          setIsTranscribingVoice(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
      setError(null);
    } catch {
      setIsRecordingVoice(false);
      setError('Izin mikrofon ditolak atau tidak tersedia pada perangkat ini.');
    }
  }, []);

  const handleToggleOfferVoice = () => {
    if (isRecordingVoice) {
      stopVoiceDictation();
      return;
    }

    setError(null);
    const SpeechRec =
      typeof window !== 'undefined'
        ? window.SpeechRecognition || window.webkitSpeechRecognition
        : undefined;

    if (!SpeechRec) {
      void startFallbackMediaRecorder();
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'id-ID';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let committed = '';
      rec.onresult = (event) => {
        let finals = '';
        let interim = '';
        for (let i = 0; i < event.results.length; i++) {
          const r = event.results[i];
          const text = r[0]?.transcript ?? '';
          if (r.isFinal) {
            finals += `${text} `;
          } else {
            interim += text;
          }
        }
        committed = finals.trim();
        setVoicePreview([committed, interim.trim()].filter(Boolean).join(' '));
      };

      rec.onerror = (ev) => {
        speechRecRef.current = null;
        setIsRecordingVoice(false);
        setVoicePreview('');
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setError('Izin mikrofon ditolak. Aktifkan izin mikrofon di browser.');
          return;
        }
        if (ev.error === 'network') {
          // Automatic fallback to MediaRecorder -> server Gemini transcription
          void startFallbackMediaRecorder();
        }
      };

      rec.onend = () => {
        speechRecRef.current = null;
        setIsRecordingVoice(false);
        const finalText = (committed || voicePreview).trim();
        setVoicePreview('');
        if (finalText) {
          setOfferDetail((prev) =>
            prev ? `${prev.trim()} ${finalText}` : finalText
          );
        }
      };

      speechRecRef.current = rec;
      rec.start();
      setIsRecordingVoice(true);
    } catch {
      void startFallbackMediaRecorder();
    }
  };

  const handleOfferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!offerRoom.trim() && !offerGuest.trim()) {
      setError('Isi minimal Nomor Kamar atau Nama Tamu.');
      return;
    }
    if (!offerDetail.trim()) {
      setError('Isi detail permintaan tamu terlebih dahulu.');
      return;
    }

    setSubmittingOffer(true);
    try {
      const { state: nextState } = await createOfferHandle({
        roomNumber: offerRoom.trim(),
        guestName: offerGuest.trim(),
        detail: offerDetail.trim(),
        category: offerCategory,
        department: offerDepartment,
        priority: offerPriority,
      });
      setState(nextState);
      setOfferRoom('');
      setOfferGuest('');
      setOfferDetail('');
      setSuccessMsg(
        'Offer Handle berhasil dicatat untuk ditindaklanjuti oleh tim FO.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal membuat Offer Handle.'
      );
    } finally {
      setSubmittingOffer(false);
    }
  };

  const handleOfferAck = async (offerId: string) => {
    setBusyOfferId(offerId);
    setError(null);
    try {
      await acknowledgeOfferHandle(offerId);
      await loadState();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal melakukan Acknowledge.'
      );
    } finally {
      setBusyOfferId(null);
    }
  };

  const handleOfferStatus = async (
    offerId: string,
    status: OfferHandleStatus
  ) => {
    setBusyOfferId(offerId);
    setError(null);
    try {
      await updateOfferHandleStatus(offerId, status);
      await loadState();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memperbarui status Offer.'
      );
    } finally {
      setBusyOfferId(null);
    }
  };

  const handleOfferDelete = async (offerId: string) => {
    setBusyOfferId(offerId);
    setError(null);
    try {
      const nextState = await deleteOfferHandle(offerId);
      setState(nextState);
      setConfirmDeleteOfferId(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghapus Offer Handle.'
      );
    } finally {
      setBusyOfferId(null);
    }
  };

  // Settings handlers
  const handleAddFuelType = () => {
    if (!draftSettings) return;
    const name = newFuelName.trim();
    const price = Number(newFuelPrice);
    if (!name || !Number.isFinite(price) || price <= 0) {
      setError('Masukkan nama BBM dan harga/liter yang valid.');
      return;
    }
    const id = `fuel_${Date.now().toString(36)}`;
    const nextItem: FoFuelType = {
      id,
      name,
      pricePerLiter: Math.round(price),
      updatedAt: new Date().toISOString(),
    };
    setDraftSettings({
      ...draftSettings,
      fuelTypes: [...draftSettings.fuelTypes, nextItem],
    });
    setNewFuelName('');
    setNewFuelPrice('');
    setError(null);
  };

  const handleAddVehicle = () => {
    if (!draftSettings) return;
    const name = newVehicleName.trim();
    const plateNumber = newVehiclePlate.trim().toUpperCase();
    const fuelTypeId =
      newVehicleFuelId || draftSettings.fuelTypes[0]?.id || 'fuel_pertalite';
    const km = Math.max(0, Math.round(Number(newVehicleKm) || 0));
    if (!name) {
      setError('Masukkan nama kendaraan / jenis mobil.');
      return;
    }
    const nextVehicle: FoVehicle = {
      id: `veh_${Date.now().toString(36)}`,
      name,
      plateNumber,
      fuelTypeId,
      initialKm: km,
      lastKm: km,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setDraftSettings({
      ...draftSettings,
      vehicles: [...draftSettings.vehicles, nextVehicle],
    });
    setNewVehicleName('');
    setNewVehiclePlate('');
    setNewVehicleKm('');
    setError(null);
  };

  const handleSaveSettings = async () => {
    if (!draftSettings) return;
    setSavingSettings(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const nextState = await saveFoSettings({
        fuelTypes: draftSettings.fuelTypes,
        vehicles: draftSettings.vehicles,
        offerCategories: draftSettings.offerCategories,
        departments: draftSettings.departments,
        priorities: draftSettings.priorities,
        whatsappGateway: {
          enabled: waEnabled && waProvider !== 'none',
          provider: waProvider,
          apiUrl: waApiUrl.trim(),
          phoneNumberId: waPhoneNumberId.trim(),
          ...(waTokenInput.trim() ? { apiToken: waTokenInput.trim() } : {}),
          ...(waClearToken ? { clearToken: true } : {}),
        },
        sheetsSync: {
          enabled: sheetsEnabled,
          scriptUrl: sheetsWebAppUrl.trim(),
          ...(sheetsSecretInput.trim()
            ? { scriptSecret: sheetsSecretInput.trim() }
            : {}),
          ...(sheetsClearSecret ? { clearSecret: true } : {}),
        },
      });
      setState(nextState);
      setDraftSettings(structuredClone(nextState.settings));
      const gw = nextState.settings.whatsappGateway;
      setWaProvider(gw?.provider ?? 'none');
      setWaEnabled(Boolean(gw?.enabled));
      setWaApiUrl(gw?.apiUrl ?? '');
      setWaPhoneNumberId(gw?.phoneNumberId ?? '');
      setWaTokenInput('');
      setWaClearToken(false);
      const sh = nextState.settings.sheetsSync;
      setSheetsEnabled(Boolean(sh?.enabled));
      setSheetsWebAppUrl(sh?.scriptUrl ?? '');
      setSheetsSecretInput('');
      setSheetsClearSecret(false);
      setSuccessMsg('Pengaturan FO berhasil disimpan.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan FO.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveSheetsOnly = async () => {
    setSavingSheetsConfig(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const nextState = await saveFoSettings({
        sheetsSync: {
          enabled: sheetsEnabled,
          scriptUrl: sheetsWebAppUrl.trim(),
          ...(sheetsSecretInput.trim()
            ? { scriptSecret: sheetsSecretInput.trim() }
            : {}),
          ...(sheetsClearSecret ? { clearSecret: true } : {}),
        },
      });
      setState(nextState);
      setDraftSettings(structuredClone(nextState.settings));
      const sh = nextState.settings.sheetsSync;
      setSheetsEnabled(Boolean(sh?.enabled));
      setSheetsWebAppUrl(sh?.scriptUrl ?? '');
      setSheetsSecretInput('');
      setSheetsClearSecret(false);
      setSuccessMsg('Konfigurasi Google Spreadsheet FO berhasil disimpan.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan konfigurasi Google Spreadsheet FO.'
      );
    } finally {
      setSavingSheetsConfig(false);
    }
  };

  const handleTestFoSheets = async () => {
    setTestingSheets(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await testFoSheetsConnection();
      if (res.state) {
        setState(res.state);
        setDraftSettings(structuredClone(res.state.settings));
      }
      setSuccessMsg(
        res.message ||
          `Terhubung ke Google Spreadsheet "${res.spreadsheetName || 'FO'}".`
      );
    } catch (err) {
      await loadState();
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menguji koneksi Spreadsheet FO.'
      );
    } finally {
      setTestingSheets(false);
    }
  };

  const handleSyncFoSheetsNow = async () => {
    setSyncingSheets(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await syncFoSheetsNow();
      if (res.state) {
        setState(res.state);
        setDraftSettings(structuredClone(res.state.settings));
      }
      setSuccessMsg(
        res.message ||
          `Data FO & Work Order berhasil disinkronkan ke "${res.spreadsheetName || 'Spreadsheet FO'}".`
      );
    } catch (err) {
      await loadState();
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyinkronkan data FO ke Spreadsheet.'
      );
    } finally {
      setSyncingSheets(false);
    }
  };

  const handlePullFoSheets = async () => {
    setPullingSheets(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await pullFoSheets();
      if (res.state) {
        setState(res.state);
        setDraftSettings(structuredClone(res.state.settings));
      }
      setSuccessMsg(
        res.message ||
          `Data FO berhasil dipulihkan dari "${res.spreadsheetName || 'Spreadsheet FO'}".`
      );
    } catch (err) {
      await loadState();
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memulihkan data FO dari Spreadsheet.'
      );
    } finally {
      setPullingSheets(false);
    }
  };

  const handleSaveCardBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(cardBaselineInput);
    if (!Number.isFinite(num) || num < 0) {
      setError('Total baseline kartu harus angka 0 atau lebih.');
      return;
    }
    setSavingCardBaseline(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const nextState = await saveCardConfig({
        totalBaselineCards: Math.round(num),
      });
      setState(nextState);
      setDraftSettings(structuredClone(nextState.settings));
      setCardBaselineInput(
        String(Math.max(0, Math.round(Number(nextState.cardConfig?.totalBaselineCards ?? 300))))
      );
      setSuccessMsg(`Total baseline kartu diperbarui menjadi ${Math.round(num)} kartu.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan baseline kartu.'
      );
    } finally {
      setSavingCardBaseline(false);
    }
  };

  const handleSaveCardSheetsOnly = async () => {
    setSavingCardSheets(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const nextState = await saveCardConfig({
        sheetsSync: {
          enabled: cardSheetsEnabled,
          scriptUrl: cardSheetsWebAppUrl.trim(),
          ...(cardSheetsSecretInput.trim()
            ? { scriptSecret: cardSheetsSecretInput.trim() }
            : {}),
          ...(cardSheetsClearSecret ? { clearSecret: true } : {}),
        },
      });
      setState(nextState);
      setDraftSettings(structuredClone(nextState.settings));
      const sh = nextState.cardConfig?.sheetsSync;
      setCardSheetsEnabled(Boolean(sh?.enabled));
      setCardSheetsWebAppUrl(sh?.scriptUrl ?? '');
      setCardSheetsSecretInput('');
      setCardSheetsClearSecret(false);
      setSuccessMsg('Konfigurasi Google Spreadsheet FO Card berhasil disimpan.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan konfigurasi Google Spreadsheet FO Card.'
      );
    } finally {
      setSavingCardSheets(false);
    }
  };

  const handleTestCardSheets = async () => {
    setTestingCardSheets(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await testCardSheetsConnection();
      if (res.state) {
        setState(res.state);
        setDraftSettings(structuredClone(res.state.settings));
      }
      setSuccessMsg(
        res.message ||
          `Terhubung ke Google Spreadsheet "${res.spreadsheetName || 'FO Card'}".`
      );
    } catch (err) {
      await loadState();
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menguji koneksi Spreadsheet FO Card.'
      );
    } finally {
      setTestingCardSheets(false);
    }
  };

  const handleSyncCardSheetsNow = async () => {
    setSyncingCardSheets(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await syncCardSheetsNow();
      if (res.state) {
        setState(res.state);
        setDraftSettings(structuredClone(res.state.settings));
      }
      setSuccessMsg(
        res.message ||
          `Data FO Card berhasil disinkronkan ke "${res.spreadsheetName || 'Spreadsheet FO Card'}".`
      );
    } catch (err) {
      await loadState();
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyinkronkan data FO Card ke Spreadsheet.'
      );
    } finally {
      setSyncingCardSheets(false);
    }
  };

  const handlePullCardSheets = async () => {
    setPullingCardSheets(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await pullCardSheets();
      if (res.state) {
        setState(res.state);
        setDraftSettings(structuredClone(res.state.settings));
      }
      setSuccessMsg(
        res.message ||
          `Data FO Card berhasil dipulihkan dari "${res.spreadsheetName || 'Spreadsheet FO Card'}".`
      );
    } catch (err) {
      await loadState();
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memulihkan data FO Card dari Spreadsheet.'
      );
    } finally {
      setPullingCardSheets(false);
    }
  };

  const permittedHistoryCategories = useMemo(() => {
    const allowed = new Set<FoHistoryCategory>();
    if (canFuel) allowed.add('fuel');
    if (canCarLog) allowed.add('car_log');
    if (canCarChecklist) allowed.add('car_checklist');
    if (canCard) allowed.add('card');
    if (canOfferHandle) allowed.add('offer_handle');
    if (canWorkOrder) allowed.add('work_order');
    if (canFoSettings) allowed.add('settings');
    return allowed;
  }, [canCarChecklist, canCarLog, canCard, canFoSettings, canFuel, canOfferHandle, canWorkOrder]);

  const visibleHistoryFilterOptions = useMemo(
    () =>
      HISTORY_FILTER_OPTIONS.filter(
        (opt) =>
          opt.key === 'all' || permittedHistoryCategories.has(opt.key)
      ),
    [permittedHistoryCategories]
  );

  const filteredHistory = useMemo(() => {
    const list = state?.history ?? [];
    const q = historyQuery.trim().toLowerCase();
    return list.filter((entry) => {
      if (!permittedHistoryCategories.has(entry.category)) {
        return false;
      }
      if (historyFilter !== 'all' && entry.category !== historyFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.summary.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.actorName.toLowerCase().includes(q) ||
        entry.actorDepartment.toLowerCase().includes(q)
      );
    });
  }, [historyFilter, historyQuery, permittedHistoryCategories, state?.history]);

  const escalatedOffersCount = useMemo(
    () =>
      (state?.offerHandles ?? []).filter((o) =>
        isOfferOverdueOrNewCycle(o, nowMs)
      ).length,
    [nowMs, state?.offerHandles]
  );

  const visibleOffers = useMemo(() => state?.offerHandles ?? [], [state?.offerHandles]);

  const visibleSubTabs = useMemo(() => {
    const tabs: Array<{
      id: FoSubTab;
      label: string;
      icon: typeof Fuel;
    }> = [];
    if (canFuel) {
      tabs.push({ id: 'fuel', label: 'BBM / Petrol', icon: Fuel });
    }
    if (canCarLog) {
      tabs.push({ id: 'car-log', label: 'Car Log', icon: Car });
    }
    if (canCarChecklist) {
      tabs.push({
        id: 'car-checklist',
        label: 'Car Checklist',
        icon: ClipboardCheck,
      });
    }
    if (canCard) {
      tabs.push({
        id: 'card',
        label: 'Card',
        icon: KeyRound,
      });
    }
    if (canOfferHandle) {
      tabs.push({
        id: 'offer-handle',
        label:
          escalatedOffersCount > 0
            ? `Offer Handle (${escalatedOffersCount}!)`
            : 'Offer Handle',
        icon: ClipboardList,
      });
    }
    if (canReports) {
      tabs.push({ id: 'reports', label: 'Cetak Laporan', icon: FileSpreadsheet });
    }
    if (
      canFuel ||
      canCarLog ||
      canCarChecklist ||
      canCard ||
      canOfferHandle ||
      canFoSettings
    ) {
      tabs.push({ id: 'history', label: 'History', icon: HistoryIcon });
    }
    if (canFoSettings) {
      tabs.push({ id: 'settings', label: 'Pengaturan', icon: SettingsIcon });
    }
    tabs.push({ id: 'manual', label: 'Manual', icon: BookOpen });
    return tabs;
  }, [
    canCarChecklist,
    canCarLog,
    canCard,
    canFoSettings,
    canFuel,
    canOfferHandle,
    canReports,
    escalatedOffersCount,
  ]);

  useEffect(() => {
    if (visibleSubTabs.length > 0 && !visibleSubTabs.some((t) => t.id === subTab)) {
      setSubTab(visibleSubTabs[0].id);
    }
  }, [subTab, visibleSubTabs]);

  const availableReportModules = useMemo<ReportModuleOption[]>(() => {
    const mods: ReportModuleOption[] = [];
    if (canFuel) mods.push({ key: 'fuel', label: 'BBM / Petrol' });
    if (canCarLog) mods.push({ key: 'car_log', label: 'Car Log' });
    if (canCarChecklist)
      mods.push({ key: 'car_checklist', label: 'Car Checklist' });
    if (canOfferHandle) mods.push({ key: 'offer_handle', label: 'Offer Handle FO' });
    if (canWorkOrder) mods.push({ key: 'work_order', label: 'WO' });
    return mods;
  }, [canCarChecklist, canCarLog, canFuel, canOfferHandle, canWorkOrder]);

  return (
    <div className="space-y-5">
      {/* Header & Sub-Navigation */}
      <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                FO Operations &amp; Fleet
              </h1>
              <p className="text-xs text-slate-300 truncate">
                Operator: <strong className="text-white">{user?.name || 'Staf'}</strong>
                {user?.department ? ` · Dept. ${user.department}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <FeatureManualButton feature="fo" locale={locale} />
            <button
              type="button"
              onClick={() => void loadState()}
              disabled={loading}
              aria-label="Muat ulang data FO"
              className="min-h-[40px] min-w-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768] inline-flex items-center justify-center"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
              />
            </button>
          </div>
        </div>

        {/* Sub-Tabs (Filtered by granular FO sub-permissions) */}
        <div
          role="tablist"
          aria-label="Sub-menu FO"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {visibleSubTabs.map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSubTab(tab.id);
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border ${
                  active
                    ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                    : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="print:hidden rounded-2xl border border-red-400/35 bg-red-500/15 p-4 text-xs sm:text-sm text-red-200 flex items-center gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="print:hidden rounded-2xl border border-emerald-400/35 bg-emerald-500/15 p-4 text-xs sm:text-sm text-emerald-200 flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* TAB 1: ISI BAHAN BAKAR */}
      {subTab === 'fuel' && (
        <div className="space-y-5">
          <form
            onSubmit={handleFuelSubmit}
            className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A63] pb-3">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-white">
                  Form Pengisian Bahan Bakar (BBM)
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Nama penginput:{' '}
                  <strong className="text-[#E7C675]">
                    {user?.name || 'Staf'}
                  </strong>
                  {user?.department ? ` (${user.department})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void fetchGeotagLocation()}
                disabled={gpsLoading}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-[#E7C675] hover:bg-[#193768] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {gpsLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <MapPin className="w-3.5 h-3.5" />
                )}
                <span>
                  {gpsLoading ? 'Mencari GPS...' : 'Tarik Lokasi GPS'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Kendaraan */}
              <div className="space-y-1.5">
                <label
                  htmlFor="fuel-vehicle-select"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Pilih Kendaraan
                </label>
                <select
                  id="fuel-vehicle-select"
                  value={fuelVehicleId}
                  onChange={(e) => setFuelVehicleId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                >
                  {(settings?.vehicles ?? []).map((veh) => (
                    <option key={veh.id} value={veh.id}>
                      {veh.name}
                      {veh.plateNumber ? ` (${veh.plateNumber})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Jenis BBM (Auto) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-300">
                  Jenis Bahan Bakar (Otomatis)
                </span>
                <div className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#1E3A63] bg-[#071122] text-sm font-semibold text-white flex items-center justify-between">
                  <span>{selectedFuelType?.name || 'Belum diatur'}</span>
                  <span className="text-xs text-[#E7C675] tabular-nums">
                    {selectedFuelType
                      ? `${formatRupiah(selectedFuelType.pricePerLiter)} / L`
                      : '-'}
                  </span>
                </div>
              </div>

              {/* KM Terakhir (Auto) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-300">
                  KM Pengisian Terakhir (Otomatis)
                </span>
                <div className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#1E3A63] bg-[#071122] text-sm font-bold text-[#E7C675] tabular-nums flex items-center">
                  {selectedFuelVehicle
                    ? `${selectedFuelVehicle.lastKm.toLocaleString('id-ID')} km`
                    : '-'}
                </div>
              </div>

              {/* ODO / KM Saat Ini */}
              <div className="space-y-1.5">
                <label
                  htmlFor="fuel-current-km"
                  className="block text-xs font-semibold text-slate-300"
                >
                  ODO / KM Saat Pengisian
                </label>
                <input
                  id="fuel-current-km"
                  type="number"
                  min={selectedFuelVehicle?.lastKm ?? 0}
                  required
                  value={fuelCurrentKm}
                  onChange={(e) => setFuelCurrentKm(e.target.value)}
                  placeholder={`Min. ${selectedFuelVehicle?.lastKm ?? 0}`}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
                {fuelKmDelta !== null && (
                  <p
                    className={`text-[11px] tabular-nums ${
                      fuelKmDelta >= 0 ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {fuelKmDelta >= 0
                      ? `Selisih jarak: +${fuelKmDelta.toLocaleString('id-ID')} km`
                      : 'ODO harus >= KM terakhir'}
                  </p>
                )}
              </div>

              {/* Harga Beli / Nominal Rp */}
              <div className="space-y-1.5">
                <label
                  htmlFor="fuel-amount-idr"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Total Harga Beli BBM (Rp)
                </label>
                <input
                  id="fuel-amount-idr"
                  type="number"
                  min={1000}
                  step={500}
                  required
                  value={fuelAmountIdr}
                  onChange={(e) => setFuelAmountIdr(e.target.value)}
                  placeholder="Contoh: 150000"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              {/* Jumlah Liter (Auto) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-300">
                  Jumlah Liter (Otomatis)
                </span>
                <div className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D4A853]/40 bg-[#071122] text-base font-bold text-[#E7C675] tabular-nums flex items-center justify-between">
                  <span>{computedLiters.toFixed(2)} Liter</span>
                  <span className="text-[11px] font-normal text-slate-400">
                    Otomatis sesuai harga/L
                  </span>
                </div>
              </div>
            </div>

            {/* Geotagging Location */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="fuel-location-input"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Lokasi Pengisian (Geotagging GPS)
                </label>
                <input
                  id="fuel-location-input"
                  type="text"
                  value={fuelLocationLabel}
                  onChange={(e) => setFuelLocationLabel(e.target.value)}
                  placeholder="Lokasi ditarik otomatis melalui GPS..."
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
                {fuelLat !== null && fuelLng !== null && (
                  <p className="text-[11px] text-emerald-300 tabular-nums">
                    Koordinat GPS terkunci: {fuelLat}, {fuelLng}
                  </p>
                )}
              </div>

              {/* Upload Struk BBM ke Google Drive */}
              <div className="space-y-1.5">
                <label
                  htmlFor="fuel-receipt-file"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Foto Struk BBM (Simpan ke Google Drive)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="fuel-receipt-file"
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4 text-[#E7C675]" />
                    <span>
                      {receiptFile ? 'Ganti Foto Struk' : 'Pilih / Foto Struk'}
                    </span>
                  </label>
                  <input
                    id="fuel-receipt-file"
                    type="file"
                    accept="image/*"
                    onChange={handleSelectReceiptFile}
                    className="sr-only"
                  />

                  {receiptFile && !receiptUploaded && (
                    <button
                      type="button"
                      disabled={uploadingReceipt}
                      onClick={() => void handleUploadReceiptButton()}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {uploadingReceipt ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>
                        {uploadingReceipt
                          ? 'Mengunggah ke Drive...'
                          : 'Upload ke Google Drive'}
                      </span>
                    </button>
                  )}

                  {receiptUploaded && (
                    <a
                      href={receiptUploaded.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-xs font-semibold text-emerald-200 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Tersimpan di Drive</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {(receiptLocalPreview || receiptFile) && (
                  <div className="flex items-center gap-3 pt-1">
                    {receiptLocalPreview && (
                      <img
                        src={receiptLocalPreview}
                        alt="Pratinjau struk BBM"
                        className="w-12 h-12 rounded-lg object-cover border border-[#254578] shrink-0"
                      />
                    )}
                    <p className="text-xs text-slate-300 truncate">
                      {receiptFile?.name}
                      {!receiptUploaded &&
                        ' · Akan otomatis diunggah ke Google Drive saat Simpan'}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-[#1E3A63] flex justify-end">
              <button
                type="submit"
                disabled={submittingFuel || uploadingReceipt}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap"
              >
                {submittingFuel || uploadingReceipt ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Simpan Pengisian BBM</span>
              </button>
            </div>
          </form>

          {/* Recent Fuel Logs */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 border-b border-[#1E3A63] bg-[#071122] flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Riwayat Pengisian BBM Terbaru
              </h3>
              <span className="text-xs text-slate-400 tabular-nums">
                {state?.fuelLogs.length ?? 0} catatan
              </span>
            </div>
            {(state?.fuelLogs.length ?? 0) === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Belum ada pengisian bahan bakar tercatat.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#1E3A63] text-slate-400">
                      <th className="py-3 px-4 font-semibold">Waktu</th>
                      <th className="py-3 px-4 font-semibold">Kendaraan &amp; BBM</th>
                      <th className="py-3 px-4 font-semibold text-right">KM</th>
                      <th className="py-3 px-4 font-semibold text-right">Total &amp; Liter</th>
                      <th className="py-3 px-4 font-semibold">Lokasi GPS</th>
                      <th className="py-3 px-4 font-semibold">Operator</th>
                      <th className="py-3 px-4 font-semibold text-right">Struk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E3A63]">
                    {state?.fuelLogs.slice(0, 20).map((log) => (
                      <tr key={log.id} className="hover:bg-[#132B52]/40">
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap tabular-nums">
                          {formatDateTime(log.submittedAt)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">
                            {log.vehicleName}
                            {log.plateNumber ? ` (${log.plateNumber})` : ''}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {log.fuelTypeName} · {formatRupiah(log.pricePerLiter)}/L
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-white whitespace-nowrap">
                          <div>{log.currentKm.toLocaleString('id-ID')} km</div>
                          <div className="text-[11px] text-slate-400">
                            sebelum: {log.previousKm.toLocaleString('id-ID')}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                          <div className="font-bold text-[#E7C675]">
                            {log.liters.toFixed(2)} L
                          </div>
                          <div className="text-[11px] text-slate-300">
                            {formatRupiah(log.totalAmountIdr)}
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-[200px]">
                          <p className="truncate text-slate-200" title={log.locationLabel}>
                            {log.locationLabel}
                          </p>
                          {log.latitude !== null && log.longitude !== null && (
                            <a
                              href={`https://maps.google.com/?q=${log.latitude},${log.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-[#E7C675] hover:underline tabular-nums"
                            >
                              {log.latitude}, {log.longitude}
                            </a>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-200 whitespace-nowrap">
                          <div>{log.operatorName}</div>
                          <div className="text-[11px] text-slate-400">
                            {log.operatorDepartment}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {log.receiptDriveUrl ? (
                            <a
                              href={log.receiptDriveUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#132B52] border border-[#254578] text-[#E7C675] hover:border-[#D4A853]"
                            >
                              <span>
                                {log.receiptDriveUrl.startsWith('/api/aston/photos/')
                                  ? 'Foto'
                                  : 'Drive'}
                              </span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-slate-500">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: CAR LOG */}
      {subTab === 'car-log' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCarLogSubmit}
            className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A63] pb-3">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-white">
                  Car Log Keluar / Masuk Hotel
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Nama &amp; departemen otomatis terisi dari akun login. Jam &amp;
                  tanggal mengikuti waktu submit.
                </p>
              </div>
              <div className="text-xs text-[#E7C675] font-semibold tabular-nums flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>{new Date(nowMs).toLocaleString('id-ID')}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Auto User */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-300">
                  Nama Pengguna Mobil (Otomatis)
                </span>
                <div className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#1E3A63] bg-[#071122] text-sm font-semibold text-white flex items-center">
                  {user?.name || 'Staf'}
                </div>
              </div>

              {/* Auto Department */}
              <div className="space-y-1.5">
                <label
                  htmlFor="carlog-dept-select"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Departemen {user?.department ? '(Otomatis)' : ''}
                </label>
                {user?.department ? (
                  <div className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#1E3A63] bg-[#071122] text-sm font-semibold text-[#E7C675] flex items-center">
                    {user.department}
                  </div>
                ) : (
                  <select
                    id="carlog-dept-select"
                    value={carDept}
                    onChange={(e) => setCarDept(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                  >
                    {(settings?.departments ?? []).map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Vehicle */}
              <div className="space-y-1.5">
                <label
                  htmlFor="carlog-vehicle"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Kendaraan
                </label>
                <select
                  id="carlog-vehicle"
                  value={carVehicleId}
                  onChange={(e) => setCarVehicleId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                >
                  {(settings?.vehicles ?? []).map((veh) => (
                    <option key={veh.id} value={veh.id}>
                      {veh.name} ({veh.lastKm.toLocaleString('id-ID')} km)
                    </option>
                  ))}
                </select>
              </div>

              {/* KM Saat Ini */}
              <div className="space-y-1.5">
                <label
                  htmlFor="carlog-km"
                  className="block text-xs font-semibold text-slate-300"
                >
                  KM Saat Ini (Terakhir:{' '}
                  {selectedCarVehicle
                    ? selectedCarVehicle.lastKm.toLocaleString('id-ID')
                    : 0}{' '}
                  km)
                </label>
                <input
                  id="carlog-km"
                  type="number"
                  min={selectedCarVehicle?.lastKm ?? 0}
                  required
                  value={carCurrentKm}
                  onChange={(e) => setCarCurrentKm(e.target.value)}
                  placeholder={`Min. ${selectedCarVehicle?.lastKm ?? 0}`}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-300">
                  Status Kendaraan (IN / OUT Hotel)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { key: 'OUT', label: 'OUT (Keluar Hotel)' },
                      { key: 'IN', label: 'IN (Masuk Hotel)' },
                    ] as const
                  ).map((dir) => (
                    <button
                      key={dir.key}
                      type="button"
                      onClick={() => setCarDirection(dir.key)}
                      className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${
                        carDirection === dir.key
                          ? dir.key === 'OUT'
                            ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                            : 'bg-emerald-500 border-emerald-500 text-[#04120B]'
                          : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                      }`}
                    >
                      {dir.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="carlog-notes"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Keperluan / Tujuan (Opsional)
                </label>
                <input
                  id="carlog-notes"
                  type="text"
                  value={carNotes}
                  onChange={(e) => setCarNotes(e.target.value)}
                  placeholder="Contoh: Setor Bank / Antar Tamu Bandara"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-[#1E3A63] flex justify-end">
              <button
                type="submit"
                disabled={submittingCarLog}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap"
              >
                {submittingCarLog ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>Submit Car Log</span>
              </button>
            </div>
          </form>

          {/* Car Log Table */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 border-b border-[#1E3A63] bg-[#071122] flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Daftar Car Log</h3>
              <span className="text-xs text-slate-400 tabular-nums">
                {state?.carLogs.length ?? 0} catatan
              </span>
            </div>
            {(state?.carLogs.length ?? 0) === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Belum ada catatan Car Log.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#1E3A63] text-slate-400">
                      <th className="py-3 px-4 font-semibold">Tanggal &amp; Jam</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold">Pengguna &amp; Dept</th>
                      <th className="py-3 px-4 font-semibold">Kendaraan</th>
                      <th className="py-3 px-4 font-semibold text-right">KM</th>
                      <th className="py-3 px-4 font-semibold">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E3A63]">
                    {state?.carLogs.slice(0, 30).map((log) => (
                      <tr key={log.id} className="hover:bg-[#132B52]/40">
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap tabular-nums">
                          {formatDateTime(log.submittedAt)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-bold ${
                              log.direction === 'IN'
                                ? 'text-emerald-300'
                                : 'text-[#E7C675]'
                            }`}
                          >
                            {log.direction}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-white">
                            {log.driverName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {log.department}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-200 whitespace-nowrap">
                          {log.vehicleName}
                          {log.plateNumber ? ` (${log.plateNumber})` : ''}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-white whitespace-nowrap">
                          {log.currentKm.toLocaleString('id-ID')} km
                        </td>
                        <td className="py-3 px-4 text-slate-300 max-w-[240px] truncate">
                          {log.notes || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2B: CAR CHECKLIST */}
      {subTab === 'car-checklist' && (
        <FoCarChecklistPanel
          vehicles={settings?.vehicles ?? []}
          checklists={state?.carChecklists ?? []}
          operatorName={user?.name || 'Staf'}
          onStateUpdated={(next) => {
            setState(next);
            setDraftSettings(structuredClone(next.settings));
          }}
          onOpenReportsTab={
            canReports
              ? () => {
                  setReportDefaultModule('car_checklist');
                  setSubTab('reports');
                }
              : undefined
          }
        />
      )}

      {/* TAB 2C: CARD (KEY CARD INVENTORY) */}
      {subTab === 'card' && (
        <FoCardInventoryPanel
          actorName={user?.name || user?.username || 'User Login'}
          cardConfig={state?.cardConfig}
          cardLogs={state?.cardLogs ?? []}
          cardDailyStats={state?.cardDailyStats}
          onStateUpdated={(next) => {
            setState(next);
            setDraftSettings(structuredClone(next.settings));
          }}
        />
      )}

      {/* TAB 3: OFFER HANDLE */}
      {subTab === 'offer-handle' && (
        <div className="space-y-5">
          <form
            onSubmit={handleOfferSubmit}
            className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4"
          >
            <div className="border-b border-[#1E3A63] pb-3">
              <h2 className="font-display text-base sm:text-lg font-bold text-white">
                Buat Offer Handle Baru
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Nomor kamar dan nama tamu bersifat opsional—isi minimal salah
                satu atau keduanya.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="offer-room"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Nomor Kamar (Opsional)
                </label>
                <input
                  id="offer-room"
                  type="text"
                  value={offerRoom}
                  onChange={(e) => setOfferRoom(e.target.value)}
                  placeholder="Contoh: 308"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="offer-guest"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Nama Tamu (Opsional)
                </label>
                <input
                  id="offer-guest"
                  type="text"
                  value={offerGuest}
                  onChange={(e) => setOfferGuest(e.target.value)}
                  placeholder="Contoh: Bpk. Ahmad"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="offer-category"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Kategori
                </label>
                <select
                  id="offer-category"
                  value={offerCategory}
                  onChange={(e) => setOfferCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                >
                  {(settings?.offerCategories ?? []).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="offer-dept"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Departemen Tujuan
                </label>
                <select
                  id="offer-dept"
                  value={offerDepartment}
                  onChange={(e) => setOfferDepartment(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                >
                  {(settings?.departments ?? []).map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="offer-priority"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Prioritas
                </label>
                <select
                  id="offer-priority"
                  value={offerPriority}
                  onChange={(e) => setOfferPriority(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                >
                  {(settings?.priorities ?? []).map((prio) => (
                    <option key={prio} value={prio}>
                      {prio}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Detail Permintaan + Voice to Text */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="offer-detail-text"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Detail Permintaan (Ketik Manual atau Pesan Suara ke Teks)
                </label>

                <button
                  type="button"
                  disabled={isTranscribingVoice}
                  onClick={handleToggleOfferVoice}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    isRecordingVoice
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'border border-[#D4A853]/50 bg-[#132B52] text-[#E7C675] hover:bg-[#193768]'
                  }`}
                >
                  {isTranscribingVoice ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isRecordingVoice ? (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Mic className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isTranscribingVoice
                      ? 'Mengonversi Suara...'
                      : isRecordingVoice
                        ? 'Stop & Masukkan Teks'
                        : 'Rekam Suara ke Teks'}
                  </span>
                </button>
              </div>

              {voicePreview && (
                <p className="text-xs text-[#E7C675] bg-[#071122] border border-[#254578] rounded-xl px-3 py-2">
                  Terdeteksi: {voicePreview}
                </p>
              )}

              <textarea
                id="offer-detail-text"
                rows={3}
                required
                value={offerDetail}
                onChange={(e) => setOfferDetail(e.target.value)}
                placeholder="Ketik permintaan tamu atau tekan tombol Rekam Suara ke Teks..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
              />
            </div>

            <div className="pt-2 border-t border-[#1E3A63] flex justify-end">
              <button
                type="submit"
                disabled={submittingOffer}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap"
              >
                {submittingOffer ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>Simpan Offer Handle</span>
              </button>
            </div>
          </form>

          {/* Offer List inside FO Menu (Handled by FO Team) */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 border-b border-[#1E3A63] bg-[#071122] flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">
                Daftar Offer Handle ({visibleOffers.length})
              </h3>
              <span className="text-xs text-slate-400">
                Dikelola oleh tim FO · Reset Acknowledge 02:00 WITA
              </span>
            </div>

            {escalatedOffersCount > 0 && (
              <div className="px-4 sm:px-6 py-3 bg-amber-500/15 border-b border-amber-400/35 flex items-center gap-2 text-xs text-amber-100">
                <Bell className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  {escalatedOffersCount} Offer Handle belum selesai melewati 1 hari
                  atau jam 02:00 WITA — wajib klik Acknowledge ulang.
                </span>
              </div>
            )}

            {visibleOffers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Belum ada data Offer Handle.
              </div>
            ) : (
              <div className="divide-y divide-[#1E3A63]">
                {visibleOffers.map((offer) => {
                  const overdue = isOfferOverdueOrNewCycle(offer, nowMs);
                  const userAcked = hasUserAckedCycle(
                    offer,
                    actorKey,
                    currentCycleKey
                  );
                  const isBusy = busyOfferId === offer.id;
                  const isDone = offer.status === 'done';

                  return (
                    <div
                      key={offer.id}
                      className={`p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                        overdue ? 'bg-amber-500/5' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-300">
                          <span className="font-bold text-white">
                            {offer.roomNumber
                              ? `Kamar ${offer.roomNumber}`
                              : 'Tanpa Kamar'}
                            {offer.guestName ? ` · ${offer.guestName}` : ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#E7C675]">{offer.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-white">
                            {offer.department}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{offer.priority}</span>
                        </div>
                        <p className="text-sm text-slate-100 break-words">
                          {offer.detail}
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {formatDateTime(offer.createdAt)} · Oleh{' '}
                          {offer.createdByName}
                          {overdue ? ' · Carryover >1 hari / lewat 02:00' : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isDone ? (
                          <span className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs font-semibold text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Done</span>
                          </span>
                        ) : !userAcked ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleOfferAck(offer.id)}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Acknowledge</span>
                            </button>
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                              <Lock className="w-3 h-3" />
                              <span>Terkunci</span>
                            </span>
                          </>
                        ) : (
                          <div className="inline-flex p-0.5 rounded-xl bg-[#071122] border border-[#254578]">
                            {(
                              [
                                { value: 'pending', label: 'Pending' },
                                { value: 'in_progress', label: 'Proses' },
                                { value: 'done', label: 'Done' },
                              ] as const
                            ).map((st) => (
                              <button
                                key={st.value}
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleOfferStatus(offer.id, st.value)
                                }
                                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap ${
                                  offer.status === st.value
                                    ? st.value === 'done'
                                      ? 'bg-emerald-500 text-[#04120B]'
                                      : 'bg-[#D4A853] text-[#081428]'
                                    : 'text-slate-300 hover:text-white'
                                }`}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {confirmDeleteOfferId === offer.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleOfferDelete(offer.id)}
                              className="min-h-[36px] px-3 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOfferId(null)}
                              className="min-h-[36px] px-2.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-200"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOfferId(offer.id)}
                            aria-label="Hapus Offer Handle"
                            className="min-h-[36px] min-w-[36px] p-2 rounded-xl border border-[#254578] bg-[#132B52] text-slate-300 hover:text-red-300 hover:bg-red-500/20"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3B: CETAK LAPORAN PER TANGGAL */}
      {subTab === 'reports' && (
        <OperationalReportPrintView
          key={reportDefaultModule || 'auto'}
          availableModules={availableReportModules}
          defaultModule={reportDefaultModule}
          fuelLogs={state?.fuelLogs ?? []}
          carLogs={state?.carLogs ?? []}
          carChecklists={state?.carChecklists ?? []}
          vehicles={settings?.vehicles ?? []}
          offerHandles={state?.offerHandles ?? []}
          workOrders={state?.workOrders ?? []}
          operatorName={user?.name || 'Staf'}
        />
      )}

      {/* TAB 4: HISTORY */}
      {subTab === 'history' && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-[#1E3A63] bg-[#071122] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleHistoryFilterOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setHistoryFilter(opt.key)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                    historyFilter === opt.key
                      ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                      : 'bg-[#132B52] border-[#254578] text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="Cari aktivitas, nama staf, dept..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
              />
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-8 text-center text-xs sm:text-sm text-slate-400">
              Belum ada catatan aktivitas yang sesuai filter.
            </div>
          ) : (
            <div className="divide-y divide-[#1E3A63]">
              {filteredHistory.map((item) => (
                <div
                  key={item.id}
                  className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#132B52]/40"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span className="font-bold text-[#E7C675]">
                        {item.action}
                      </span>
                      <span aria-hidden="true" className="text-slate-500">
                        ·
                      </span>
                      <span className="text-slate-200 font-medium">
                        {item.actorName}
                      </span>
                      <span aria-hidden="true" className="text-slate-500">
                        ·
                      </span>
                      <span className="text-slate-400">
                        {item.actorDepartment}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-100 break-words">
                      {item.summary}
                    </p>
                  </div>

                  <span className="text-[11px] text-slate-400 whitespace-nowrap tabular-nums shrink-0">
                    {formatDateTime(item.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: PENGATURAN FO */}
      {subTab === 'settings' && draftSettings && (
        <div className="space-y-5">
          {/* Fuel Types */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-white">
              1. Jenis &amp; Harga Bahan Bakar
            </h2>

            <div className="divide-y divide-[#1E3A63] border border-[#1E3A63] rounded-xl overflow-hidden bg-[#071122]">
              {draftSettings.fuelTypes.map((ft) => (
                <div
                  key={ft.id}
                  className="p-3 sm:px-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
                    <input
                      type="text"
                      value={ft.name}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          fuelTypes: draftSettings.fuelTypes.map((item) =>
                            item.id === ft.id
                              ? { ...item, name: e.target.value }
                              : item
                          ),
                        })
                      }
                      aria-label="Nama jenis BBM"
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#132B52] text-xs font-semibold text-white w-44"
                    />
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-400">Rp</span>
                      <input
                        type="number"
                        min={1}
                        value={ft.pricePerLiter}
                        onChange={(e) =>
                          setDraftSettings({
                            ...draftSettings,
                            fuelTypes: draftSettings.fuelTypes.map((item) =>
                              item.id === ft.id
                                ? {
                                    ...item,
                                    pricePerLiter: Math.max(
                                      1,
                                      Number(e.target.value) || 0
                                    ),
                                  }
                                : item
                            ),
                          })
                        }
                        aria-label="Harga per liter"
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#132B52] text-xs font-semibold text-[#E7C675] tabular-nums w-32"
                      />
                      <span className="text-xs text-slate-400">/ Liter</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={draftSettings.fuelTypes.length <= 1}
                    onClick={() =>
                      setDraftSettings({
                        ...draftSettings,
                        fuelTypes: draftSettings.fuelTypes.filter(
                          (item) => item.id !== ft.id
                        ),
                      })
                    }
                    className="min-h-[36px] min-w-[36px] p-2 rounded-lg border border-[#254578] bg-[#132B52] text-slate-300 hover:text-red-300 disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newFuelName}
                onChange={(e) => setNewFuelName(e.target.value)}
                placeholder="Nama BBM (mis. Pertamax Turbo)"
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400 w-56"
              />
              <input
                type="number"
                value={newFuelPrice}
                onChange={(e) => setNewFuelPrice(e.target.value)}
                placeholder="Harga / Liter (Rp)"
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white tabular-nums placeholder:text-slate-400 w-40"
              />
              <button
                type="button"
                onClick={handleAddFuelType}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4A853]/50 bg-[#132B52] text-[#E7C675] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#193768] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah BBM</span>
              </button>
            </div>
          </section>

          {/* Vehicles */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-white">
              2. Daftar Kendaraan Operasional
            </h2>

            <div className="divide-y divide-[#1E3A63] border border-[#1E3A63] rounded-xl overflow-hidden bg-[#071122]">
              {draftSettings.vehicles.map((veh) => (
                <div
                  key={veh.id}
                  className="p-3 sm:px-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex flex-wrap items-center gap-2.5 flex-1">
                    <input
                      type="text"
                      value={veh.name}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          vehicles: draftSettings.vehicles.map((v) =>
                            v.id === veh.id ? { ...v, name: e.target.value } : v
                          ),
                        })
                      }
                      aria-label="Nama kendaraan"
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#132B52] text-xs font-semibold text-white w-48"
                    />
                    <input
                      type="text"
                      value={veh.plateNumber}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          vehicles: draftSettings.vehicles.map((v) =>
                            v.id === veh.id
                              ? { ...v, plateNumber: e.target.value }
                              : v
                          ),
                        })
                      }
                      placeholder="Plat Nomor"
                      aria-label="Plat nomor"
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-slate-200 w-32"
                    />
                    <select
                      value={veh.fuelTypeId}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          vehicles: draftSettings.vehicles.map((v) =>
                            v.id === veh.id
                              ? { ...v, fuelTypeId: e.target.value }
                              : v
                          ),
                        })
                      }
                      aria-label="Jenis BBM kendaraan"
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white"
                    >
                      {draftSettings.fuelTypes.map((ft) => (
                        <option key={ft.id} value={ft.id}>
                          {ft.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-400">KM:</span>
                      <input
                        type="number"
                        min={0}
                        value={veh.lastKm}
                        onChange={(e) => {
                          const nextKm = Math.max(
                            0,
                            Math.round(Number(e.target.value) || 0)
                          );
                          setDraftSettings({
                            ...draftSettings,
                            vehicles: draftSettings.vehicles.map((v) =>
                              v.id === veh.id ? { ...v, lastKm: nextKm } : v
                            ),
                          });
                        }}
                        aria-label="KM terakhir kendaraan"
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-[#E7C675] tabular-nums w-28"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={draftSettings.vehicles.length <= 1}
                    onClick={() =>
                      setDraftSettings({
                        ...draftSettings,
                        vehicles: draftSettings.vehicles.filter(
                          (v) => v.id !== veh.id
                        ),
                      })
                    }
                    className="min-h-[36px] min-w-[36px] p-2 rounded-lg border border-[#254578] bg-[#132B52] text-slate-300 hover:text-red-300 disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newVehicleName}
                onChange={(e) => setNewVehicleName(e.target.value)}
                placeholder="Nama mobil (mis. Innova Zenix)"
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400 w-48"
              />
              <input
                type="text"
                value={newVehiclePlate}
                onChange={(e) => setNewVehiclePlate(e.target.value)}
                placeholder="Plat (DR xxxx)"
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400 w-32"
              />
              <select
                value={newVehicleFuelId}
                onChange={(e) => setNewVehicleFuelId(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
              >
                {draftSettings.fuelTypes.map((ft) => (
                  <option key={ft.id} value={ft.id}>
                    {ft.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={newVehicleKm}
                onChange={(e) => setNewVehicleKm(e.target.value)}
                placeholder="KM Awal"
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white tabular-nums placeholder:text-slate-400 w-28"
              />
              <button
                type="button"
                onClick={handleAddVehicle}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4A853]/50 bg-[#132B52] text-[#E7C675] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#193768] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Mobil</span>
              </button>
            </div>
          </section>

          {/* Offer Categories, Departments, Priorities */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-5">
            {(
              [
                {
                  title: '3. Kategori Offer Handle',
                  items: draftSettings.offerCategories,
                  input: newCategoryItem,
                  setInput: setNewCategoryItem,
                  placeholder: 'Tambah kategori...',
                  onAdd: (val: string) =>
                    setDraftSettings({
                      ...draftSettings,
                      offerCategories: Array.from(
                        new Set([...draftSettings.offerCategories, val])
                      ),
                    }),
                  onRemove: (val: string) =>
                    setDraftSettings({
                      ...draftSettings,
                      offerCategories: draftSettings.offerCategories.filter(
                        (x) => x !== val
                      ),
                    }),
                },
                {
                  title: '4. Daftar Departemen',
                  items: draftSettings.departments,
                  input: newDeptItem,
                  setInput: setNewDeptItem,
                  placeholder: 'Tambah departemen...',
                  onAdd: (val: string) =>
                    setDraftSettings({
                      ...draftSettings,
                      departments: Array.from(
                        new Set([...draftSettings.departments, val])
                      ),
                    }),
                  onRemove: (val: string) =>
                    setDraftSettings({
                      ...draftSettings,
                      departments: draftSettings.departments.filter(
                        (x) => x !== val
                      ),
                    }),
                },
                {
                  title: '5. Prioritas Offer Handle',
                  items: draftSettings.priorities,
                  input: newPriorityItem,
                  setInput: setNewPriorityItem,
                  placeholder: 'Tambah prioritas...',
                  onAdd: (val: string) =>
                    setDraftSettings({
                      ...draftSettings,
                      priorities: Array.from(
                        new Set([...draftSettings.priorities, val])
                      ),
                    }),
                  onRemove: (val: string) =>
                    setDraftSettings({
                      ...draftSettings,
                      priorities: draftSettings.priorities.filter(
                        (x) => x !== val
                      ),
                    }),
                },
              ] as const
            ).map((group) => (
              <div key={group.title} className="space-y-3">
                <h3 className="text-sm font-bold text-white">{group.title}</h3>
                <div className="space-y-1.5">
                  {group.items.map((item) => (
                    <div
                      key={item}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#071122] border border-[#1E3A63] text-xs text-slate-200"
                    >
                      <span className="truncate">{item}</span>
                      <button
                        type="button"
                        disabled={group.items.length <= 1}
                        onClick={() => group.onRemove(item)}
                        aria-label={`Hapus ${item}`}
                        className="text-slate-400 hover:text-red-300 disabled:opacity-30 p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={group.input}
                    onChange={(e) => group.setInput(e.target.value)}
                    placeholder={group.placeholder}
                    className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = group.input.trim();
                      if (!val) return;
                      group.onAdd(val);
                      group.setInput('');
                    }}
                    className="min-h-[38px] min-w-[38px] px-2.5 rounded-lg bg-[#132B52] border border-[#D4A853]/45 text-[#E7C675] hover:bg-[#193768] flex items-center justify-center"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </section>

          {/* 6. Gateway WhatsApp Otomatis */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  6. Gateway WhatsApp Otomatis (Notifikasi Work Order)
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Saat Work Order baru disubmit di menu Work Order, server otomatis mengirim WhatsApp ke Admin Departemen tujuan. Jika dinonaktifkan, pembuat order mendapat tautan <code className="text-[#E7C675]">wa.me</code> 1-klik.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={waEnabled && waProvider !== 'none'}
                  disabled={waProvider === 'none'}
                  onChange={(e) => setWaEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#D4A853] rounded"
                />
                <span>Aktifkan Kirim Otomatis</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="fo-wa-provider"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Provider WhatsApp Gateway
                </label>
                <select
                  id="fo-wa-provider"
                  value={waProvider}
                  onChange={(e) => {
                    const nextProv = e.target.value as WaGatewayProvider;
                    setWaProvider(nextProv);
                    setWaEnabled(nextProv !== 'none');
                    if (nextProv === 'fonnte' && !waApiUrl) {
                      setWaApiUrl('https://api.fonnte.com/send');
                    } else if (nextProv === 'webhook' && !waApiUrl) {
                      setWaApiUrl('http://127.0.0.1:3010/send');
                    }
                  }}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
                >
                  <option value="none">Nonaktif (Tautan wa.me Manual)</option>
                  <option value="webhook">Bot WA Lokal Gratis (wa-bot) / Webhook POST</option>
                  <option value="fonnte">Fonnte API (Otomatis)</option>
                  <option value="meta_cloud">Meta WhatsApp Cloud API</option>
                </select>
              </div>

              {waProvider !== 'none' && (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="fo-wa-url"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Endpoint URL Gateway
                    </label>
                    <input
                      id="fo-wa-url"
                      type="url"
                      value={waApiUrl}
                      onChange={(e) => setWaApiUrl(e.target.value)}
                      placeholder={
                        waProvider === 'fonnte'
                          ? 'https://api.fonnte.com/send'
                          : waProvider === 'meta_cloud'
                            ? 'Kosongkan untuk Graph API v20 default'
                            : 'http://127.0.0.1:3010/send'
                      }
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="fo-wa-token"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      API Token / Secret{' '}
                      {draftSettings.whatsappGateway?.tokenConfigured && !waClearToken
                        ? `(Tersimpan: ${draftSettings.whatsappGateway.maskedToken})`
                        : ''}
                    </label>
                    <input
                      id="fo-wa-token"
                      type="password"
                      value={waTokenInput}
                      onChange={(e) => {
                        setWaTokenInput(e.target.value);
                        if (e.target.value) setWaClearToken(false);
                      }}
                      placeholder={
                        draftSettings.whatsappGateway?.tokenConfigured
                          ? 'Biarkan kosong jika tidak mengubah token'
                          : waProvider === 'webhook'
                            ? 'Opsional (samakan dengan WA_BOT_SECRET)'
                            : 'Masukkan API Token Gateway'
                      }
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
                    />
                  </div>
                </>
              )}

              {waProvider === 'meta_cloud' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="fo-wa-phone-id"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Meta Phone Number ID
                  </label>
                  <input
                    id="fo-wa-phone-id"
                    type="text"
                    value={waPhoneNumberId}
                    onChange={(e) => setWaPhoneNumberId(e.target.value)}
                    placeholder="Contoh: 123456789012345"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
                  />
                </div>
              )}
            </div>

            {draftSettings.whatsappGateway?.tokenConfigured && (
              <label className="inline-flex items-center gap-2 text-xs text-red-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={waClearToken}
                  onChange={(e) => setWaClearToken(e.target.checked)}
                  className="w-4 h-4 accent-red-500 rounded"
                />
                <span>Hapus API Token tersimpan saat menekan Simpan</span>
              </label>
            )}

            {waProvider === 'webhook' && (
              <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-3.5 py-2.5 text-[11px] text-slate-300 leading-relaxed">
                Bot WA Lokal Gratis (<strong className="text-[#E7C675]">astonim-wa-bot</strong>) otomatis dijalankan di belakang layar oleh PM2 saat Anda klik{' '}
                <code className="text-[#E7C675]">update-server.bat</code> (tanpa perlu buka CMD). Cek status di{' '}
                <code className="text-[#E7C675]">http://127.0.0.1:3010/health</code> atau scan QR pertama kali di{' '}
                <code className="text-[#E7C675]">http://127.0.0.1:3010/qr</code>.
              </div>
            )}

            {waProvider !== 'none' && (
              <div className="pt-3 border-t border-[#1E3A63] space-y-2.5">
                {waTestNotice && (
                  <div
                    className={`rounded-xl border px-3.5 py-2 text-xs flex items-center gap-2 ${
                      waTestNotice.type === 'ok'
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                        : 'bg-red-500/15 border-red-400/35 text-red-200'
                    }`}
                  >
                    {waTestNotice.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{waTestNotice.text}</span>
                  </div>
                )}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <input
                    type="tel"
                    value={waTestPhone}
                    onChange={(e) => setWaTestPhone(e.target.value)}
                    placeholder="No. WA tujuan tes (contoh: 081234567890)"
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    disabled={waTesting}
                    onClick={async () => {
                      if (!waTestPhone.trim()) {
                        setWaTestNotice({
                          type: 'err',
                          text: 'Masukkan nomor WhatsApp tujuan tes terlebih dahulu.',
                        });
                        return;
                      }
                      setWaTesting(true);
                      setWaTestNotice(null);
                      try {
                        const res = await testFoWaGateway({
                          phone: waTestPhone.trim(),
                          provider: waProvider,
                          apiUrl: waApiUrl.trim() || undefined,
                          apiToken: waTokenInput.trim() || undefined,
                          phoneNumberId: waPhoneNumberId.trim() || undefined,
                        });
                        setWaTestNotice({ type: 'ok', text: res.message });
                      } catch (err) {
                        setWaTestNotice({
                          type: 'err',
                          text:
                            err instanceof Error
                              ? err.message
                              : 'Gagal mengirim pesan WhatsApp tes.',
                        });
                      } finally {
                        setWaTesting(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-60 text-[#E7C675] text-xs font-semibold whitespace-nowrap"
                  >
                    {waTesting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Kirim WA Tes</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 7. Google Spreadsheet Sync dipusatkan di IT -> Database */}
          <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-4 py-3 text-xs text-slate-300 flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-[#E7C675] shrink-0" />
            <span>
              Pengaturan koneksi Google Spreadsheet untuk Front Office (FO) &amp; Work Order (WO) kini dipusatkan di menu{' '}
              <strong className="text-[#E7C675]">IT → Database</strong>.
            </span>
          </div>

          {/* 8. Baseline & Google Spreadsheet FO Card Inventory (Khusus Pengaturan FO) */}
          <section className="space-y-4 rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-6">
            <form
              onSubmit={handleSaveCardBaseline}
              className="flex flex-col gap-3 border-b border-[#1E3A63] pb-4 sm:flex-row sm:items-end"
            >
              <div className="flex-1">
                <h3 className="font-display text-sm sm:text-base font-bold text-[#E7C675] flex items-center gap-2">
                  <KeyRound className="w-4 h-4" />
                  <span>8. Pengaturan Baseline FO Card &amp; Google Sheet</span>
                </h3>
                <p className="mt-1 text-xs text-slate-300">
                  Khusus admin Pengaturan FO. Baseline digunakan untuk menghitung selisih kartu hilang: Baseline − (Tamu + FO Desk + Spare FOM).
                </p>
                <div className="mt-3">
                  <label className="block text-xs font-medium text-slate-300">
                    Total Baseline Kartu Kamar (Standar Inventaris Hotel)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={cardBaselineInput}
                    onChange={(e) => setCardBaselineInput(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#254578] bg-[#081428] px-3.5 py-2.5 font-mono text-sm tabular-nums text-white outline-none focus:border-[#D4A853] sm:max-w-xs"
                    placeholder="300"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingCardBaseline}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4A853] px-4 py-2 text-xs font-bold text-[#081428] transition hover:bg-[#E2BA6A] disabled:opacity-50"
              >
                {savingCardBaseline ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Simpan Baseline Card</span>
              </button>
            </form>

            <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-4 py-3 text-xs text-slate-300 flex items-center gap-2.5">
              <FileSpreadsheet className="w-4 h-4 text-[#E7C675] shrink-0" />
              <span>
                Pengaturan koneksi Google Spreadsheet untuk FO Card Inventory kini dipusatkan di menu{' '}
                <strong className="text-[#E7C675]">IT → Database</strong>.
              </span>
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => void handleSaveSettings()}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap"
            >
              {savingSettings ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>Simpan Semua Pengaturan FO</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 6: MANUAL PENGGUNAAN FO */}
      {subTab === 'manual' && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-5">
          <div className="border-b border-[#1E3A63] pb-3">
            <h2 className="font-display text-lg font-bold text-white">
              Panduan Penggunaan Aplikasi Menu FO
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Alur kerja lengkap Pengaturan, BBM / Petrol, Car Log, Offer
              Handle, dan History di Aston Inn Mataram.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                title: '1. Pengaturan (Setup Awal)',
                body: 'Daftarkan jenis bahan bakar beserta harga/liter terbaru, daftar kendaraan operasional berikut plat nomor & KM awal, kategori, departemen, prioritas Offer Handle, serta konfigurasi Gateway WhatsApp otomatis.',
              },
              {
                title: '2. BBM / Petrol + GPS + Google Drive',
                body: 'Pilih kendaraan maka KM terakhir, jenis BBM, dan harga/liter terisi otomatis. Masukkan ODO KM saat ini dan total rupiah agar jumlah liter otomatis dihitung. Tarik koordinat GPS dan unggah foto struk BBM langsung ke folder Google Drive.',
              },
              {
                title: '3. Car Log & Car Checklist',
                body: 'Car Log mencatat keluar/masuk hotel per KM secara otomatis. Pada tab Car Checklist, pilih Plat Number dari setup IT, isi Actual KM & Fuel Meter, lalu tekan tombol cepat Set Semua Good dan ubah hanya bagian Poor/Add sebelum ekspor CSV/Excel/PDF.',
              },
              {
                title: '4. Offer Handle Internal FO + Pesan Suara',
                body: 'Isi Nomor Kamar atau Nama Tamu (opsional salah satu/keduanya), lalu ketik atau tekan Rekam Suara ke Teks. Permintaan tamu dikelola internal oleh tim FO.',
              },
              {
                title: '5. Acknowledge & Update Status (Reset 02:00 WITA)',
                body: 'Sesama tim FO menekan Acknowledge terlebih dahulu sebelum mengubah status (Pending -> Proses -> Done). Jika belum Done melewati 1 hari atau jam 02:00 WITA, wajib Acknowledge ulang.',
              },
              {
                title: '6. History & Cetak Laporan per Tanggal',
                body: 'Seluruh aktivitas BBM, Car Log, Car Checklist, Offer Handle, hingga pengaturan terekam di History, dan laporan dapat dicetak berdasarkan rentang tanggal melalui tab Cetak Laporan.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-[#254578] bg-[#132B52] p-4 space-y-1.5"
              >
                <h3 className="text-sm font-bold text-[#E7C675]">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-200 leading-relaxed">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
