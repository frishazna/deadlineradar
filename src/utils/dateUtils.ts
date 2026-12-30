import type { UrgencyTier } from '../types';

const BULAN_PENDEK = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const HARI_PENDEK = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toLocalDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toLocalTimeInput(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function combineDateTimeToIso(dateStr: string, timeStr: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const safeTime = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : '23:59';
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = safeTime.split(':').map(Number);
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function getUrgencyTier(
  dueAtIso: string,
  completed: boolean,
  now: Date = new Date()
): UrgencyTier {
  if (completed) return 'selesai';
  const dueMs = new Date(dueAtIso).getTime();
  if (Number.isNaN(dueMs)) return 'aman';
  const diffMs = dueMs - now.getTime();
  if (diffMs < 0) return 'terlewat';
  if (diffMs <= 24 * 60 * 60 * 1000) return 'kritis';
  if (diffMs <= 72 * 60 * 60 * 1000) return 'segera';
  return 'aman';
}

export function formatTimeHHMM(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatReadableDate(date: Date): string {
  return `${HARI_PENDEK[date.getDay()]}, ${date.getDate()} ${BULAN_PENDEK[date.getMonth()]}`;
}

export function formatRelativeDeadline(
  dueAtIso: string,
  now: Date = new Date()
): { dayLabel: string; countdownLabel: string } {
  const due = new Date(dueAtIso);
  if (Number.isNaN(due.getTime())) {
    return { dayLabel: 'Tanggal tidak valid', countdownLabel: '-' };
  }

  const timeText = formatTimeHHMM(due);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);

  let dayLabel = `${formatReadableDate(due)}, ${timeText}`;
  if (isSameLocalDay(due, today)) {
    dayLabel = `Hari ini, ${timeText}`;
  } else if (isSameLocalDay(due, tomorrow)) {
    dayLabel = `Besok, ${timeText}`;
  }

  const diffMs = due.getTime() - now.getTime();
  const absMins = Math.round(Math.abs(diffMs) / 60000);

  if (diffMs < 0) {
    if (absMins < 60) {
      return { dayLabel, countdownLabel: `Terlewat ${Math.max(1, absMins)} mnt lalu` };
    }
    const absHours = Math.floor(absMins / 60);
    if (absHours < 24) {
      return { dayLabel, countdownLabel: `Terlewat ${absHours} jam lalu` };
    }
    const absDays = Math.floor(absHours / 24);
    return { dayLabel, countdownLabel: `Terlewat ${absDays} hari lalu` };
  }

  if (absMins < 60) {
    return { dayLabel, countdownLabel: `${Math.max(1, absMins)} menit lagi` };
  }
  const hours = Math.floor(absMins / 60);
  if (hours < 24) {
    const remMins = absMins % 60;
    return {
      dayLabel,
      countdownLabel: remMins > 0 ? `${hours} jam ${remMins} mnt lagi` : `${hours} jam lagi`,
    };
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return {
    dayLabel,
    countdownLabel: remHours > 0 ? `${days} hari ${remHours} jam lagi` : `${days} hari lagi`,
  };
}

export function formatSyncStatusTime(iso: string | null, now: Date = new Date()): string {
  if (!iso) return 'Belum pernah';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Belum pernah';
  const diffSec = Math.floor((now.getTime() - dt.getTime()) / 1000);
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  if (isSameLocalDay(dt, now)) return `Hari ini ${formatTimeHHMM(dt)}`;
  return `${formatReadableDate(dt)} ${formatTimeHHMM(dt)}`;
}
