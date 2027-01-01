import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { FoWaGatewayConfig, WaGatewayProvider } from '../../services/foClient';
import {
  fetchItWaGatewayConfig,
  fetchLocalWaBotHealth,
  resetLocalWaBotAuth,
  saveItWaGatewayConfig,
  testItWaGateway,
  type LocalWaBotHealth,
} from '../../services/waGatewayClient';
import { WaNotificationRulesSection } from './WaNotificationRulesSection';

export const WhatsAppGatewayPanel: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedConfig, setSavedConfig] = useState<FoWaGatewayConfig | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<WaGatewayProvider>('none');
  const [apiUrl, setApiUrl] = useState('');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [clearToken, setClearToken] = useState(false);

  const [notice, setNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [health, setHealth] = useState<LocalWaBotHealth | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resettingAuth, setResettingAuth] = useState(false);

  const [testPhone, setTestPhone] = useState('');
  const [testing, setTesting] = useState(false);
  const [testNotice, setTestNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const applyConfig = useCallback((cfg: FoWaGatewayConfig) => {
    setSavedConfig(cfg);
    setEnabled(Boolean(cfg.enabled));
    setProvider(cfg.provider ?? 'none');
    setApiUrl(cfg.apiUrl ?? '');
    setPhoneNumberId(cfg.phoneNumberId ?? '');
    setTokenInput('');
    setClearToken(false);
  }, []);

  const refreshHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const status = await fetchLocalWaBotHealth();
      setHealth(status);
    } catch {
      setHealth({
        ok: false,
        reachable: false,
        localBot: true,
        message: 'Tidak dapat mengecek status Bot WA lokal saat ini.',
      });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const cfg = await fetchItWaGatewayConfig();
        if (cancelled) return;
        applyConfig(cfg);
        if (cfg.provider === 'webhook') {
          const status = await fetchLocalWaBotHealth().catch(() => null);
          if (!cancelled && status) setHealth(status);
        }
      } catch (err) {
        if (!cancelled) {
          setNotice({
            type: 'err',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal memuat konfigurasi Gateway WhatsApp.',
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyConfig]);

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const saved = await saveItWaGatewayConfig({
        enabled: enabled && provider !== 'none',
        provider,
        apiUrl: apiUrl.trim(),
        phoneNumberId: phoneNumberId.trim(),
        ...(tokenInput.trim() ? { apiToken: tokenInput.trim() } : {}),
        ...(clearToken ? { clearToken: true } : {}),
      });
      applyConfig(saved);
      setNotice({
        type: 'ok',
        text: 'Konfigurasi Gateway WhatsApp berhasil disimpan.',
      });
      if (saved.provider === 'webhook') {
        void refreshHealth();
      } else {
        setHealth(null);
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan konfigurasi Gateway WhatsApp.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetAuth = async () => {
    setResettingAuth(true);
    setConfirmReset(false);
    setTestNotice(null);
    try {
      const res = await resetLocalWaBotAuth();
      setNotice({
        type: 'ok',
        text: res.message,
      });
      setTimeout(() => {
        void refreshHealth();
      }, 1500);
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mereset sesi Bot WA lokal.',
      });
    } finally {
      setResettingAuth(false);
    }
  };

  const handleSendTest = async () => {
    if (!testPhone.trim()) {
      setTestNotice({
        type: 'err',
        text: 'Masukkan nomor WhatsApp tujuan tes terlebih dahulu.',
      });
      return;
    }
    setTesting(true);
    setTestNotice(null);
    try {
      const res = await testItWaGateway({
        phone: testPhone.trim(),
        provider,
        apiUrl: apiUrl.trim() || undefined,
        apiToken: tokenInput.trim() || undefined,
        phoneNumberId: phoneNumberId.trim() || undefined,
      });
      setTestNotice({ type: 'ok', text: res.message });
      if (provider === 'webhook') {
        void refreshHealth();
      }
    } catch (err) {
      setTestNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengirim pesan WhatsApp tes.',
      });
    } finally {
      setTesting(false);
    }
  };

  const isLocalWebhook =
    provider === 'webhook' &&
    (!apiUrl.trim() ||
      apiUrl.includes('127.0.0.1') ||
      apiUrl.includes('localhost'));

  const isOldBaileys = Boolean(
    health?.baileysVersion && health.baileysVersion.startsWith('6.')
  );

  if (loading) {
    return (
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-6 flex items-center justify-center gap-2 text-sm text-slate-300">
        <Loader2 className="w-4 h-4 animate-spin text-[#E7C675]" />
        <span>Memuat pengaturan Gateway WhatsApp...</span>
      </section>
    );
  }

  return (
    <div className="space-y-4 min-w-0">
      {/* Main Configuration Card */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-white leading-tight">
                Gateway WhatsApp Otomatis
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                Digunakan untuk notifikasi otomatis{' '}
                <strong className="text-white">Work Order</strong>,{' '}
                <strong className="text-white">Offer Handle</strong>, dan{' '}
                <strong className="text-white">Request Approval</strong>{' '}
                langsung ke WhatsApp leader &amp; departemen tujuan. Jika
                dinonaktifkan, sistem menampilkan tautan{' '}
                <code className="text-[#E7C675]">wa.me</code> manual.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer shrink-0 bg-[#132B52] border border-[#254578] px-3 py-2 rounded-xl">
            <input
              type="checkbox"
              checked={enabled && provider !== 'none'}
              disabled={provider === 'none'}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#D4A853] rounded"
            />
            <span>Aktifkan Kirim Otomatis</span>
          </label>
        </div>

        {notice && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
              notice.type === 'ok'
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                : 'bg-red-500/15 border-red-400/35 text-red-200'
            }`}
          >
            {notice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="it-wa-provider"
              className="block text-xs font-semibold text-slate-300"
            >
              Provider WhatsApp Gateway
            </label>
            <select
              id="it-wa-provider"
              value={provider}
              onChange={(e) => {
                const nextProv = e.target.value as WaGatewayProvider;
                setProvider(nextProv);
                setEnabled(nextProv !== 'none');
                if (nextProv === 'fonnte' && !apiUrl) {
                  setApiUrl('https://api.fonnte.com/send');
                } else if (nextProv === 'webhook' && !apiUrl) {
                  setApiUrl('http://127.0.0.1:3010/send');
                }
              }}
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
            >
              <option value="none">Nonaktif (Tautan wa.me Manual)</option>
              <option value="webhook">
                Bot WA Lokal Gratis (wa-bot) / Webhook POST
              </option>
              <option value="fonnte">Fonnte API (Otomatis)</option>
              <option value="meta_cloud">Meta WhatsApp Cloud API</option>
            </select>
          </div>

          {provider !== 'none' && (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="it-wa-url"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Endpoint URL Gateway
                </label>
                <input
                  id="it-wa-url"
                  type="url"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  placeholder={
                    provider === 'fonnte'
                      ? 'https://api.fonnte.com/send'
                      : provider === 'meta_cloud'
                        ? 'Kosongkan untuk Graph API v20 default'
                        : 'http://127.0.0.1:3010/send'
                  }
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="it-wa-token"
                  className="block text-xs font-semibold text-slate-300"
                >
                  API Token / Secret{' '}
                  {savedConfig?.tokenConfigured && !clearToken
                    ? `(Tersimpan: ${savedConfig.maskedToken})`
                    : ''}
                </label>
                <input
                  id="it-wa-token"
                  type="password"
                  value={tokenInput}
                  onChange={(e) => {
                    setTokenInput(e.target.value);
                    if (e.target.value) setClearToken(false);
                  }}
                  placeholder={
                    savedConfig?.tokenConfigured
                      ? 'Biarkan kosong jika tidak mengubah token'
                      : provider === 'webhook'
                        ? 'Opsional (samakan dengan WA_BOT_SECRET)'
                        : 'Masukkan API Token Gateway'
                  }
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
                />
              </div>
            </>
          )}

          {provider === 'meta_cloud' && (
            <div className="space-y-1.5">
              <label
                htmlFor="it-wa-phone-id"
                className="block text-xs font-semibold text-slate-300"
              >
                Meta Phone Number ID
              </label>
              <input
                id="it-wa-phone-id"
                type="text"
                value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value)}
                placeholder="Contoh: 123456789012345"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div>
            {savedConfig?.tokenConfigured && (
              <label className="inline-flex items-center gap-2 text-xs text-red-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearToken}
                  onChange={(e) => setClearToken(e.target.checked)}
                  className="w-4 h-4 accent-red-500 rounded"
                />
                <span>Hapus API Token tersimpan saat menekan Simpan</span>
              </label>
            )}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] disabled:opacity-60 text-[#081428] text-xs font-bold cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>Simpan Pengaturan WhatsApp</span>
          </button>
        </div>
      </section>

      {/* Local wa-bot Health & Session Reset Card */}
      {isLocalWebhook && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                  health?.connected
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                    : 'bg-[#132B52] border-[#254578] text-[#E7C675]'
                }`}
              >
                {health?.connected ? (
                  <Wifi className="w-4 h-4" />
                ) : (
                  <WifiOff className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white leading-tight">
                  Status Bot WA Lokal (astonim-wa-bot)
                </h3>
                <p className="text-[11px] text-slate-300">
                  {health?.connected
                    ? `Terhubung${health.phone ? ` ke +${health.phone}` : ''}`
                    : health?.qrPending
                      ? 'Menunggu scan QR code di http://127.0.0.1:3010/qr'
                      : health?.message || 'Klik Refresh Status untuk mengecek'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={checkingHealth}
                onClick={refreshHealth}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`}
                />
                <span>Refresh Status</span>
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  disabled={resettingAuth || Boolean(health?.localOnly)}
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-50 text-xs font-semibold text-amber-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Sesi &amp; QR</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 bg-red-500/15 border border-red-400/40 rounded-xl px-2.5 py-1">
                  <span className="text-[11px] text-red-200 font-medium">
                    Hapus sesi WA?
                  </span>
                  <button
                    type="button"
                    disabled={resettingAuth}
                    onClick={handleResetAuth}
                    className="px-2 py-1 rounded-lg bg-red-500 hover:bg-red-400 text-white text-[11px] font-bold cursor-pointer"
                  >
                    {resettingAuth ? 'Mereset...' : 'Ya, Reset'}
                  </button>
                  <button
                    type="button"
                    disabled={resettingAuth}
                    onClick={() => setConfirmReset(false)}
                    className="px-2 py-1 rounded-lg bg-[#132B52] text-slate-200 text-[11px] font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              )}
            </div>
          </div>

          {health?.reachable && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
              <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-3 py-2 text-slate-300">
                Baileys:{' '}
                <strong
                  className={
                    isOldBaileys ? 'text-amber-300' : 'text-emerald-300'
                  }
                >
                  {health.baileysVersion
                    ? `v${health.baileysVersion}`
                    : 'Belum terdeteksi'}
                </strong>
              </div>
              <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-3 py-2 text-slate-300">
                WA Web:{' '}
                <strong className="text-white">
                  {health.waVersion ? `v${health.waVersion}` : 'Default'}
                </strong>
              </div>
              <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-3 py-2 text-slate-300">
                Node.js:{' '}
                <strong className="text-white">
                  {health.nodeVersion ? `v${health.nodeVersion}` : '-'}
                </strong>
              </div>
            </div>
          )}

          {isOldBaileys && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <span>
                Paket Bot WA masih versi lama (
                <strong>v{health?.baileysVersion}</strong>), penyebab umum
                error <strong>bad-request</strong>. Jalankan{' '}
                <code className="text-[#E7C675]">update-server.bat</code> di PC
                server untuk upgrade ke Baileys <strong>v7.3.1</strong>.
              </span>
            </div>
          )}

          {health?.lastError && (
            <div className="rounded-xl border border-red-400/35 bg-red-500/10 px-3.5 py-2 text-[11px] text-red-200 break-words">
              Error terakhir: {health.lastError}
            </div>
          )}

          <div className="rounded-xl border border-[#254578] bg-[#0B1B36] px-3.5 py-2.5 text-[11px] text-slate-300 leading-relaxed">
            Bot WA Lokal Gratis (<strong className="text-[#E7C675]">astonim-wa-bot</strong>)
            otomatis berjalan di belakang layar lewat PM2 saat Anda klik{' '}
            <code className="text-[#E7C675]">update-server.bat</code>. Cek
            status langsung di{' '}
            <code className="text-[#E7C675]">http://127.0.0.1:3010/health</code>{' '}
            atau scan QR di{' '}
            <code className="text-[#E7C675]">http://127.0.0.1:3010/qr</code>.
          </div>
        </section>
      )}

      {/* Per-Category WA Notification Recipients & Kitchen Expiry Rules */}
      <WaNotificationRulesSection />

      {/* Test WhatsApp Send Card */}
      {provider !== 'none' && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-white">Kirim Pesan Tes</h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Uji pengiriman langsung ke nomor WhatsApp Anda sebelum digunakan
              untuk notifikasi Work Order &amp; Approval.
            </p>
          </div>

          {isLocalWebhook && health?.localOnly && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <span>
                Anda sedang membuka dashboard versi cloud (Cloudflare Worker).
                Alamat lokal{' '}
                <code className="text-[#E7C675]">127.0.0.1:3010</code> hanya
                bisa dipanggil dari server lokal{' '}
                <strong className="text-white">https://astonim.my.id</strong>,
                bukan dari cloud (jika dipaksa akan gagal HTTP 403).
              </span>
            </div>
          )}

          {testNotice && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                testNotice.type === 'ok'
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                  : 'bg-red-500/15 border-red-400/35 text-red-200'
              }`}
            >
              {testNotice.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span className="break-words min-w-0">{testNotice.text}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <input
              type="tel"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="No. WA tujuan tes (contoh: 081234567890)"
              className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400"
            />
            <button
              type="button"
              disabled={testing}
              onClick={handleSendTest}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-60 text-[#E7C675] text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Kirim WA Tes</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
