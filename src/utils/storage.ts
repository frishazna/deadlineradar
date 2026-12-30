import type { DeadlineTask, LmsConnection, SyncMeta } from '../types';
import type { CourseAliasMap } from './courseCatalog';

const TASKS_STORAGE_KEY = 'deadlineradar_tasks_v1';
const META_STORAGE_KEY = 'deadlineradar_meta_v1';
const COURSE_MAP_STORAGE_KEY = 'deadlineradar_course_map_v1';
const LMS_CONNECTION_STORAGE_KEY = 'deadlineradar_lms_conn_v1';

const DEFAULT_META: SyncMeta = {
  lastCeloeImportAt: null,
  lastCeloeFileName: null,
  savedCeloeUrl: null,
  lastSavedAt: null,
};

export function isValidTaskShape(item: unknown): item is DeadlineTask {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.title === 'string' &&
    typeof obj.course === 'string' &&
    typeof obj.dueAt === 'string' &&
    (obj.source === 'celoe' || obj.source === 'whatsapp' || obj.source === 'manual') &&
    typeof obj.completed === 'boolean' &&
    typeof obj.createdAt === 'string'
  );
}

export function parseBackupJson(rawText: string): {
  tasks: DeadlineTask[];
  error: string | null;
} {
  try {
    const parsed: unknown = JSON.parse(rawText);
    const candidateArray = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { tasks?: unknown }).tasks)
        ? (parsed as { tasks: unknown[] }).tasks
        : null;

    if (!candidateArray) {
      return {
        tasks: [],
        error: 'Format file JSON tidak dikenali. Gunakan file cadangan yang diekspor dari DeadlineRadar.',
      };
    }

    const valid = candidateArray.filter(isValidTaskShape);
    if (valid.length === 0 && candidateArray.length > 0) {
      return {
        tasks: [],
        error: 'Isi file JSON tidak memuat struktur tugas DeadlineRadar yang valid.',
      };
    }

    return { tasks: valid, error: null };
  } catch {
    return {
      tasks: [],
      error: 'File JSON rusak atau tidak dapat dibaca.',
    };
  }
}

export function loadTasksFromStorage(): { tasks: DeadlineTask[]; storageError: string | null } {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { tasks: [], storageError: null };
    }
    const raw = window.localStorage.getItem(TASKS_STORAGE_KEY);
    if (!raw) {
      return { tasks: [], storageError: null };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { tasks: [], storageError: 'Format data lokal tidak valid; memulai dengan daftar kosong.' };
    }
    const valid = parsed.filter(isValidTaskShape);
    return { tasks: valid, storageError: null };
  } catch {
    return {
      tasks: [],
      storageError: 'Gagal membaca penyimpanan lokal browser. Aplikasi tetap berjalan sementara.',
    };
  }
}

export function saveTasksToStorage(tasks: DeadlineTask[]): { ok: boolean; error: string | null } {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ok: false, error: 'Penyimpanan lokal tidak tersedia.' };
    }
    window.localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
    return { ok: true, error: null };
  } catch {
    return {
      ok: false,
      error: 'Gagal menyimpan ke localStorage (memori browser penuh atau diblokir).',
    };
  }
}

export function loadSyncMetaFromStorage(): SyncMeta {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_META };
    }
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_META };
    const parsed = JSON.parse(raw) as Partial<SyncMeta>;
    return {
      lastCeloeImportAt: typeof parsed.lastCeloeImportAt === 'string' ? parsed.lastCeloeImportAt : null,
      lastCeloeFileName: typeof parsed.lastCeloeFileName === 'string' ? parsed.lastCeloeFileName : null,
      savedCeloeUrl: typeof parsed.savedCeloeUrl === 'string' ? parsed.savedCeloeUrl : null,
      lastSavedAt: typeof parsed.lastSavedAt === 'string' ? parsed.lastSavedAt : null,
    };
  } catch {
    return { ...DEFAULT_META };
  }
}

export function saveSyncMetaToStorage(meta: SyncMeta): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
    return true;
  } catch {
    return false;
  }
}

export function loadCourseMapFromStorage(): CourseAliasMap {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return {};
    }
    const raw = window.localStorage.getItem(COURSE_MAP_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: CourseAliasMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        result[k.toUpperCase()] = v.trim();
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveCourseMapToStorage(courseMap: CourseAliasMap): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.setItem(COURSE_MAP_STORAGE_KEY, JSON.stringify(courseMap));
    return true;
  } catch {
    return false;
  }
}

