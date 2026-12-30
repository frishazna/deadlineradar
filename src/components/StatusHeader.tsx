import React from 'react';
import {
  AlertTriangle,
  CalendarSync,
  CheckCircle2,
  Database,
  Info,
  Link2,
  Radar,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import type { LmsConnection, SyncMeta } from '../types';
import { formatSyncStatusTime } from '../utils/dateUtils';

interface StatusHeaderProps {
  totalActive: number;
  urgentCount: number;
  overdueCount: number;
  completedCount: number;
  syncMeta: SyncMeta;
  lmsConnection: LmsConnection | null;
  isSyncingLms: boolean;
  storageError: string | null;
  now: Date;
  onOpenHciInfo: () => void;
  onOpenDataModal: () => void;
  onQuickOpenIcs: () => void;
  onOpenLmsModal: () => void;
  onTriggerLmsSync: () => void;
}

export const StatusHeader: React.FC<StatusHeaderProps> = ({
  totalActive,
  urgentCount,
  overdueCount,
  completedCount,
  syncMeta,
  lmsConnection,
  isSyncingLms,
  storageError,
  now,
  onOpenHciInfo,
  onOpenDataModal,
  onQuickOpenIcs,
  onOpenLmsModal,
  onTriggerLmsSync,
}) => {
  const totalAll = totalActive + completedCount;
  const progressPct = totalAll > 0 ? Math.round((completedCount / totalAll) * 100) : 0;

  return (
    <header className="bg-slate-900 text-white px-4 pt-4 pb-4 rounded-b-3xl shadow-md">
      {/* Baris atas: Identitas & Aksi utilitas */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center shrink-0">
            <Radar className="w-5 h-5 text-sky-300" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-base font-bold tracking-tight truncate">DeadlineRadar</h1>
              <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Aktif
              </span>
            </div>
            <p className="text-[11px] text-slate-300 truncate">
              CeLOE (.ics) + Pesan WhatsApp dalam 1 radar
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenHciInfo}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-colors cursor-pointer"
            title="Lihat penerapan prinsip HCI"
          >
            <Info className="w-3.5 h-3.5 text-sky-300" />
            <span>HCI</span>
          </button>
          <button
            type="button"
            onClick={onOpenDataModal}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
            aria-label="Pengaturan & Ringkasan Data"
            title="Bagikan ringkasan atau kelola data"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Kartu Ringkasan Status Sistem (Visibility of System Status) */}
      <div className="mt-3.5 grid grid-cols-3 gap-2">
        <div
          className={`rounded-2xl p-2.5 border ${
            overdueCount > 0
              ? 'bg-rose-500/15 border-rose-400/40'
              : 'bg-slate-800/80 border-slate-700/80'
          }`}
        >
          <div className="text-[11px] text-slate-300">Terlewat</div>
          <div className="mt-0.5 flex items-baseline gap-1">
            <span
              className={`text-lg font-bold ${
                overdueCount > 0 ? 'text-rose-300' : 'text-slate-100'
              }`}
            >
              {overdueCount}
            </span>
            <span className="text-[10px] text-slate-400">tugas</span>
          </div>
        </div>

        <div
          className={`rounded-2xl p-2.5 border ${
            urgentCount > 0
              ? 'bg-amber-500/15 border-amber-400/40'
              : 'bg-slate-800/80 border-slate-700/80'
          }`}
        >
          <div className="text-[11px] text-slate-300">Mendesak</div>
          <div className="mt-0.5 flex items-baseline gap-1">
            <span
              className={`text-lg font-bold ${
                urgentCount > 0 ? 'text-amber-300' : 'text-slate-100'
              }`}
            >
              {urgentCount}
            </span>
            <span className="text-[10px] text-slate-400">&le;72 jam</span>
          </div>
        </div>

        <div className="rounded-2xl p-2.5 bg-slate-800/80 border border-slate-700/80">
          <div className="text-[11px] text-slate-300">Selesai</div>
          <div className="mt-0.5 flex items-baseline gap-1">
            <span className="text-lg font-bold text-emerald-300">{completedCount}</span>
            <span className="text-[10px] text-slate-400">/{totalAll}</span>
          </div>
        </div>
      </div>

      {/* Progress Bar Penyelesaian */}
      {totalAll > 0 && (
        <div className="mt-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
            <span>Progres radar saat ini</span>
            <span className="font-semibold text-slate-100">{progressPct}% tuntas</span>
          </div>
          <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Status Sinkronisasi CeLOE, Integrasi LMS & Penyimpanan Lokal */}
      <div className="mt-3 pt-2.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenLmsModal}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border transition-colors cursor-pointer ${
              lmsConnection?.connected
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                : 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200 hover:bg-indigo-500/30'
            }`}
          >
            <Link2 className="w-3 h-3 shrink-0" />
            <span>{lmsConnection?.connected ? 'LMS Terhubung' : 'Login LMS'}</span>
          </button>

          {lmsConnection?.connected ? (
            <button
              type="button"
              disabled={isSyncingLms}
              onClick={onTriggerLmsSync}
              className="inline-flex items-center gap-1 text-sky-300 hover:text-white cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncingLms ? 'animate-spin' : ''}`} />
              <span>{isSyncingLms ? 'Sync...' : 'Sync'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onQuickOpenIcs}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <CalendarSync className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>
                CeLOE:{' '}
                <strong className="font-medium text-slate-100">
                  {syncMeta.lastCeloeImportAt
                    ? formatSyncStatusTime(syncMeta.lastCeloeImportAt, now)
                    : 'Belum diimpor'}
                </strong>
              </span>
            </button>
          )}
        </div>

        {storageError ? (
          <span className="inline-flex items-center gap-1 text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Mode sementara</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-slate-300">
            <Database className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              Tersimpan
              {syncMeta.lastSavedAt ? ` (${formatSyncStatusTime(syncMeta.lastSavedAt, now)})` : ''}
            </span>
            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
          </span>
        )}
      </div>
    </header>
  );
};
