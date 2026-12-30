import React from 'react';
import { AlertCircle, CheckCircle2, Info, RotateCcw, X } from 'lucide-react';
import type { ToastItem } from '../types';

interface ToastBarProps {
  toast: ToastItem | null;
  onDismiss: () => void;
}

export const ToastBar: React.FC<ToastBarProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  const styleMap: Record<ToastItem['type'], string> = {
    sukses: 'bg-slate-900 text-white border-emerald-500/50',
    info: 'bg-slate-900 text-white border-sky-500/50',
    peringatan: 'bg-amber-950 text-amber-50 border-amber-500/60',
    galat: 'bg-rose-950 text-rose-50 border-rose-500/60',
  };

  const IconMap = {
    sukses: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />,
    info: <Info className="w-4 h-4 text-sky-400 shrink-0" />,
    peringatan: <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />,
    galat: <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />,
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 md:left-auto md:right-6 md:translate-x-0 z-40 w-[calc(100%-24px)] max-w-[440px] pointer-events-auto"
    >
      <div
        className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl border shadow-xl text-xs ${styleMap[toast.type]}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {IconMap[toast.type]}
          <span className="leading-snug">{toast.message}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                toast.onUndo?.();
                onDismiss();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 font-semibold text-sky-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{toast.undoLabel ?? 'Urungkan'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