export function loadLmsConnectionFromStorage(): LmsConnection | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(LMS_CONNECTION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LmsConnection>;
    if (!parsed || typeof parsed !== 'object' || !parsed.connected) return null;
    if (
      parsed.mode !== 'credentials' &&
      parsed.mode !== 'token' &&
      parsed.mode !== 'ics_url' &&
      parsed.mode !== 'demo'
    ) {
      return null;
    }
    return {
      connected: true,
      mode: parsed.mode,
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : 'https://lms.telkomuniversity.ac.id',
      siteName: typeof parsed.siteName === 'string' ? parsed.siteName : 'CeLOE LMS',
      userFullName: typeof parsed.userFullName === 'string' ? parsed.userFullName : 'Mahasiswa',
      username: typeof parsed.username === 'string' ? parsed.username : undefined,
      userid: typeof parsed.userid === 'number' ? parsed.userid : undefined,
      token: typeof parsed.token === 'string' ? parsed.token : undefined,
      icsFeedUrl: typeof parsed.icsFeedUrl === 'string' ? parsed.icsFeedUrl : undefined,
      autoSyncEnabled: typeof parsed.autoSyncEnabled === 'boolean' ? parsed.autoSyncEnabled : true,
      syncIntervalMinutes:
        parsed.syncIntervalMinutes === 5 ||
        parsed.syncIntervalMinutes === 15 ||
        parsed.syncIntervalMinutes === 30
          ? parsed.syncIntervalMinutes
          : 15,
      connectedAt:
        typeof parsed.connectedAt === 'string' ? parsed.connectedAt : new Date().toISOString(),
      lastSyncAt: typeof parsed.lastSyncAt === 'string' ? parsed.lastSyncAt : null,
      lastSyncStatus:
        parsed.lastSyncStatus === 'ok' ||
        parsed.lastSyncStatus === 'error' ||
        parsed.lastSyncStatus === 'idle'
          ? parsed.lastSyncStatus
          : 'idle',
      lastSyncMessage:
        typeof parsed.lastSyncMessage === 'string' ? parsed.lastSyncMessage : null,
      lastSyncedCount:
        typeof parsed.lastSyncedCount === 'number' ? parsed.lastSyncedCount : undefined,
    };
  } catch {
    return null;
  }
}

export function saveLmsConnectionToStorage(conn: LmsConnection | null): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    if (!conn) {
      window.localStorage.removeItem(LMS_CONNECTION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(LMS_CONNECTION_STORAGE_KEY, JSON.stringify(conn));
    }
    return true;
  } catch {
    return false;
  }
}

export function createDemoTasks(now: Date = new Date()): DeadlineTask[] {
  const atHourOffset = (hours: number, hourOfDay?: number, min = 59) => {
    const dt = new Date(now.getTime() + hours * 3600 * 1000);
    if (hourOfDay !== undefined) {
      dt.setHours(hourOfDay, min, 0, 0);
    }
    return dt.toISOString();
  };

  const baseMs = now.getTime();
  const createdAtOffset = (secOffset: number) => new Date(baseMs - secOffset * 1000).toISOString();

  return [
    {
      id: 'demo-imk-1',
      title: 'Prototype High-Fidelity DeadlineRadar',
      course: 'Perancangan Interaksi',
      dueAt: atHourOffset(5),
      source: 'celoe',
      notes: 'Pastikan prinsip Visibility of System Status & Error Prevention terlihat jelas.',
      externalUid: 'demo-celoe-imk-1',
      confidence: 'tinggi',
      completed: false,
      createdAt: createdAtOffset(30),
    },
    {
      id: 'demo-wa-2',
      title: 'Kuis Teori Graf & Tree',
      course: 'Matematika Diskrit',
      dueAt: atHourOffset(28, 13, 0),
      source: 'whatsapp',
      notes: 'Dari pesan WA grup kelas: "Besok kuis Matdis jam 13.00 di kelas, open 1 lembar catatan".',
      rawSnippet: 'Besok kuis Matdis jam 13.00 di kelas, open 1 lembar catatan',
      confidence: 'tinggi',
      completed: false,
      createdAt: createdAtOffset(10),
    },
    {
      id: 'demo-celoe-3',
      title: 'Laporan Praktikum Modul 6 - Polymorphism',
      course: 'Pemrograman Berorientasi Objek',
      dueAt: atHourOffset(62, 23, 59),
      source: 'celoe',
      notes: 'Upload source code dan screenshot hasil run ke CeLOE.',
      externalUid: 'demo-celoe-pbo-6',
      confidence: 'tinggi',
      completed: false,
      createdAt: createdAtOffset(20),
    },
    {
      id: 'demo-celoe-4',
      title: 'Review Jurnal Usability Testing',
      course: 'Perancangan Interaksi',
      dueAt: atHourOffset(-12),
      source: 'celoe',
      notes: 'Sudah dikumpulkan kemarin sore.',
      externalUid: 'demo-celoe-imk-0',
      confidence: 'tinggi',
      completed: true,
      completedAt: atHourOffset(-14),
      createdAt: createdAtOffset(40),
    },
  ];
}
