import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { LmsConnection } from '../types';
import { formatSyncStatusTime } from '../utils/dateUtils';
import {
  connectToLmsWithIcsUrl,
  connectToLmsWithToken,
  createDemoLmsConnection,
  loginToLmsWithCredentials,
  type LmsSyncResult,
} from '../utils/lmsSync';

type ConnectTab = 'credentials' | 'token' | 'ics_url';

interface LmsIntegrationModalProps {
  connection: LmsConnection | null;
  isSyncing: boolean;
  now: Date;
  savedCeloeUrl?: string | null;
  onClose: () => void;
  onConnected: (conn: LmsConnection, result: LmsSyncResult) => void;
  onTriggerSync: () => Promise<void>;
  onUpdateSettings: (patch: Partial<LmsConnection>) => void;
  onDisconnect: () => void;
}

export const LmsIntegrationModal: React.FC<LmsIntegrationModalProps> = ({
  connection,
  isSyncing,
  now,
  savedCeloeUrl,
  onClose,
  onConnected,
  onTriggerSync,
  onUpdateSettings,
  onDisconnect,
}) => {
  const [tab, setTab] = useState<ConnectTab>('credentials');
  const [baseUrl, setBaseUrl] = useState(
    connection?.baseUrl || 'https://lms.telkomuniversity.ac.id'
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [wsToken, setWsToken] = useState('');
  const [icsFeedUrl, setIcsFeedUrl] = useState(savedCeloeUrl || '');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    const res = await loginToLmsWithCredentials({ baseUrl, username, password });
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.message);
      return;
    }

    setPassword('');
    onConnected(res.connection, res.syncResult);
  };

  const handleTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    const res = await connectToLmsWithToken({ baseUrl, token: wsToken });
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.message);
      return;
    }

    onConnected(res.connection, res.syncResult);
  };

  const handleIcsUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    const res = await connectToLmsWithIcsUrl(icsFeedUrl);
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.message);
      return;
    }

    onConnected(res.connection, res.syncResult);
  };

  const handleDemoConnect = () => {
    setErrorMsg(null);
    const { connection: demoConn, syncResult } = createDemoLmsConnection();
    onConnected(demoConn, syncResult);
  };

  const modeLabel = (mode: LmsConnection['mode']) => {
    if (mode === 'credentials') return 'Login Akun LMS (Web Service Token)';
    if (mode === 'token') return 'Token Keamanan LMS (SSO)';
    if (mode === 'ics_url') return 'Auto-Sync Feed Kalender (.ics URL)';
    return 'Mode Simulasi CeLOE';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Integrasi & Login LMS"
    >
      <div className="w-full max-w-[560px] max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Integrasi &amp; Login LMS Otomatis
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Hubungkan CeLOE / Moodle agar deadline tugas terupdate otomatis
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto thin-scrollbar flex-1 min-h-0 space-y-4">
          {connection?.connected ? (
            /* ================= TAMPILAN SAAT SUDAH TERHUBUNG ================= */
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
                      <UserCheck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {connection.userFullName}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-200 animate-pulse" />
                          Terhubung
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 truncate">
                        {connection.siteName} • {modeLabel(connection.mode)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-emerald-200/80 grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-slate-500 block">Sinkronisasi Terakhir</span>
                    <strong className="text-slate-800">
                      {connection.lastSyncAt
                        ? formatSyncStatusTime(connection.lastSyncAt, now)
                        : 'Belum pernah'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Status Terakhir</span>
                    <strong
                      className={
                        connection.lastSyncStatus === 'error'
                          ? 'text-rose-700'
                          : 'text-emerald-800'
                      }
                    >
                      {connection.lastSyncMessage || 'Siap sinkronisasi'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Pengaturan Auto-Sync */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Sinkronisasi Otomatis Berkala
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Perbarui tugas baru &amp; perubahan deadline tanpa mengunduh file .ics manual
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={connection.autoSyncEnabled}
                    onClick={() =>
                      onUpdateSettings({ autoSyncEnabled: !connection.autoSyncEnabled })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                      connection.autoSyncEnabled ? 'bg-indigo-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        connection.autoSyncEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {connection.autoSyncEnabled && (
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <label
                      htmlFor="lms-sync-interval"
                      className="text-xs font-medium text-slate-700"
                    >
                      Interval pemeriksaan otomatis
                    </label>
                    <select
                      id="lms-sync-interval"
                      value={connection.syncIntervalMinutes}
                      onChange={(e) =>
                        onUpdateSettings({
                          syncIntervalMinutes: Number(e.target.value) as 5 | 15 | 30,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer"
                    >
                      <option value={5}>Setiap 5 menit</option>
                      <option value={15}>Setiap 15 menit</option>
                      <option value={30}>Setiap 30 menit</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Aksi Sinkronkan & Putuskan Koneksi */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void onTriggerSync()}
                  className="flex-1 min-w-[190px] py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}</span>
                </button>

                {!confirmDisconnect ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDisconnect(true)}
                    className="py-2.5 px-4 rounded-2xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Putuskan Koneksi</span>
                  </button>
                ) : (
                  <div className="w-full p-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-rose-900">
                      Putuskan akun LMS dari browser ini? (Tugas di radar tetap tersimpan)
                    </span>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnect(false)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDisconnect();
                          setConfirmDisconnect(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Ya, Putuskan
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ================= TAMPILAN BELUM TERHUBUNG (FORM LOGIN / CONNECT) ================= */
            <div className="space-y-4">
              {/* Pilihan Metode Koneksi */}
              <div className="p-1 bg-slate-100 rounded-2xl grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab('credentials');
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                    tab === 'credentials'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Login LMS</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('token');
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                    tab === 'token'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Token SSO</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('ics_url');
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                    tab === 'ics_url'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">URL Kalender</span>
                </button>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
              )}

              {/* Tab 1: Login Username & Password LMS */}
              {tab === 'credentials' && (
                <form onSubmit={handleLoginSubmit} className="space-y-3">
                  <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200 p-3 text-[11px] text-indigo-950 space-y-1">
                    <div className="font-bold flex items-center gap-1.5 text-indigo-900">
                      <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>Login Langsung Moodle / CeLOE</span>
                    </div>
                    <p className="leading-relaxed text-indigo-900/90">
                      Password hanya dipakai sekali untuk meminta token sesi resmi Moodle dan{' '}
                      <strong>tidak disimpan</strong> di browser. Jika kampus mewajibkan login
                      SSO, gunakan tab <strong>Token SSO</strong> atau <strong>URL Kalender</strong>.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="lms-base-url"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Alamat Web LMS
                    </label>
                    <input
                      id="lms-base-url"
                      type="text"
                      required
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://lms.telkomuniversity.ac.id"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="lms-username"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Username / NIM
                      </label>
                      <input
                        id="lms-username"
                        type="text"
                        required
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Mis. 102022400001"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="lms-password"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Password LMS
                      </label>
                      <div className="relative">
                        <input
                          id="lms-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full rounded-xl border border-slate-300 pl-3 pr-9 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !baseUrl.trim() || !username.trim() || !password}
                    className="w-full py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Menghubungkan &amp; Menyinkronkan...</span>
                      </>
                    ) : (
                      <>
                        <LogIn className="w-4 h-4" />
                        <span>Login &amp; Aktifkan Auto-Sync LMS</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Tab 2: Token LMS (Untuk Kampus SSO) */}
              {tab === 'token' && (
                <form onSubmit={handleTokenSubmit} className="space-y-3">
                  <div className="rounded-2xl bg-sky-50 border border-sky-200 p-3 text-[11px] text-sky-950 space-y-1">
                    <div className="font-bold text-sky-900">
                      Cara Ambil Token Jika LMS Memakai Login SSO:
                    </div>
                    <p className="leading-relaxed">
                      1. Login ke CeLOE seperti biasa di tab lain via SSO
                      <br />
                      2. Buka menu profil &rarr; <strong>Preferences &rarr; Security keys</strong>
                      <br />
                      3. Salin key pada layanan <em>Moodle mobile web service</em> lalu tempel di
                      bawah (otomatis juga mengambil nama lengkap seluruh mata kuliah yang diambil!).
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="lms-token-url"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Alamat Web LMS
                    </label>
                    <input
                      id="lms-token-url"
                      type="text"
                      required
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://lms.telkomuniversity.ac.id"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="lms-token-val"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Moodle Security Key / Web Service Token
                    </label>
                    <input
                      id="lms-token-val"
                      type="text"
                      required
                      value={wsToken}
                      onChange={(e) => setWsToken(e.target.value)}
                      placeholder="Tempel 32-karakter token keamanan Moodle di sini..."
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !baseUrl.trim() || !wsToken.trim()}
                    className="w-full py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Memverifikasi Token...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Hubungkan dengan Token LMS</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Tab 3: Auto-Sync via Link URL Kalender (.ics) */}
              {tab === 'ics_url' && (
                <form onSubmit={handleIcsUrlSubmit} className="space-y-3">
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-[11px] text-emerald-950 space-y-1">
                    <div className="font-bold text-emerald-900">
                      Auto-Sync Tanpa Password (Rekomendasi untuk Pengguna SSO):
                    </div>
                    <p className="leading-relaxed">
                      Cukup tempel <strong>Get calendar URL</strong> dari CeLOE sekali saja (
                      <code>Calendar &rarr; Export calendar &rarr; Get calendar URL</code>).
                      DeadlineRadar akan mengambil jadwal terbaru lewat proxy otomatis tanpa perlu
                      unduh file <code>.ics</code> berulang-ulang!
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="lms-feed-url"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Link URL Kalender CeLOE (.ics Feed)
                    </label>
                    <input
                      id="lms-feed-url"
                      type="text"
                      required
                      value={icsFeedUrl}
                      onChange={(e) => setIcsFeedUrl(e.target.value)}
                      placeholder="https://lms.telkomuniversity.ac.id/calendar/export_execute.php?userid=..."
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !icsFeedUrl.trim()}
                    className="w-full py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Menguji &amp; Menghubungkan URL...</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-4 h-4" />
                        <span>Hubungkan &amp; Auto-Sync URL Kalender</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Opsi Simulasi untuk Uji Alur / Presentasi */}
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  Ingin menguji alur auto-sync tanpa akun kampus aktif?
                </span>
                <button
                  type="button"
                  onClick={handleDemoConnect}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Coba Simulasi Login CeLOE</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
