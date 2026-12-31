import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Lock,
  MessageCircle,
  Mic,
  Plus,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  authFetch,
  type AuthUserSession,
} from '../../services/authClient';
import {
  buildActorKeyFromSessionUser,
  compressWoPhotoToDataUrl,
  createWorkOrder,
  deleteWorkOrder,
  fetchWorkOrders,
  updateWorkOrderStatus,
  type FoOfferWaDispatch,
  type FoWorkOrder,
  type WorkOrderStatus,
} from '../../services/foClient';
import type { SupportedLocale } from '../../types/fleet';
import { FeatureManualButton } from '../FeatureManualButton';
import { OperationalReportPrintView } from '../reports/OperationalReportPrintView';

export type WorkOrderSubTab = 'orders' | 'reports';

interface WorkOrderWorkspaceProps {
  user: AuthUserSession | null;
  locale?: SupportedLocale;
  requestedSubTab?: { tab: WorkOrderSubTab; nonce: number } | null;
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

export const WorkOrderWorkspace: React.FC<WorkOrderWorkspaceProps> = ({
  user,
  locale = 'id',
  requestedSubTab = null,
}) => {
  const [subTab, setSubTab] = useState<WorkOrderSubTab>('orders');
  useEffect(() => {
    if (requestedSubTab?.tab) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);
  const [workOrders, setWorkOrders] = useState<FoWorkOrder[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [priorities, setPriorities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Create form state
  const [roomNumber, setRoomNumber] = useState('');
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState('');
  const [detail, setDetail] = useState('');
  const [createPhoto, setCreatePhoto] = useState<string>('');
  const [compressingCreatePhoto, setCompressingCreatePhoto] = useState(false);
  const createPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastWaNotice, setLastWaNotice] = useState<FoOfferWaDispatch | null>(null);

  // List & Status Update state
  const [deptFilter, setDeptFilter] = useState<'all' | 'mine'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkOrderStatus>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusNotes, setStatusNotes] = useState<Record<string, string>>({});
  const [statusPhotos, setStatusPhotos] = useState<Record<string, string>>({});
  const [compressingStatusId, setCompressingStatusId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    label: string;
  } | null>(null);

  // Voice-to-Text state
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isTranscribingVoice, setIsTranscribingVoice] = useState(false);
  const [voicePreview, setVoicePreview] = useState('');
  const speechRecRef = useRef<{
    stop: () => void;
    abort: () => void;
  } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const actorKey = useMemo(() => buildActorKeyFromSessionUser(user), [user]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await fetchWorkOrders();
      setWorkOrders(snap.workOrders);
      setDepartments(snap.departments);
      setCategories(snap.offerCategories);
      setPriorities(snap.priorities);
      setDepartment((prev) => prev || snap.departments[0] || '');
      setCategory((prev) => prev || snap.offerCategories[0] || '');
      setPriority((prev) => prev || snap.priorities[1] || snap.priorities[0] || '');
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat daftar Work Order.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    return () => {
      try {
        speechRecRef.current?.abort();
      } catch {
        // Ignore
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopVoiceStreams = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  const startFallbackMediaRecorder = async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(
        'Browser ini tidak mendukung perekaman suara. Silakan ketik detail secara manual.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        setIsRecordingVoice(false);
        stopVoiceStreams();
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 250) return;

        setIsTranscribingVoice(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await authFetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: recorder.mimeType || 'audio/webm',
              langCode: locale === 'en' ? 'en' : 'id',
            }),
          });
          const json = (await res.json()) as { text?: string; error?: string };
          if (!res.ok) {
            throw new Error(json.error || 'Gagal mengonversi suara ke teks.');
          }
          const spoken = (json.text || '').trim();
          if (spoken) {
            setDetail((prev) => (prev ? `${prev.trim()} ${spoken}` : spoken));
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Gagal mengonversi rekaman suara.'
          );
        } finally {
          setIsTranscribingVoice(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
    } catch {
      stopVoiceStreams();
      setError(
        'Izin mikrofon ditolak atau tidak tersedia. Pastikan izin mikrofon aktif.'
      );
    }
  };

