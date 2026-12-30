import React from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarSync,
  CheckCircle2,
  Database,
  Flame,
  Info,
  Link2,
  MessageSquareText,
  Radar,
  RefreshCw,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import type { LmsConnection, SyncMeta } from '../types';
import { formatSyncStatusTime } from '../utils/dateUtils';

export type SidebarFilterTab = 'semua' | 'mendesak' | 'celoe' | 'whatsapp' | 'selesai';
export type DesktopViewMode = 'radar' | 'ics_workspace';

interface DesktopSidebarProps {
  desktopView: DesktopViewMode;
  filterTab: SidebarFilterTab;
  counts: {
    active: number;
    urgent: number;
    overdue: number;
    completed: number;
    celoe: number;
    whatsapp: number;
  };
  syncMeta: SyncMeta;
  lmsConnection: LmsConnection | null;
  isSyncingLms: boolean;
  storageError: string | null;
  now: Date;
  onSelectFilter: (tab: SidebarFilterTab) => void;
  onSelectWorkspace: (view: DesktopViewMode) => void;
  onOpenLmsModal: () => void;
  onTriggerLmsSync: () => void;
  onOpenHciInfo: () => void;
  onOpenDataModal: () => void;
}

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  desktopView,
  filterTab,
  counts,
  syncMeta,
  lmsConnection,
  isSyncingLms,
  storageError,
  now,
  onSelectFilter,
  onSelectWorkspace,
  onOpenLmsModal,
  onTriggerLmsSync,
  onOpenHciInfo,
  onOpenDataModal,
}) => {
  const totalAll = counts.active + counts.completed;
  const progressPct = totalAll > 0 ? Math.round((counts.completed / totalAll) * 100) : 0;

  const navItems: {
    id: SidebarFilterTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'semua',
      label: 'Semua Tugas Aktif',
      count: counts.active,
      icon: <Radar className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'mendesak',
      label: 'Mendesak (≤72 jam)',
      count: counts.overdue + counts.urgent,
      icon: <Flame className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'celoe',
      label: 'Sumber CeLOE (.ics)',
      count: counts.celoe,
      icon: <Calendar className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'whatsapp',
      label: 'Sumber Pesan WA',
      count: counts.whatsapp,
      icon: <MessageSquareText className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'selesai',
      label: 'Riwayat Selesai',
      count: counts.completed,
      icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <aside className="hidden md:flex flex-col shrink-0 bg-slate-900 text-white w-[76px] xl:w-[272px] min-h-screen sticky top-0 h-screen border-r border-slate-800 transition-all">
      {/* Brand Header */}
      <div className="px-3 xl:px-5 pt-5 pb-4 flex items-center justify-center xl:justify-start gap-2.5 border-b border-slate-800/80">
        <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center shrink-0">
          <Radar className="w-5 h-5 text-sky-300" />
        </div>
        <div className="hidden xl:block min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[15px] font-bold tracking-tight truncate">DeadlineRadar</span>
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Aktif
            </span>
          </div>
          <p className="text-[11px] text-slate-400 truncate">CeLOE (.ics) + WhatsApp</p>
        </div>
      </div>

      {/* Navigation */}
      <div className="px-2.5 xl:px-4 py-4 space-y-1.5 flex-1 min-h-0 overflow-y-auto thin-scrollbar">
        <div className="hidden xl:block px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Navigasi Radar
        </div>

        {navItems.map((item) => {
          const isActive = desktopView === 'radar' && filterTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectWorkspace('radar');
                onSelectFilter(item.id);
              }}
              title={item.label}
              className={`w-full flex items-center justify-center xl:justify-between gap-2 px-2.5 xl:px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-xs font-semibold'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {item.icon}
                <span className="hidden xl:inline truncate">{item.label}</span>
              </span>
              <span
                className={`hidden xl:inline-flex text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  isActive ? 'bg-indigo-800 text-indigo-100' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}

        {/* Dedicated Full-Screen Workspace & Integrasi LMS */}
        <div className="pt-2 mt-2 border-t border-slate-800/80 space-y-1">
          <div className="hidden xl:block px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Integrasi &amp; Sinkronisasi
          </div>
          <button
            type="button"
            onClick={onOpenLmsModal}
            title="Integrasi & Login LMS Otomatis"
            className={`w-full flex items-center justify-center xl:justify-between gap-2 px-2.5 xl:px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
              lmsConnection?.connected
                ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30 hover:bg-emerald-500/25'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Link2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span className="hidden xl:inline truncate">
                {lmsConnection?.connected ? 'LMS Terhubung' : 'Login & Integrasi LMS'}
              </span>
            </span>
            {lmsConnection?.connected && (
              <span className="hidden xl:inline-flex w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            )}
          </button>

          {lmsConnection?.connected && (
            <button
              type="button"
              disabled={isSyncingLms}
              onClick={onTriggerLmsSync}
              title="Sinkronkan Tugas LMS Sekarang"
              className="w-full flex items-center justify-center xl:justify-start gap-2.5 px-2.5 xl:px-3 py-2 rounded-xl text-xs font-medium text-sky-300 hover:bg-slate-800 hover:text-white disabled:opacity-60 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 shrink-0 ${isSyncingLms ? 'animate-spin' : ''}`} />
              <span className="hidden xl:inline truncate">
                {isSyncingLms ? 'Menyinkronkan...' : 'Sync LMS Sekarang'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onSelectWorkspace('ics_workspace')}
            title="Impor Kalender CeLOE (.ics / URL)"
            className={`w-full flex items-center justify-center xl:justify-start gap-2.5 px-2.5 xl:px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
              desktopView === 'ics_workspace'
                ? 'bg-sky-600 text-white font-semibold'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span className="hidden xl:inline truncate">Impor File CeLOE (.ics)</span>
          </button>
        </div>

        {/* Status Sistem Live Card (Desktop xl+) */}
        <div className="hidden xl:block mt-4 rounded-2xl bg-slate-800/90 border border-slate-700/80 p-3.5 space-y-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Status Sistem Live
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-xl bg-slate-900/70 p-2">
              <div className="text-[10px] text-slate-400">Terlewat</div>
              <div
                className={`text-sm font-bold ${
                  counts.overdue > 0 ? 'text-rose-300' : 'text-slate-100'
                }`}
              >
                {counts.overdue}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/70 p-2">
              <div className="text-[10px] text-slate-400">Mendesak</div>
              <div
                className={`text-sm font-bold ${
                  counts.urgent > 0 ? 'text-amber-300' : 'text-slate-100'
                }`}
              >
                {counts.urgent}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/70 p-2">
              <div className="text-[10px] text-slate-400">Selesai</div>
              <div className="text-sm font-bold text-emerald-300">
                {counts.completed}/{totalAll}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
              <span>Progres radar</span>
              <span className="font-bold text-white">{progressPct}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-700/70 space-y-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => onSelectWorkspace('ics_workspace')}
              className="flex items-center gap-1.5 text-slate-300 hover:text-white cursor-pointer w-full text-left"
            >
              <CalendarSync className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">
                CeLOE:{' '}
                <strong className="text-slate-100 font-medium">
                  {syncMeta.lastCeloeImportAt
                    ? formatSyncStatusTime(syncMeta.lastCeloeImportAt, now)
                    : 'Belum diimpor'}
                </strong>
              </span>
            </button>

            {storageError ? (
              <div className="flex items-center gap-1.5 text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Mode sementara</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-emerald-300">
                <Database className="w-3.5 h-3.5 shrink-0" />
                <span>localStorage aktif</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer Utilities */}
      <div className="p-2.5 xl:p-4 border-t border-slate-800 space-y-2">
        <button
          type="button"
          onClick={onOpenHciInfo}
          title="Landasan HCI (n=7)"
          className="w-full flex items-center justify-center xl:justify-start gap-2.5 px-2.5 xl:px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-colors cursor-pointer"
        >
          <Info className="w-4 h-4 text-sky-300 shrink-0" />
          <span className="hidden xl:inline">Landasan HCI (n=7)</span>
        </button>
        <button
          type="button"
          onClick={onOpenDataModal}
          title="Ringkasan & Kelola Data"
          className="w-full flex items-center justify-center xl:justify-start gap-2.5 px-2.5 xl:px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4 text-slate-300 shrink-0" />
          <span className="hidden xl:inline">Ringkasan &amp; Kelola Data</span>
        </button>
      </div>
    </aside>
  );
};
