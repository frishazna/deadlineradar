import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { DeadlineTask, LmsConnection, SyncMeta } from '../types';
import type { CourseAliasMap } from '../utils/courseCatalog';
import { QuickAddPanel, type AddSheetTab } from './QuickAddPanel';

export type { AddSheetTab };

interface QuickAddSheetProps {
  initialTab: AddSheetTab;
  existingTasks: DeadlineTask[];
  knownCourses: string[];
  customCourseMap?: CourseAliasMap;
  syncMeta?: SyncMeta;
  lmsConnection?: LmsConnection | null;
  now?: Date;
  onClose: () => void;
  onAddSingleTask: (task: Omit<DeadlineTask, 'id' | 'completed' | 'createdAt'>) => void;
  onImportIcsTasks: (
    tasks: Omit<DeadlineTask, 'id' | 'completed' | 'createdAt'>[],
    fileName: string
  ) => void;
  onSaveCeloeUrl?: (url: string | null) => void;
  onConnectLmsUrl?: (url: string) => void;
}

export const QuickAddSheet: React.FC<QuickAddSheetProps> = ({
  initialTab,
  existingTasks,
  knownCourses,
  customCourseMap,
  syncMeta,
  lmsConnection,
  now,
  onClose,
  onAddSingleTask,
  onImportIcsTasks,
  onSaveCeloeUrl,
  onConnectLmsUrl,
}) => {
  const [activeTab, setActiveTab] = useState<AddSheetTab>(initialTab);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tambah Deadline Tugas"
    >
      <div className="w-full max-w-[500px] max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Tambah ke Radar</h2>
            <p className="text-[11px] text-slate-500">
              Pilih cara tercepat: tempel pesan WA atau impor .ics CeLOE
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup panel tambah"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 pb-6 pt-3 overflow-y-auto thin-scrollbar flex-1 min-h-0">
          <QuickAddPanel
            activeTab={activeTab}
            onTabChange={setActiveTab}
            variant="sheet"
            existingTasks={existingTasks}
            knownCourses={knownCourses}
            customCourseMap={customCourseMap}
            syncMeta={syncMeta}
            lmsConnection={lmsConnection}
            now={now}
            onAddSingleTask={onAddSingleTask}
            onImportIcsTasks={onImportIcsTasks}
            onSaveCeloeUrl={onSaveCeloeUrl}
            onConnectLmsUrl={onConnectLmsUrl}
            onDone={onClose}
          />
        </div>
      </div>
    </div>
  );
};