  const handleToggleVoice = () => {
    setError(null);
    if (isRecordingVoice) {
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          setIsRecordingVoice(false);
        }
        speechRecRef.current = null;
        return;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
        mediaRecorderRef.current = null;
        return;
      }
      setIsRecordingVoice(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((ev: {
          resultIndex: number;
          results: ArrayLike<{
            isFinal: boolean;
            0: { transcript: string };
          }>;
        }) => void) | null;
        onerror: ((ev: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((ev: {
          resultIndex: number;
          results: ArrayLike<{
            isFinal: boolean;
            0: { transcript: string };
          }>;
        }) => void) | null;
        onerror: ((ev: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
    };

    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      void startFallbackMediaRecorder();
      return;
    }

    try {
      const rec = new SpeechCtor();
      rec.lang = locale === 'en' ? 'en-US' : 'id-ID';
      rec.interimResults = true;
      rec.continuous = true;

      let committed = '';
      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const piece = ev.results[i][0]?.transcript || '';
          if (ev.results[i].isFinal) {
            committed = `${committed} ${piece}`.trim();
          } else {
            interim = `${interim} ${piece}`.trim();
          }
        }
        setVoicePreview(`${committed} ${interim}`.trim());
      };

      rec.onerror = (ev) => {
        setIsRecordingVoice(false);
        setVoicePreview('');
        speechRecRef.current = null;
        if (ev.error !== 'aborted' && ev.error !== 'no-speech') {
          void startFallbackMediaRecorder();
        }
      };

      rec.onend = () => {
        setIsRecordingVoice(false);
        speechRecRef.current = null;
        const finalText = (committed || voicePreview).trim();
        setVoicePreview('');
        if (finalText) {
          setDetail((prev) => (prev ? `${prev.trim()} ${finalText}` : finalText));
        }
      };

      speechRecRef.current = rec;
      rec.start();
      setIsRecordingVoice(true);
    } catch {
      void startFallbackMediaRecorder();
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!department.trim()) {
      setError('Pilih Departemen tujuan Work Order terlebih dahulu.');
      return;
    }
    if (!detail.trim()) {
      setError('Isi detail pekerjaan Work Order terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setLastWaNotice(null);
    try {
      const snap = await createWorkOrder({
        roomNumber: roomNumber.trim(),
        title: title.trim(),
        detail: detail.trim(),
        category,
        department,
        priority,
        ...(createPhoto ? { photoDataUrl: createPhoto } : {}),
      });
      setWorkOrders(snap.workOrders);
      setRoomNumber('');
      setTitle('');
      setDetail('');
      setCreatePhoto('');
      if (createPhotoInputRef.current) createPhotoInputRef.current.value = '';
      setLastWaNotice(snap.waNotification ?? null);

      if (snap.waNotification?.status === 'sent') {
        setSuccessMsg(
          `Work Order berhasil dikirim & WhatsApp otomatis terkirim ke Admin Dept. ${department}.`
        );
      } else if (snap.waNotification?.status === 'manual_wa_link') {
        setSuccessMsg(
          `Work Order tersimpan. Klik tombol WhatsApp di bawah untuk mengirim pesan ke Admin Dept. ${department}.`
        );
      } else {
        setSuccessMsg(`Work Order berhasil dikirim ke Departemen ${department}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat Work Order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectCreatePhoto = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCompressingCreatePhoto(true);
    try {
      const compressed = await compressWoPhotoToDataUrl(file);
      setCreatePhoto(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses foto.');
      e.target.value = '';
    } finally {
      setCompressingCreatePhoto(false);
    }
  };

  const handleSelectStatusPhoto = async (
    woId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCompressingStatusId(woId);
    try {
      const compressed = await compressWoPhotoToDataUrl(file);
      setStatusPhotos((prev) => ({ ...prev, [woId]: compressed }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      e.target.value = '';
      setCompressingStatusId(null);
    }
  };

  const handleStatusChange = async (id: string, nextStatus: WorkOrderStatus) => {
    setBusyId(id);
    setError(null);
    try {
      const note = statusNotes[id];
      const stagedPhoto =
        nextStatus === 'in_progress' || nextStatus === 'done'
          ? statusPhotos[id]
          : undefined;
      const snap = await updateWorkOrderStatus(
        id,
        nextStatus,
        note,
        stagedPhoto
      );
      setWorkOrders(snap.workOrders);
      if (stagedPhoto) {
        setStatusPhotos((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memperbarui status Work Order.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOrder = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const snap = await deleteWorkOrder(id);
      setWorkOrders(snap.workOrders);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghapus Work Order.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const visibleOrders = useMemo(() => {
    const myDept = (user?.department || '').trim().toLowerCase();
    const filtered = workOrders.filter((item) => {
      if (deptFilter === 'mine' && myDept) {
        if (item.department.trim().toLowerCase() !== myDept) {
          return false;
        }
      }
      if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false;
      }
      return true;
    });
    if (deptFilter === 'all' && myDept) {
      return [...filtered].sort((a, b) => {
        const aMine = a.department.trim().toLowerCase() === myDept ? 0 : 1;
        const bMine = b.department.trim().toLowerCase() === myDept ? 0 : 1;
        return aMine - bMine;
      });
    }
    return filtered;
  }, [deptFilter, statusFilter, user?.department, workOrders]);

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                WO Antar Departemen
              </h1>
              <p className="text-xs text-slate-300 truncate">
                Pembuat Order: <strong className="text-white">{user?.name || 'Staf'}</strong>
                {user?.department ? ` · Dept. ${user.department}` : ''}
                {user?.whatsappNumber ? ` · WA +${user.whatsappNumber}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <FeatureManualButton feature="workorder" locale={locale} />
            <button
              type="button"
              onClick={() => void loadOrders()}
              disabled={loading}
              aria-label="Muat ulang WO"
              className="min-h-[40px] min-w-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768] inline-flex items-center justify-center"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div role="tablist" aria-label="Sub-menu WO" className="flex items-center gap-1.5">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'orders'}
            onClick={() => setSubTab('orders')}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap border ${
              subTab === 'orders'
                ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768] hover:text-white'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Buat &amp; Daftar WO</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'reports'}
            onClick={() => setSubTab('reports')}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap border ${
              subTab === 'reports'
                ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768] hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Cetak Laporan</span>
          </button>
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

      {subTab === 'orders' && (
        <div className="space-y-5">
          {/* Create Work Order Form */}
          <form
            onSubmit={handleSubmitOrder}
            className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4"
          >
            <div className="border-b border-[#1E3A63] pb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-white">
                  Buat Work Order Baru
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Pilih departemen tujuan untuk mengirim notifikasi WhatsApp ke Admin Dept. Status hanya bisa diperbarui oleh departemen tujuan.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs text-[#E7C675] font-medium">
                <Building2 className="w-3.5 h-3.5" />
                <span>Dari Dept: {user?.department || '-'}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="wo-dept"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Departemen Tujuan *
                </label>
                <select
                  id="wo-dept"
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                >
                  {departments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wo-category"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Kategori
                </label>
                <select
                  id="wo-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wo-priority"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Prioritas
                </label>
                <select
                  id="wo-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:border-[#D4A853]"
                >
                  {priorities.map((prio) => (
                    <option key={prio} value={prio}>
                      {prio}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wo-room"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Kamar / Area (Opsional)
                </label>
                <input
                  id="wo-room"
                  type="text"
                  value={roomNumber}
                  onChange={(e) => setRoomNumber(e.target.value)}
                  placeholder="Mis. Kamar 204 / Lobi"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="wo-title"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Judul Singkat (Opsional)
                </label>
                <input
                  id="wo-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Mis. AC Kurang Dingin"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="wo-detail"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Detail Work Order (Ketik Manual atau Rekam Suara ke Teks)
                </label>

                <button
                  type="button"
                  disabled={isTranscribingVoice}
                  onClick={handleToggleVoice}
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
                id="wo-detail"
                rows={3}
                required
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                placeholder="Jelaskan kendala, lokasi spesifik, atau permintaan pekerjaan ke departemen terkait..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
              />
            </div>

            {/* Optional photo upload on new WO */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={createPhotoInputRef}
                  type="file"
                  accept="image/*"
                  id="wo-create-photo"
                  onChange={(e) => void handleSelectCreatePhoto(e)}
                  className="hidden"
                />
                <label
                  htmlFor="wo-create-photo"
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-slate-200 inline-flex items-center gap-2 cursor-pointer"
                >
                  {compressingCreatePhoto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E7C675]" />
                  ) : (
                    <Camera className="w-3.5 h-3.5 text-[#E7C675]" />
                  )}
                  <span>
                    {compressingCreatePhoto
                      ? 'Memproses foto...'
                      : createPhoto
                        ? 'Ganti Foto (Opsional)'
                        : 'Upload Foto (Opsional)'}
                  </span>
                </label>

                {createPhoto && (
                  <div className="inline-flex items-center gap-2 bg-[#071122] border border-[#254578] rounded-xl p-1.5 pr-2.5">
                    <img
                      src={createPhoto}
                      alt="Pratinjau foto WO"
                      className="w-12 h-12 rounded-lg object-cover border border-[#254578]"
                    />
                    <span className="text-[11px] text-emerald-300 font-medium">
                      Foto siap dikirim
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatePhoto('');
                        if (createPhotoInputRef.current) {
                          createPhotoInputRef.current.value = '';
                        }
                      }}
                      aria-label="Hapus foto pratinjau"
                      className="p-1 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-500/15"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-[#1E3A63] flex justify-end">
              <button
                type="submit"
                disabled={submitting || compressingCreatePhoto}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>Kirim Work Order &amp; Siapkan WA</span>
              </button>
            </div>
          </form>

          {/* Creator -> Target Dept WhatsApp Dispatch Banner */}
          {lastWaNotice && (
            <section
              className={`rounded-2xl border p-4 space-y-2.5 ${
                lastWaNotice.status === 'sent'
                  ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-100'
                  : lastWaNotice.status === 'failed'
                    ? 'border-red-400/35 bg-red-500/15 text-red-100'
                    : 'border-amber-400/40 bg-amber-500/15 text-amber-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>
                    {lastWaNotice.status === 'sent'
                      ? `WhatsApp otomatis terkirim ke Admin Dept. ${lastWaNotice.department}`
                      : lastWaNotice.status === 'partial'
                        ? `Sebagian WhatsApp otomatis terkirim ke Admin Dept. ${lastWaNotice.department}`
                        : lastWaNotice.status === 'failed'
                          ? `Gagal kirim otomatis — klik link WA di bawah untuk Dept. ${lastWaNotice.department}`
                          : lastWaNotice.status === 'no_admin'
                            ? `Belum ada Admin Departemen ber-WhatsApp untuk ${lastWaNotice.department}`
                            : `Kirim WhatsApp ke Admin Dept. ${lastWaNotice.department}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setLastWaNotice(null)}
                  className="text-xs underline opacity-80 hover:opacity-100"
                >
                  Tutup
                </button>
              </div>

              {lastWaNotice.status === 'no_admin' ? (
                <p className="text-xs opacity-90">
                  Minta Admin menandai staf perwakilan departemen{' '}
                  <strong>{lastWaNotice.department}</strong> sebagai{' '}
                  <strong>Admin Departemen (WA)</strong> di menu Pengguna agar
                  tujuan WhatsApp muncul otomatis.
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {lastWaNotice.recipients.map((rec) => (
                    <a
                      key={`${rec.name}-${rec.whatsappNumber}`}
                      href={rec.waMeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#071122] border border-[#254578] text-xs font-semibold text-[#E7C675] hover:border-[#D4A853]"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {rec.sent ? 'Terkirim: ' : 'Kirim WA ke '}
                        {rec.name} (+{rec.whatsappNumber})
                      </span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Work Order List */}
          <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 border-b border-[#1E3A63] bg-[#071122] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-white">
                  Daftar Work Order ({visibleOrders.length})
                </h3>

                <div className="inline-flex p-0.5 rounded-lg bg-[#0E2242] border border-[#254578]">
                  <button
                    type="button"
                    onClick={() => setDeptFilter('all')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      deptFilter === 'all'
                        ? 'bg-[#D4A853] text-[#081428]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Semua Dept
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeptFilter('mine')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      deptFilter === 'mine'
                        ? 'bg-[#D4A853] text-[#081428]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Dept. Saya{user?.department ? ` (${user.department})` : ''}
                  </button>
                </div>

                <div className="inline-flex p-0.5 rounded-lg bg-[#0E2242] border border-[#254578]">
                  {(
                    [
                      { key: 'all', label: 'Semua' },
                      { key: 'pending', label: 'Pending' },
                      { key: 'in_progress', label: 'Proses' },
                      { key: 'done', label: 'Done' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setStatusFilter(st.key)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        statusFilter === st.key
                          ? 'bg-[#D4A853] text-[#081428]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <span className="text-xs text-slate-400">
                Status diperbarui khusus Dept. tujuan
              </span>
            </div>

            {visibleOrders.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Belum ada Work Order untuk filter ini.
              </div>
            ) : (
              <div className="divide-y divide-[#1E3A63]">
                {visibleOrders.map((wo) => {
                  const isBusy = busyId === wo.id;
                  const canUpdateStatus = Boolean(
                    user?.isOwner ||
                      (user?.department &&
                        user.department.trim().toLowerCase() ===
                          wo.department.trim().toLowerCase())
                  );
                  const canDelete = Boolean(
                    user?.isOwner ||
                      canUpdateStatus ||
                      (actorKey && actorKey === wo.createdByKey)
                  );

                  const isMyDept = Boolean(
                    user?.department &&
                      user.department.trim().toLowerCase() ===
                        wo.department.trim().toLowerCase()
                  );

                  return (
                    <div
                      key={wo.id}
                      className={`p-4 sm:px-6 flex flex-col lg:flex-row lg:items-start justify-between gap-4 ${
                        isMyDept ? 'bg-[#122A50]/65 border-l-2 border-l-[#D4A853]' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
                          <span className="font-bold text-white">
                            {wo.department}
                          </span>
                          {isMyDept && (
                            <span className="inline-flex items-center rounded-md border border-[#D4A853]/45 bg-[#D4A853]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#E7C675]">
                              Dept. Anda
                            </span>
                          )}
                          {wo.roomNumber && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-[#E7C675]">
                                {wo.roomNumber}
                              </span>
                            </>
                          )}
                          {wo.title && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-white">
                                {wo.title}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{wo.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>Prioritas {wo.priority}</span>
                        </div>

                        <p className="text-sm text-slate-100 break-words">
                          {wo.detail}
                        </p>

                        {wo.statusNote && (
                          <p className="text-xs text-emerald-200 bg-[#071122] border border-[#1E3A63] rounded-xl px-3 py-1.5">
                            Catatan Dept: {wo.statusNote}
                          </p>
                        )}

                        {(wo.photoDataUrl ||
                          wo.progressPhotoDataUrl ||
                          wo.donePhotoDataUrl) && (
                          <div className="flex flex-wrap items-start gap-2.5 pt-1">
                            {wo.photoDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxPhoto({
                                    url: wo.photoDataUrl!,
                                    label: `Foto Laporan · ${wo.department}${wo.roomNumber ? ` (${wo.roomNumber})` : ''}`,
                                  })
                                }
                                className="group flex flex-col items-start gap-1 text-left"
                              >
                                <img
                                  src={wo.photoDataUrl}
                                  alt="Foto laporan WO"
                                  className="w-20 h-20 rounded-xl object-cover border border-[#254578] group-hover:border-[#D4A853] transition-colors"
                                />
                                <span className="text-[10px] font-semibold text-slate-300">
                                  Foto Laporan
                                </span>
                              </button>
                            )}
                            {wo.progressPhotoDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxPhoto({
                                    url: wo.progressPhotoDataUrl!,
                                    label: `Foto Proses · ${wo.department}${wo.roomNumber ? ` (${wo.roomNumber})` : ''}`,
                                  })
                                }
                                className="group flex flex-col items-start gap-1 text-left"
                              >
                                <img
                                  src={wo.progressPhotoDataUrl}
                                  alt="Foto proses WO"
                                  className="w-20 h-20 rounded-xl object-cover border border-amber-400/40 group-hover:border-[#D4A853] transition-colors"
                                />
                                <span className="text-[10px] font-semibold text-amber-300">
                                  Foto Proses
                                </span>
                              </button>
                            )}
                            {wo.donePhotoDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxPhoto({
                                    url: wo.donePhotoDataUrl!,
                                    label: `Foto Selesai · ${wo.department}${wo.roomNumber ? ` (${wo.roomNumber})` : ''}`,
                                  })
                                }
                                className="group flex flex-col items-start gap-1 text-left"
                              >
                                <img
                                  src={wo.donePhotoDataUrl}
                                  alt="Foto selesai WO"
                                  className="w-20 h-20 rounded-xl object-cover border border-emerald-400/40 group-hover:border-emerald-300 transition-colors"
                                />
                                <span className="text-[10px] font-semibold text-emerald-300">
                                  Foto Selesai
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400 tabular-nums">
                          <span>
                            {formatDateTime(wo.createdAt)} · Oleh {wo.createdByName} (
                            {wo.createdByDepartment})
                          </span>
                          {wo.updatedByName && (
                            <span>
                              · Update oleh {wo.updatedByName} (
                              {formatDateTime(wo.updatedAt)})
                            </span>
                          )}
                          {wo.waDispatch &&
                            wo.waDispatch.recipients.length > 0 && (
                              <a
                                href={wo.waDispatch.recipients[0].waMeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#E7C675] hover:underline font-medium"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>
                                  {wo.waDispatch.status === 'sent'
                                    ? `WA terkirim ke ${wo.waDispatch.recipients[0].name}`
                                    : `Kirim WA ke ${wo.waDispatch.recipients[0].name}`}
                                </span>
                              </a>
                            )}
                        </div>
                      </div>

                      <div className="flex flex-col sm:items-end gap-2 shrink-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {canUpdateStatus ? (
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
                                    void handleStatusChange(wo.id, st.value)
                                  }
                                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap ${
                                    wo.status === st.value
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
                          ) : (
                            <span className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#071122] border border-[#254578] text-xs font-medium text-slate-300">
                              <Lock className="w-3.5 h-3.5 text-[#E7C675]" />
                              <span>
                                {wo.status === 'done'
                                  ? 'Done'
                                  : wo.status === 'in_progress'
                                    ? 'Proses'
                                    : 'Pending'}{' '}
                                · Khusus Dept. {wo.department}
                              </span>
                            </span>
                          )}

                          {canDelete &&
                            (confirmDeleteId === wo.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteOrder(wo.id)}
                                  className="min-h-[36px] px-3 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[36px] px-2.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-200"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(wo.id)}
                                aria-label="Hapus Work Order"
                                className="min-h-[36px] min-w-[36px] p-2 rounded-xl border border-[#254578] bg-[#132B52] text-slate-300 hover:text-red-300 hover:bg-red-500/20"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ))}
                        </div>

                        {canUpdateStatus && (
                          <div className="flex flex-col sm:items-end gap-1.5 w-full sm:w-64">
                            <input
                              type="text"
                              value={statusNotes[wo.id] ?? wo.statusNote ?? ''}
                              onChange={(e) =>
                                setStatusNotes((prev) => ({
                                  ...prev,
                                  [wo.id]: e.target.value,
                                }))
                              }
                              placeholder="Catatan pengerjaan dept (opsional)..."
                              className="w-full min-h-[34px] px-3 py-1 rounded-xl border border-[#254578] bg-[#071122] text-[11px] text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                            />
                            <div className="flex items-center justify-end gap-2 w-full">
                              <input
                                type="file"
                                accept="image/*"
                                id={`wo-status-photo-${wo.id}`}
                                onChange={(e) =>
                                  void handleSelectStatusPhoto(wo.id, e)
                                }
                                className="hidden"
                              />
                              <label
                                htmlFor={`wo-status-photo-${wo.id}`}
                                className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-[11px] font-semibold text-slate-200 cursor-pointer"
                              >
                                {compressingStatusId === wo.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin text-[#E7C675]" />
                                ) : (
                                  <Camera className="w-3 h-3 text-[#E7C675]" />
                                )}
                                <span>
                                  {statusPhotos[wo.id]
                                    ? 'Ganti Foto Proses/Done'
                                    : 'Foto Proses/Done (Opsional)'}
                                </span>
                              </label>
                            </div>
                            {statusPhotos[wo.id] && (
                              <div className="inline-flex items-center gap-2 bg-[#071122] border border-[#254578] rounded-xl p-1.5 pr-2">
                                <img
                                  src={statusPhotos[wo.id]}
                                  alt="Foto update status"
                                  className="w-10 h-10 rounded-lg object-cover border border-[#254578]"
                                />
                                <span className="text-[10px] text-amber-200 leading-tight">
                                  Siap dilampirkan saat klik Proses / Done
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setStatusPhotos((prev) => {
                                      const next = { ...prev };
                                      delete next[wo.id];
                                      return next;
                                    })
                                  }
                                  aria-label="Hapus foto update status"
                                  className="p-1 rounded-lg text-slate-400 hover:text-red-300"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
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

      {subTab === 'reports' && (
        <OperationalReportPrintView
          availableModules={[{ key: 'work_order', label: 'WO' }]}
          defaultModule="work_order"
          hideModuleSelector
          workOrders={workOrders}
          operatorName={user?.name || 'Staf'}
        />
      )}

      {lightboxPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-[#0E2242] border border-[#254578] rounded-2xl p-3 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-xs font-semibold text-white truncate">
                {lightboxPhoto.label}
              </span>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Tutup foto"
                className="p-1.5 rounded-xl bg-[#132B52] text-slate-200 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxPhoto.url}
              alt={lightboxPhoto.label}
              className="w-full max-h-[75vh] object-contain rounded-xl bg-[#071122]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
