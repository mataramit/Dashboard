import { authFetch } from './authClient';

export type AstonNavTargetTab =
  | 'dashboard'
  | 'fo'
  | 'workorder'
  | 'meal'
  | 'mod'
  | 'hk'
  | 'sales'
  | 'it';

export interface AstonNavTarget {
  tab: AstonNavTargetTab;
  subTab?: string;
  date?: string;
  label: string;
}

export interface AstonReportKpi {
  label: string;
  value: string;
  tone?: 'default' | 'emerald' | 'amber' | 'rose' | 'sky';
}

export interface AstonReportRow {
  primary: string;
  secondary?: string;
  badge?: string;
  badgeTone?: 'default' | 'emerald' | 'amber' | 'rose' | 'sky';
  meta?: string;
  linkUrl?: string;
  linkLabel?: string;
}

export interface AstonReportCard {
  id: string;
  kind:
    | 'mod_report'
    | 'hk_report'
    | 'fo_fuel'
    | 'fo_car_log'
    | 'fo_car_checklist'
    | 'fo_offers'
    | 'workorder'
    | 'meal'
    | 'sales'
    | 'tv_status'
    | 'signage'
    | 'speedtest_live'
    | 'signal_live'
    | 'pms_status'
    | 'remote_hosts'
    | 'users_access'
    | 'menu_link'
    | 'access_summary';
  title: string;
  subtitle: string;
  kpis: AstonReportKpi[];
  rows: AstonReportRow[];
  emptyMessage?: string;
  footerNote?: string;
  navTarget?: AstonNavTarget;
}

export interface AstonPendingActionField {
  key: string;
  label: string;
  value: string;
  editable?: boolean;
  inputType?: 'text' | 'number' | 'select';
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
}

export type AstonActionType =
  | 'fo_fuel_log'
  | 'fo_car_log'
  | 'fo_offer_handle'
  | 'work_order';

export interface AstonPendingAction {
  id: string;
  actionType: AstonActionType;
  title: string;
  subtitle: string;
  readyToSubmit: boolean;
  requiresPhotoHint?: boolean;
  warnings: string[];
  missingFields: string[];
  payload: Record<string, unknown>;
  fields: AstonPendingActionField[];
  summaryLine?: string;
}

export interface AstonChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface AstonChatResponse {
  reply: string;
  cards: AstonReportCard[];
  pendingActions: AstonPendingAction[];
  suggestions: string[];
  modelUsed: string;
}

export interface AstonExecuteResponse {
  ok: boolean;
  message: string;
  card: AstonReportCard;
  record: Record<string, unknown>;
}

export async function fetchAstonIntro(): Promise<string[]> {
  const res = await authFetch('/api/aston/intro', { cache: 'no-store' });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as { suggestions?: string[] } | null;
  return Array.isArray(data?.suggestions) ? data.suggestions : [];
}

export async function sendAstonChat(payload: {
  messages: AstonChatMessageInput[];
  photoDataUrl?: string;
  photoFileName?: string;
}): Promise<AstonChatResponse> {
  const res = await authFetch('/api/aston/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as
    | (AstonChatResponse & { error?: string })
    | null;
  if (!res.ok || !data) {
    throw new Error(data?.error || 'Aston gagal memproses permintaan.');
  }
  return {
    reply: typeof data.reply === 'string' ? data.reply : '',
    cards: Array.isArray(data.cards) ? data.cards : [],
    pendingActions: Array.isArray(data.pendingActions) ? data.pendingActions : [],
    suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
    modelUsed: data.modelUsed || 'gemini-helium',
  };
}

export async function executeAstonAction(payload: {
  actionType: AstonActionType;
  payload: Record<string, unknown>;
  photoDataUrl?: string;
  photoFileName?: string;
}): Promise<AstonExecuteResponse> {
  const res = await authFetch('/api/aston/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as
    | (AstonExecuteResponse & { error?: string })
    | null;
  if (!res.ok || !data) {
    throw new Error(data?.error || 'Gagal menyimpan data melalui Aston.');
  }
  return data;
}

export async function transcribeAstonAudio(
  blob: Blob
): Promise<string> {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca rekaman suara.'));
    reader.readAsDataURL(blob);
  });

  const res = await authFetch('/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64: base64,
      mimeType: blob.type || 'audio/webm',
      sourceLang: 'id',
    }),
  });
  const data = (await res.json().catch(() => null)) as
    | { text?: string; error?: string }
    | null;
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal mentranskripsi suara.');
  }
  return (data?.text || '').trim();
}

export async function compressAstonPhotoToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File foto tidak dapat dibaca.'));
      el.src = objectUrl;
    });

    const maxDim = 960;
    const scale = Math.min(
      1,
      maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
    );
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan foto.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.78;
    let out = canvas.toDataURL('image/jpeg', quality);
    while (out.length > 260_000 && quality > 0.36) {
      quality -= 0.1;
      out = canvas.toDataURL('image/jpeg', quality);
    }
    return out;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
