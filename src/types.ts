export type TaskSource = 'celoe' | 'whatsapp' | 'manual';

export type ConfidenceLevel = 'tinggi' | 'sedang' | 'perlu_cek';

export type UrgencyTier = 'terlewat' | 'kritis' | 'segera' | 'aman' | 'selesai';

export interface DeadlineTask {
  id: string;
  title: string;
  course: string;
  dueAt: string; // ISO string (local time preserved cleanly)
  source: TaskSource;
  notes?: string;
  rawSnippet?: string;
  externalUid?: string; // UID dari file .ics untuk cegah duplikat impor ulang
  taskUrl?: string; // URL tugas dari field URL di VEVENT .ics jika ada
  confidence?: ConfidenceLevel;
  completed: boolean;
  completedAt?: string;
  createdAt: string;
}

export interface SyncMeta {
  lastCeloeImportAt: string | null;
  lastCeloeFileName: string | null;
  savedCeloeUrl: string | null;
  lastSavedAt: string | null;
}

export interface WhatsAppExtractionResult {
  title: string;
  course: string;
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // HH:mm
  notes: string;
  confidence: ConfidenceLevel;
  matchedDateText: string | null;
  matchedTimeText: string | null;
  matchedCourseText: string | null;
  warnings: string[];
  rawText: string;
}

export interface IcsParseResult {
  tasks: Omit<DeadlineTask, 'id' | 'completed' | 'createdAt'>[];
  skippedCount: number;
  errorMessage: string | null;
}

export interface ToastItem {
  id: string;
  type: 'sukses' | 'info' | 'peringatan' | 'galat';
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

export type LmsAuthMode = 'credentials' | 'token' | 'ics_url' | 'demo';

export interface LmsConnection {
  connected: boolean;
  mode: LmsAuthMode;
  baseUrl: string;
  siteName: string;
  userFullName: string;
  username?: string;
  userid?: number;
  token?: string;
  icsFeedUrl?: string;
  autoSyncEnabled: boolean;
  syncIntervalMinutes: 5 | 15 | 30;
  connectedAt: string;
  lastSyncAt: string | null;
  lastSyncStatus: 'idle' | 'syncing' | 'ok' | 'error';
  lastSyncMessage?: string | null;
  lastSyncedCount?: number;
}
