import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Edit3,
  ExternalLink,
  Flame,
  MessageSquareText,
  PenLine,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { DeadlineTask, UrgencyTier } from '../types';
import { type CourseAliasMap, resolveCourseDisplay } from '../utils/courseCatalog';
import { formatRelativeDeadline, getUrgencyTier } from '../utils/dateUtils';

interface TaskCardProps {
  task: DeadlineTask;
  now: Date;
  customCourseMap?: CourseAliasMap;
  onToggleComplete: (id: string) => void;
  onEdit: (task: DeadlineTask) => void;
  onDelete: (id: string) => void;
}

const URGENCY_STYLES: Record<
  UrgencyTier,
  {
    border: string;
    badgeBg: string;
    badgeText: string;
    label: string;
    accentBar: string;
  }
> = {
  terlewat: {
    border: 'border-rose-200 bg-rose-50/40',
    badgeBg: 'bg-rose-100 text-rose-800 border-rose-200',
    badgeText: 'text-rose-700',
    label: 'Terlewat',
    accentBar: 'bg-rose-500',
  },
  kritis: {
    border: 'border-red-200 bg-white',
    badgeBg: 'bg-red-100 text-red-800 border-red-200',
    badgeText: 'text-red-700',
    label: 'Kritis (<24 jam)',
    accentBar: 'bg-red-500',
  },
  segera: {
    border: 'border-amber-200 bg-white',
    badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
    badgeText: 'text-amber-700',
    label: 'Mendekati Deadline (1–3 hari)',
    accentBar: 'bg-amber-500',
  },
  aman: {
    border: 'border-slate-200 bg-white',
    badgeBg: 'bg-sky-50 text-sky-800 border-sky-200',
    badgeText: 'text-slate-600',
    label: 'Terjadwal',
    accentBar: 'bg-sky-500',
  },
  selesai: {
    border: 'border-slate-200 bg-slate-50/80',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    badgeText: 'text-emerald-700',
    label: 'Selesai',
    accentBar: 'bg-emerald-500',
  },
};

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  now,
  customCourseMap,
  onToggleComplete,
  onEdit,
  onDelete,
}) => {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const tier = getUrgencyTier(task.dueAt, task.completed, now);
  const style = URGENCY_STYLES[tier];
  const { dayLabel, countdownLabel } = formatRelativeDeadline(task.dueAt, now);
  const courseInfo = resolveCourseDisplay(task.course, customCourseMap);

  const renderSourceBadge = () => {
    if (task.source === 'celoe') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
          <Calendar className="w-2.5 h-2.5" />
          CeLOE .ics
        </span>
      );
    }
    if (task.source === 'whatsapp') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <MessageSquareText className="w-2.5 h-2.5" />
          Pesan WA
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
        <PenLine className="w-2.5 h-2.5" />
        Manual
      </span>
    );
  };

  return (
    <article
      className={`relative rounded-2xl border shadow-xs transition-all overflow-hidden ${style.border}`}
    >
      {/* Garis aksen kiri untuk pengenalan cepat tingkat urgensi */}
      <div className={`absolute left-0 top-0 bottom-0 w-1 ${style.accentBar}`} />

      <div className="pl-3.5 pr-3 py-3">
        <div className="flex items-start gap-2.5">
          {/* Tombol centang selesai */}
          <button
            type="button"
            onClick={() => onToggleComplete(task.id)}
            aria-label={task.completed ? `Tandai "${task.title}" belum selesai` : `Tandai "${task.title}" selesai`}
            className={`mt-0.5 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all cursor-pointer ${
              task.completed
                ? 'bg-emerald-500 border-emerald-500 text-white'
                : 'border-slate-300 bg-white hover:border-indigo-500'
            }`}
          >
            {task.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          </button>

          <div className="flex-1 min-w-0">
            {/* Baris lencana status & sumber */}
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${style.badgeBg}`}
              >
                {tier === 'kritis' && <Flame className="w-2.5 h-2.5" />}
                {tier === 'terlewat' && <AlertCircle className="w-2.5 h-2.5" />}
                {style.label}
              </span>

              {renderSourceBadge()}

              {task.source === 'whatsapp' && task.confidence === 'perlu_cek' && !task.completed && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                  <ShieldAlert className="w-2.5 h-2.5" />
                  Perlu cek ulang
                </span>
              )}
            </div>

            {/* Mata kuliah (kode + nama mata kuliah di sampingnya agar mudah dikenali) */}
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] font-medium text-slate-500">
              <BookOpen className="w-3 h-3 text-slate-400 shrink-0" />
              {courseInfo.isCodeOnly ? (
                <>
                  <span className="font-mono text-[10.5px] text-slate-500">
                    {courseInfo.raw}
                  </span>
                  {courseInfo.courseName ? (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200/80 font-semibold text-[11px] leading-tight">
                      {courseInfo.courseName}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onEdit(task)}
                      className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-dashed border-slate-300 text-[10px] font-medium transition-colors cursor-pointer"
                      title="Tambahkan nama mata kuliah untuk kode ini"
                    >
                      + Tambah nama matkul
                    </button>
                  )}
                </>
              ) : (
                <span className="truncate text-slate-600">{courseInfo.displayLabel}</span>
              )}
            </div>

            {/* Judul tugas */}
            <h3
              className={`mt-0.5 text-sm font-semibold leading-snug ${
                task.completed ? 'line-through text-slate-400' : 'text-slate-900'
              }`}
            >
              {task.title}
            </h3>

            {/* Waktu tenggat */}
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <Clock className={`w-3.5 h-3.5 shrink-0 ${style.badgeText}`} />
                <span className="font-medium text-slate-800">{dayLabel}</span>
                {!task.completed && (
                  <span className={`font-semibold ${style.badgeText}`}>• {countdownLabel}</span>
                )}
              </div>

              {(task.notes || task.rawSnippet || task.taskUrl) && (
                <button
                  type="button"
                  onClick={() => setShowDetails((prev) => !prev)}
                  className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  {showDetails ? 'Sembunyikan catatan' : 'Lihat catatan'}
                </button>
              )}
            </div>

            {/* Catatan / Potongan asli WA / Tautan LMS */}
            {showDetails && (task.notes || task.rawSnippet || task.taskUrl) && (
              <div className="mt-2 p-2.5 rounded-xl bg-slate-100/90 border border-slate-200 text-xs text-slate-700 space-y-1.5">
                {task.notes && <p className="leading-relaxed">{task.notes}</p>}
                {task.rawSnippet && task.rawSnippet !== task.notes && (
                  <p className="text-[11px] text-slate-500 italic border-t border-slate-200 pt-1">
                    Pesan asli: &ldquo;{task.rawSnippet}&rdquo;
                  </p>
                )}
                {task.taskUrl && (
                  <a
                    href={task.taskUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 pt-0.5"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Buka tautan tugas LMS</span>
                  </a>
                )}
              </div>
            )}

            {/* Baris aksi / konfirmasi hapus di dalam halaman (Error Prevention tanpa confirm()) */}
            {!confirmingDelete ? (
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(task)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Ubah</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Hapus</span>
                </button>
              </div>
            ) : (
              <div className="mt-2.5 p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-rose-900">Hapus tugas ini dari radar?</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(task.id)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                  >
                    Ya, Hapus
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
