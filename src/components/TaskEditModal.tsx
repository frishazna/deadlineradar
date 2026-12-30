import React, { useMemo, useState } from 'react';
import { AlertTriangle, Save, X } from 'lucide-react';
import type { DeadlineTask } from '../types';
import {
  type CourseAliasMap,
  extractCourseCodeKey,
  resolveCourseDisplay,
} from '../utils/courseCatalog';
import {
  combineDateTimeToIso,
  toLocalDateInput,
  toLocalTimeInput,
} from '../utils/dateUtils';
import { findExactTitleConflict } from '../utils/lmsSync';

interface TaskEditModalProps {
  task: DeadlineTask;
  existingTasks?: DeadlineTask[];
  customCourseMap?: CourseAliasMap;
  onClose: () => void;
  onSave: (
    updated: DeadlineTask,
    courseAliasUpdate?: { codeKey: string; courseName: string }
  ) => void;
}

export const TaskEditModal: React.FC<TaskEditModalProps> = ({
  task,
  existingTasks = [],
  customCourseMap = {},
  onClose,
  onSave,
}) => {
  const initialDate = new Date(task.dueAt);
  const validInitial = !Number.isNaN(initialDate.getTime()) ? initialDate : new Date();

  const [title, setTitle] = useState(task.title);
  const [course, setCourse] = useState(task.course);
  const [courseAlias, setCourseAlias] = useState(
    () => resolveCourseDisplay(task.course, customCourseMap).courseName ?? ''
  );
  const [dateStr, setDateStr] = useState(toLocalDateInput(validInitial));
  const [timeStr, setTimeStr] = useState(toLocalTimeInput(validInitial));
  const [notes, setNotes] = useState(task.notes ?? '');

  const activeCodeKey = extractCourseCodeKey(course);
  const titleConflict = useMemo(
    () => findExactTitleConflict(existingTasks, title, task.id),
    [existingTasks, title, task.id]
  );

  const handleCourseChange = (nextCourse: string) => {
    setCourse(nextCourse);
    const nextCodeKey = extractCourseCodeKey(nextCourse);
    if (nextCodeKey) {
      const resolved = resolveCourseDisplay(nextCourse, customCourseMap);
      setCourseAlias(resolved.courseName ?? '');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const iso = combineDateTimeToIso(dateStr, timeStr);
    if (!title.trim() || !iso || titleConflict) return;

    const aliasUpdate =
      activeCodeKey && courseAlias.trim()
        ? { codeKey: activeCodeKey, courseName: courseAlias.trim() }
        : undefined;

    onSave(
      {
        ...task,
        title: title.trim(),
        course: course.trim() || 'Umum',
        dueAt: iso,
        notes: notes.trim() || undefined,
        confidence: 'tinggi',
      },
      aliasUpdate
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ubah Tugas"
    >
      <div className="w-full max-w-[500px] max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between shrink-0">
          <h2 className="text-base font-bold text-slate-900">Ubah Detail Tugas</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 overflow-y-auto thin-scrollbar flex-1 min-h-0">
          <div>
            <label htmlFor="edit-title" className="block text-xs font-semibold text-slate-700 mb-1">
              Judul Tugas <span className="text-rose-500">*</span>
            </label>
            <input
              id="edit-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="edit-course" className="block text-xs font-semibold text-slate-700 mb-1">
              Mata Kuliah / Kode Kelas
            </label>
            <input
              id="edit-course"
              type="text"
              value={course}
              onChange={(e) => handleCourseChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {activeCodeKey && (
            <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
              <label
                htmlFor="edit-course-alias"
                className="block text-xs font-semibold text-indigo-950"
              >
                Nama Mata Kuliah untuk Kode <code>{activeCodeKey}</code>
              </label>
              <input
                id="edit-course-alias"
                type="text"
                value={courseAlias}
                onChange={(e) => setCourseAlias(e.target.value)}
                placeholder="Mis. Statistika Industri"
                className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <p className="text-[11px] text-indigo-900/80">
                Ditampilkan di samping kode pada semua tugas berkode <strong>{activeCodeKey}</strong>.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="edit-date" className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal <span className="text-rose-500">*</span>
              </label>
              <input
                id="edit-date"
                type="date"
                required
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="edit-time" className="block text-xs font-semibold text-slate-700 mb-1">
                Jam
              </label>
              <input
                id="edit-time"
                type="time"
                value={timeStr}
                onChange={(e) => setTimeStr(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Catatan
            </label>
            <textarea
              id="edit-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {titleConflict && (
            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-[11px] text-rose-900">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              <span>
                Jadwal dengan nama <strong>{titleConflict.title}</strong> sudah ada di radar.
                Gunakan nama lain agar tidak duplikat.
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-2xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!title.trim() || !dateStr || Boolean(titleConflict)}
              className="flex-1 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
