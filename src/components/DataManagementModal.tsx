import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  Download,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DeadlineTask } from '../types';
import { type CourseAliasMap, resolveCourseDisplay } from '../utils/courseCatalog';
import { formatRelativeDeadline, toLocalDateInput } from '../utils/dateUtils';
import { buildExportIcsFromTasks } from '../utils/icsParser';
import { parseBackupJson } from '../utils/storage';

interface DataManagementModalProps {
  tasks: DeadlineTask[];
  now: Date;
  customCourseMap?: CourseAliasMap;
  onClose: () => void;
  onLoadDemo: () => void;
  onRestoreBackup: (tasks: DeadlineTask[], mode: 'merge' | 'replace') => void;
  onClearCompleted: () => void;
  onResetAll: () => void;
  onShowFeedback: (msg: string, type: 'sukses' | 'info' | 'peringatan' | 'galat') => void;
}

export const DataManagementModal: React.FC<DataManagementModalProps> = ({
  tasks,
  now,
  customCourseMap,
  onClose,
  onLoadDemo,
  onRestoreBackup,
  onClearCompleted,
  onResetAll,
  onShowFeedback,
}) => {
  const [confirmAction, setConfirmAction] = useState<'demo' | 'clear_done' | 'reset_all' | null>(
    null
  );
  const [copied, setCopied] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    tasks: DeadlineTask[];
  } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const activeTasks = tasks
    .filter((t) => !t.completed)
    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
  const completedCount = tasks.filter((t) => t.completed).length;

  const summaryText =
    activeTasks.length === 0
      ? 'Radar Tugas: Semua deadline sudah beres!'
      : [
          '📌 *Ringkasan DeadlineRadar*',
          ...activeTasks.slice(0, 10).map((t, idx) => {
            const { dayLabel, countdownLabel } = formatRelativeDeadline(t.dueAt, now);
            const src = t.source === 'celoe' ? 'CeLOE' : t.source === 'whatsapp' ? 'WA' : 'Manual';
            const courseLabel = resolveCourseDisplay(t.course, customCourseMap).displayLabel;
            return `${idx + 1}. [${courseLabel}] ${t.title} — ${dayLabel} (${countdownLabel}) [${src}]`;
          }),
        ].join('\n');

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      onShowFeedback('Ringkasan radar disalin ke clipboard — siap ditempel ke WhatsApp.', 'sukses');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onShowFeedback(
        'Clipboard diblokir browser. Salin manual dari kotak pratinjau di atas.',
        'peringatan'
      );
    }
  };

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = {
      app: 'DeadlineRadar',
      exportedAt: new Date().toISOString(),
      tasks,
    };
    triggerDownload(
      JSON.stringify(payload, null, 2),
      `deadlineradar-backup-${toLocalDateInput(now)}.json`,
      'application/json;charset=utf-8'
    );
    onShowFeedback('File cadangan .json berhasil diunduh ke perangkat Anda.', 'sukses');
  };

  const handleExportIcs = () => {
    if (tasks.length === 0) return;
    const ics = buildExportIcsFromTasks(tasks);
    triggerDownload(
      ics,
      `deadlineradar-jadwal-${toLocalDateInput(now)}.ics`,
      'text/calendar;charset=utf-8'
    );
    onShowFeedback('Jadwal radar berhasil diekspor ke file .ics.', 'sukses');
  };

  const handleJsonFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);

    const reader = new FileReader();
    reader.onload = () => {
      const res = parseBackupJson(String(reader.result ?? ''));
      if (res.error) {
        setRestoreError(res.error);
        setPendingRestore(null);
      } else if (res.tasks.length === 0) {
        setRestoreError('File cadangan kosong (0 tugas ditemukan).');
        setPendingRestore(null);
      } else {
        setPendingRestore({ fileName: file.name, tasks: res.tasks });
      }
    };
    reader.onerror = () => {
      setRestoreError('Gagal membaca file dari perangkat.');
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ringkasan dan Kelola Data"
    >
      <div className="w-full max-w-[540px] max-h-[90vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Ringkasan, Cadangan &amp; Data</h2>
            <p className="text-[11px] text-slate-500">
              Bagikan ke grup WA, ekspor/pulihkan file lokal, atau kelola localStorage
            </p>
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
          {/* Bagikan ringkasan ke WhatsApp */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                Salin Ringkasan untuk WhatsApp
              </span>
              <span className="text-[11px] text-slate-500">{activeTasks.length} tugas aktif</span>
            </div>
            <pre className="p-2.5 rounded-xl bg-white border border-slate-200 text-[11px] text-slate-700 whitespace-pre-wrap font-sans leading-relaxed max-h-36 overflow-y-auto thin-scrollbar">
              {summaryText}
            </pre>
            <button
              type="button"
              onClick={handleCopySummary}
              className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Tersalin!' : 'Salin Teks Ringkasan'}</span>
            </button>
          </div>

          {/* Ekspor & Pulihkan dari Komputer Lokal */}
          <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-slate-800">
              Ekspor &amp; Cadangan File Lokal (Tanpa Backend)
            </div>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleJsonFileChange}
              className="hidden"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={tasks.length === 0}
                onClick={handleExportJson}
                className="py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed text-indigo-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Backup .json</span>
              </button>
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Pulihkan .json</span>
              </button>
              <button
                type="button"
                disabled={tasks.length === 0}
                onClick={handleExportIcs}
                className="py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Ekspor .ics</span>
              </button>
            </div>

            {restoreError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-[11px] text-rose-800">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{restoreError}</span>
              </div>
            )}

            {pendingRestore && (
              <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2">
                <div className="text-[11px] text-indigo-950 font-medium">
                  Ditemukan <strong>{pendingRestore.tasks.length} tugas</strong> di{' '}
                  <code>{pendingRestore.fileName}</code>. Pilih cara pemulihan:
                </div>
                <div className="flex flex-wrap gap-1.5 justify-end">
                  <button
                    type="button"
                    onClick={() => setPendingRestore(null)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRestoreBackup(pendingRestore.tasks, 'merge');
                      setPendingRestore(null);
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Gabungkan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRestoreBackup(pendingRestore.tasks, 'replace');
                      setPendingRestore(null);
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Ganti Semua
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Aksi pengelolaan data dengan konfirmasi in-page */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-800">Pengelolaan Data Lokal</div>

            {/* Muat Data Contoh */}
            <div className="p-3 rounded-2xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-800">Muat Data Contoh Demo</div>
                  <div className="text-[11px] text-slate-500">
                    Isi ulang 4 tugas contoh CeLOE &amp; WA untuk simulasi presentasi.
                  </div>
                </div>
                {confirmAction !== 'demo' && (
                  <button
                    type="button"
                    onClick={() => setConfirmAction('demo')}
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Muat</span>
                  </button>
                )}
              </div>
              {confirmAction === 'demo' && (
                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-indigo-950">
                    Tambahkan data contoh ke daftar sekarang?
                  </span>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onLoadDemo();
                        setConfirmAction(null);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Ya, Muat
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bersihkan tugas selesai */}
            <div className="p-3 rounded-2xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-800">
                    Hapus Tugas yang Sudah Selesai ({completedCount})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Menjaga daftar radar tetap ringkas.
                  </div>
                </div>
                {confirmAction !== 'clear_done' && (
                  <button
                    type="button"
                    disabled={completedCount === 0}
                    onClick={() => setConfirmAction('clear_done')}
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold cursor-pointer"
                  >
                    Bersihkan
                  </button>
                )}
              </div>
              {confirmAction === 'clear_done' && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-amber-950">
                    Hapus permanen {completedCount} tugas selesai?
                  </span>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClearCompleted();
                        setConfirmAction(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Bersihkan
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Kosongkan semua data */}
            <div className="p-3 rounded-2xl border border-rose-200 bg-rose-50/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-rose-900">Kosongkan Semua Data</div>
                  <div className="text-[11px] text-rose-700">
                    Menghapus seluruh tugas &amp; riwayat sinkronisasi dari browser ini.
                  </div>
                </div>
                {confirmAction !== 'reset_all' && (
                  <button
                    type="button"
                    disabled={tasks.length === 0}
                    onClick={() => setConfirmAction('reset_all')}
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-rose-100 text-rose-700 hover:bg-rose-200 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
              {confirmAction === 'reset_all' && (
                <div className="p-2.5 rounded-xl bg-rose-100 border border-rose-300 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-rose-950">
                    Yakin hapus semua {tasks.length} tugas?
                  </span>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onResetAll();
                        setConfirmAction(null);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Ya, Reset Semua
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
