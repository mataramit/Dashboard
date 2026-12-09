import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  Send,
  UserPlus,
} from 'lucide-react';
import {
  fetchAccessRequestDepartments,
  normalizeWhatsAppDisplay,
  submitAccessRequest,
  type AccessRequestDto,
  type UserAuthType,
} from '../services/authClient';

interface RequestAccessPanelProps {
  defaultEmail?: string;
  defaultName?: string;
  onBackToLogin?: () => void;
  onRequestSubmitted?: () => void;
}

const DEFAULT_DEPARTMENTS = [
  'Front Office',
  'Housekeeping',
  'Engineering',
  'F&B Service',
  'F&B Kitchen',
  'Finance',
  'Sales & Marketing',
  'HRD',
  'Kantin',
  'Security',
  'IT',
];

export const RequestAccessPanel: React.FC<RequestAccessPanelProps> = ({
  defaultEmail = '',
  defaultName = '',
  onBackToLogin,
  onRequestSubmitted,
}) => {
  const [authType, setAuthType] = useState<UserAuthType>(
    defaultEmail ? 'google' : 'staff'
  );
  const [departments, setDepartments] = useState<string[]>(DEFAULT_DEPARTMENTS);
  const [email, setEmail] = useState(defaultEmail);
  const [contactEmail, setContactEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState(defaultName);
  const [department, setDepartment] = useState('Front Office');
  const [customDepartment, setCustomDepartment] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] = useState<AccessRequestDto | null>(
    null
  );

  useEffect(() => {
    let active = true;
    fetchAccessRequestDepartments()
      .then((list) => {
        if (!active || list.length === 0) return;
        setDepartments(Array.from(new Set([...list, ...DEFAULT_DEPARTMENTS])));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (defaultEmail && !email) {
      setEmail(defaultEmail);
      setAuthType('google');
    }
    if (defaultName && !displayName) {
      setDisplayName(defaultName);
    }
  }, [defaultEmail, defaultName, email, displayName]);

  const resolvedDepartment =
    department === '__custom__' ? customDepartment.trim() : department.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!displayName.trim()) {
      setError('Nama lengkap wajib diisi.');
      return;
    }
    if (!resolvedDepartment) {
      setError('Pilih atau tulis nama departemen.');
      return;
    }

    const normalizedWa = normalizeWhatsAppDisplay(whatsappNumber);
    if (!/^[1-9][0-9]{7,16}$/.test(normalizedWa)) {
      setError(
        'Nomor WhatsApp wajib valid (8–16 digit, contoh: 081234567890).'
      );
      return;
    }

    if (authType === 'staff') {
      const cleanUsername = username.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
        setError(
          'Username minimal 3 karakter (huruf, angka, titik, garis bawah, atau hubung).'
        );
        return;
      }
      if (password.length < 4) {
        setError('Kata sandi minimal 4 karakter.');
        return;
      }
      const cleanContactEmail = contactEmail.trim().toLowerCase();
      if (
        cleanContactEmail &&
        !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanContactEmail)
      ) {
        setError('Format email tidak valid. Kosongkan jika tidak diperlukan.');
        return;
      }

      setSubmitting(true);
      try {
        const req = await submitAccessRequest({
          authType: 'staff',
          username: cleanUsername,
          password,
          contactEmail: cleanContactEmail || undefined,
          displayName: displayName.trim(),
          department: resolvedDepartment,
          whatsappNumber: normalizedWa,
        });
        setSubmittedRequest(req);
        setPassword('');
        onRequestSubmitted?.();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal mengirim permintaan akses.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const cleanGmail = email.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanGmail)) {
      setError('Masukkan alamat Gmail / Google yang valid.');
      return;
    }

    setSubmitting(true);
    try {
      const req = await submitAccessRequest({
        authType: 'google',
        email: cleanGmail,
        displayName: displayName.trim(),
        department: resolvedDepartment,
        whatsappNumber: normalizedWa,
      });
      setSubmittedRequest(req);
      onRequestSubmitted?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengirim permintaan akses.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAnother = () => {
    setSubmittedRequest(null);
    setError(null);
    setUsername('');
    setPassword('');
    setContactEmail('');
    setEmail(defaultEmail || '');
    setDisplayName(defaultName || '');
    setWhatsappNumber('');
    setCustomDepartment('');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-xl font-bold text-white">
                Request Access Akun
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                Ajukan pendaftaran akun baru menggunakan Username/Password atau Gmail. Admin akan menyetujui dan mengatur hak akses menu Anda.
              </p>
            </div>
          </div>

          {onBackToLogin && (
            <button
              type="button"
              onClick={onBackToLogin}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-slate-100 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4 text-[#E7C675]" />
              <span>Sudah punya akun? Login</span>
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-red-400/35 bg-red-500/15 p-3.5 text-xs sm:text-sm text-red-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
            <span className="leading-snug min-w-0">{error}</span>
          </div>
        )}

        {submittedRequest ? (
          <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-300 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-1">
                <h2 className="text-sm sm:text-base font-bold text-white">
                  Permintaan Akses Terkirim
                </h2>
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                  Permintaan atas nama{' '}
                  <strong className="text-[#E7C675]">
                    {submittedRequest.displayName}
                  </strong>{' '}
                  (
                  {submittedRequest.authType === 'staff'
                    ? `@${submittedRequest.username}`
                    : submittedRequest.email}
                  , Departemen {submittedRequest.department}) telah masuk ke daftar
                  persetujuan Admin. Setelah disetujui Admin, Anda dapat langsung
                  login.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {onBackToLogin && (
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs sm:text-sm font-bold whitespace-nowrap"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Buka Menu Login</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleResetAnother}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs sm:text-sm font-medium text-slate-100 whitespace-nowrap"
              >
                Kirim Permintaan Lain
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Switcher Username/Password vs Gmail */}
            <div
              role="tablist"
              aria-label="Pilih metode akun"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#071122] border border-[#1E3A63] max-w-md"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authType === 'staff'}
                onClick={() => {
                  setAuthType('staff');
                  setError(null);
                }}
                className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${
                  authType === 'staff'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>Username &amp; Sandi</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authType === 'google'}
                onClick={() => {
                  setAuthType('google');
                  setError(null);
                }}
                className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${
                  authType === 'google'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span>Gmail / Google</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {authType === 'google' ? (
                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="req-gmail-input"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Email Google / Gmail
                  </label>
                  <input
                    id="req-gmail-input"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama.anda@gmail.com"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                  />
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="req-username-input"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Username Login
                    </label>
                    <input
                      id="req-username-input"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="contoh: budi.fo"
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="req-password-input"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Kata Sandi
                    </label>
                    <div className="relative">
                      <input
                        id="req-password-input"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min. 4 karakter"
                        className="w-full min-h-[42px] pl-3.5 pr-11 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={
                          showPassword
                            ? 'Sembunyikan kata sandi'
                            : 'Tampilkan kata sandi'
                        }
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="req-contact-email-input"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Email (Opsional)
                    </label>
                    <input
                      id="req-contact-email-input"
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="contoh: budi@gmail.com (opsional)"
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                    />
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="req-name-input"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Nama Lengkap Staf
                </label>
                <input
                  id="req-name-input"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="req-dept-select"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Departemen
                </label>
                <select
                  id="req-dept-select"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                >
                  {departments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                  <option value="__custom__">+ Tulis Departemen Lain...</option>
                </select>
              </div>

              {department === '__custom__' && (
                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="req-dept-custom"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Nama Departemen Baru
                  </label>
                  <input
                    id="req-dept-custom"
                    type="text"
                    required
                    value={customDepartment}
                    onChange={(e) => setCustomDepartment(e.target.value)}
                    placeholder="Contoh: Accounting"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                  />
                </div>
              )}

              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="req-wa-input"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Nomor WhatsApp (Wajib)
                </label>
                <input
                  id="req-wa-input"
                  type="tel"
                  required
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="081234567890 / 62812..."
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-[#1E3A63] flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-400">
                Menu dan izin akses akan ditentukan langsung oleh Admin setelah permintaan disetujui.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-xs sm:text-sm font-bold whitespace-nowrap"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Send className="w-4 h-4 shrink-0" />
                )}
                <span>Kirim Permintaan Akses</span>
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
};
