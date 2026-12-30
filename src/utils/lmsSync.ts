import type { DeadlineTask, LmsConnection } from '../types';
import { type CourseAliasMap, extractCourseCodeKey } from './courseCatalog';
import { toLocalDateInput } from './dateUtils';
import { fetchIcsFromUrl, normalizeCalendarUrl, parseIcsContent } from './icsParser';

export function normalizeTitleKey(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}

function isSameCourseReference(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const keyA = extractCourseCodeKey(a);
  const keyB = extractCourseCodeKey(b);
  return Boolean(keyA && keyB && keyA === keyB);
}

/**
 * Mencocokkan tugas masuk (.ics / LMS sync) dengan tugas yang sudah ada di radar
 * berdasarkan UID eksternal atau judul yang sama (pada matkul yang sama / hari yang sama).
 */
export function findMatchingSyncedTask(
  existingTasks: DeadlineTask[],
  incoming: Pick<DeadlineTask, 'title' | 'course' | 'dueAt' | 'externalUid'>
): DeadlineTask | undefined {
  const incomingTitle = normalizeTitleKey(incoming.title);
  const incomingDateKey = toLocalDateInput(new Date(incoming.dueAt));

  return existingTasks.find((ex) => {
    if (incoming.externalUid && ex.externalUid && incoming.externalUid === ex.externalUid) {
      return true;
    }
    if (normalizeTitleKey(ex.title) !== incomingTitle) {
      return false;
    }
    if (isSameCourseReference(ex.course, incoming.course)) {
      return true;
    }
    return toLocalDateInput(new Date(ex.dueAt)) === incomingDateKey;
  });
}

/**
 * Memeriksa apakah sudah ada tugas aktif dengan nama/judul yang sama persis.
 */
export function findExactTitleConflict(
  existingTasks: DeadlineTask[],
  title: string,
  excludeTaskId?: string
): DeadlineTask | undefined {
  const targetKey = normalizeTitleKey(title);
  if (!targetKey) return undefined;
  return existingTasks.find(
    (t) => !t.completed && t.id !== excludeTaskId && normalizeTitleKey(t.title) === targetKey
  );
}

export type IncomingLmsTask = Omit<DeadlineTask, 'id' | 'completed' | 'createdAt'>;

export interface LmsSyncResult {
  ok: true;
  tasks: IncomingLmsTask[];
  courseMap: CourseAliasMap;
  siteInfo?: {
    sitename: string;
    fullname: string;
    username?: string;
    userid?: number;
  };
  syncedAt: string;
}

export interface LmsSyncError {
  ok: false;
  message: string;
  authExpired?: boolean;
}

function buildDemoLmsPayload(now: Date = new Date()): LmsSyncResult {
  const atHourOffset = (hours: number, hour = 23, min = 59) => {
    const dt = new Date(now.getTime() + hours * 3600 * 1000);
    dt.setHours(hour, min, 0, 0);
    return dt.toISOString();
  };

  const courseMap: CourseAliasMap = {
    BBK2AAB3: 'Analisis dan Perancangan Sistem Informasi',
    BBK2CAB3: 'Pemodelan Proses Bisnis',
    BBK2DAB3: 'Pengembangan Aplikasi Website',
    BBK2EAB3: 'Perancangan Interaksi',
    BBK2GAB3: 'Statistika Industri',
  };

  const tasks: IncomingLmsTask[] = [
    {
      title: 'Pengumpulan Prototype Final & Evaluasi Heuristik',
      course: 'BBK2EAB3-SS1SI-08-REG-02',
      dueAt: atHourOffset(16, 23, 59),
      source: 'celoe',
      notes: 'Disinkronkan otomatis dari CeLOE LMS. Unggah link Figma & laporan PDF.',
      externalUid: 'celoe-sync-bbk2eab3-final',
      taskUrl: 'https://lms.telkomuniversity.ac.id/mod/assign/view.php?id=102401',
      confidence: 'tinggi',
    },
    {
      title: 'Submission Tugas Besar — Diagram BPMN To-Be',
      course: 'BBK2CAB3-SS1SI-08-REG-02',
      dueAt: atHourOffset(36, 23, 59),
      source: 'celoe',
      notes: 'Disinkronkan otomatis dari CeLOE LMS. Format .bpm dan PDF.',
      externalUid: 'celoe-sync-bbk2cab3-tubes',
      taskUrl: 'https://lms.telkomuniversity.ac.id/mod/assign/view.php?id=102402',
      confidence: 'tinggi',
    },
    {
      title: 'PENGUMPULAN (PROJECT TUGAS BESAR)',
      course: 'BBK2GAB3-SS1SI-08-REG-02',
      dueAt: atHourOffset(48, 23, 59),
      source: 'celoe',
      notes: 'Disinkronkan otomatis dari CeLOE LMS. Laporan uji hipotesis & dataset.',
      externalUid: 'celoe-sync-bbk2gab3-project',
      taskUrl: 'https://lms.telkomuniversity.ac.id/mod/assign/view.php?id=102403',
      confidence: 'tinggi',
    },
    {
      title: 'Laporan Akhir Tugas Besar (SRS & Sequence Diagram)',
      course: 'BBK2AAB3-SS1SI-08-REG-02',
      dueAt: atHourOffset(144, 17, 0),
      source: 'celoe',
      notes: 'Disinkronkan otomatis dari CeLOE LMS.',
      externalUid: 'celoe-sync-bbk2aab3-srs',
      taskUrl: 'https://lms.telkomuniversity.ac.id/mod/assign/view.php?id=102404',
      confidence: 'tinggi',
    },
  ];

  return {
    ok: true,
    tasks,
    courseMap,
    siteInfo: {
      sitename: 'CeLOE Telkom University (Simulasi)',
      fullname: 'Mahasiswa S1 Sistem Informasi',
      username: 'mahasiswa.ss1si',
      userid: 10802,
    },
    syncedAt: new Date().toISOString(),
  };
}

export async function loginToLmsWithCredentials(params: {
  baseUrl: string;
  username: string;
  password: string;
}): Promise<
  | {
      ok: true;
      connection: LmsConnection;
      syncResult: LmsSyncResult;
    }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch('/api/lms/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        message:
          'Server proxy LMS (/api/lms/login) tidak tersedia pada mode hosting statis. Jalankan aplikasi melalui "npm run dev", "npm run preview", atau deploy ke Vercel.',
      };
    }

    const data = (await res.json()) as {
      ok?: boolean;
      baseUrl?: string;
      token?: string;
      message?: string;
      siteInfo?: {
        sitename?: string;
        fullname?: string;
        username?: string;
        userid?: number;
      };
    };

    if (!res.ok || !data.ok || !data.token || !data.baseUrl) {
      return {
        ok: false,
        message: data.message || 'Login ke LMS gagal. Periksa kembali URL, username, dan password.',
      };
    }

    const nowIso = new Date().toISOString();
    const baseConnection: LmsConnection = {
      connected: true,
      mode: 'credentials',
      baseUrl: data.baseUrl,
      siteName: data.siteInfo?.sitename || 'Moodle / CeLOE LMS',
      userFullName: data.siteInfo?.fullname || params.username.trim(),
      username: data.siteInfo?.username || params.username.trim(),
      userid: data.siteInfo?.userid,
      token: data.token,
      autoSyncEnabled: true,
      syncIntervalMinutes: 15,
      connectedAt: nowIso,
      lastSyncAt: null,
      lastSyncStatus: 'idle',
    };

    const syncResult = await syncWithLmsConnection(baseConnection);
    if (!syncResult.ok) {
      return { ok: false, message: syncResult.message };
    }

    return {
      ok: true,
      connection: {
        ...baseConnection,
        lastSyncAt: syncResult.syncedAt,
        lastSyncStatus: 'ok',
        lastSyncedCount: syncResult.tasks.length,
        lastSyncMessage: `${syncResult.tasks.length} tugas disinkronkan`,
      },
      syncResult,
    };
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi endpoint login LMS. Pastikan server aplikasi aktif.',
    };
  }
}

export async function connectToLmsWithToken(params: {
  baseUrl: string;
  token: string;
}): Promise<
  | {
      ok: true;
      connection: LmsConnection;
      syncResult: LmsSyncResult;
    }
  | { ok: false; message: string }
> {
  const nowIso = new Date().toISOString();
  const draft: LmsConnection = {
    connected: true,
    mode: 'token',
    baseUrl: params.baseUrl.trim(),
    siteName: 'Moodle / CeLOE LMS',
    userFullName: 'Mahasiswa',
    token: params.token.trim(),
    autoSyncEnabled: true,
    syncIntervalMinutes: 15,
    connectedAt: nowIso,
    lastSyncAt: null,
    lastSyncStatus: 'idle',
  };

  const syncResult = await syncWithLmsConnection(draft);
  if (!syncResult.ok) {
    return { ok: false, message: syncResult.message };
  }

  return {
    ok: true,
    connection: {
      ...draft,
      siteName: syncResult.siteInfo?.sitename || draft.siteName,
      userFullName: syncResult.siteInfo?.fullname || draft.userFullName,
      username: syncResult.siteInfo?.username,
      userid: syncResult.siteInfo?.userid,
      lastSyncAt: syncResult.syncedAt,
      lastSyncStatus: 'ok',
      lastSyncedCount: syncResult.tasks.length,
      lastSyncMessage: `${syncResult.tasks.length} tugas disinkronkan`,
    },
    syncResult,
  };
}

export async function connectToLmsWithIcsUrl(rawUrl: string): Promise<
  | {
      ok: true;
      connection: LmsConnection;
      syncResult: LmsSyncResult;
    }
  | { ok: false; message: string }
> {
  const check = normalizeCalendarUrl(rawUrl);
  if (!check.ok) {
    return { ok: false, message: check.error };
  }

  let siteHost = 'Kalender LMS';
  let originUrl = check.url;
  try {
    const parsed = new URL(check.url);
    siteHost = parsed.hostname;
    originUrl = parsed.origin;
  } catch {
    // Abaikan jika gagal parse ulang
  }

  const nowIso = new Date().toISOString();
  const draft: LmsConnection = {
    connected: true,
    mode: 'ics_url',
    baseUrl: originUrl,
    siteName: `Feed Kalender (${siteHost})`,
    userFullName: 'Sinkronisasi URL .ics',
    icsFeedUrl: check.url,
    autoSyncEnabled: true,
    syncIntervalMinutes: 15,
    connectedAt: nowIso,
    lastSyncAt: null,
    lastSyncStatus: 'idle',
  };

  const syncResult = await syncWithLmsConnection(draft);
  if (!syncResult.ok) {
    return { ok: false, message: syncResult.message };
  }

  return {
    ok: true,
    connection: {
      ...draft,
      lastSyncAt: syncResult.syncedAt,
      lastSyncStatus: 'ok',
      lastSyncedCount: syncResult.tasks.length,
      lastSyncMessage: `${syncResult.tasks.length} tugas disinkronkan dari URL`,
    },
    syncResult,
  };
}

export function createDemoLmsConnection(): {
  connection: LmsConnection;
  syncResult: LmsSyncResult;
} {
  const syncResult = buildDemoLmsPayload(new Date());
  const nowIso = syncResult.syncedAt;
  return {
    connection: {
      connected: true,
      mode: 'demo',
      baseUrl: 'https://lms.telkomuniversity.ac.id',
      siteName: syncResult.siteInfo?.sitename || 'CeLOE Telkom University (Simulasi)',
      userFullName: syncResult.siteInfo?.fullname || 'Mahasiswa S1 Sistem Informasi',
      username: syncResult.siteInfo?.username,
      userid: syncResult.siteInfo?.userid,
      autoSyncEnabled: true,
      syncIntervalMinutes: 15,
      connectedAt: nowIso,
      lastSyncAt: nowIso,
      lastSyncStatus: 'ok',
      lastSyncedCount: syncResult.tasks.length,
      lastSyncMessage: `${syncResult.tasks.length} tugas disinkronkan (simulasi)`,
    },
    syncResult,
  };
}

export async function syncWithLmsConnection(
  conn: LmsConnection
): Promise<LmsSyncResult | LmsSyncError> {
  if (conn.mode === 'demo') {
    return buildDemoLmsPayload(new Date());
  }

  if (conn.mode === 'ics_url') {
    if (!conn.icsFeedUrl) {
      return { ok: false, message: 'URL kalender LMS belum dikonfigurasi.' };
    }
    const fetched = await fetchIcsFromUrl(conn.icsFeedUrl);
    if (!fetched.ok) {
      return { ok: false, message: fetched.message };
    }
    const parsed = parseIcsContent(fetched.text);
    if (parsed.errorMessage && parsed.tasks.length === 0) {
      return { ok: false, message: parsed.errorMessage };
    }
    return {
      ok: true,
      tasks: parsed.tasks,
      courseMap: {},
      syncedAt: new Date().toISOString(),
    };
  }

  // mode 'credentials' atau 'token' -> sinkronisasi lewat Moodle REST Web Services (/api/lms/sync)
  if (!conn.token || !conn.baseUrl) {
    return {
      ok: false,
      authExpired: true,
      message: 'Token LMS tidak ditemukan. Silakan hubungkan kembali akun LMS Anda.',
    };
  }

  try {
    const res = await fetch('/api/lms/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: conn.baseUrl,
        token: conn.token,
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        message:
          'Endpoint sinkronisasi LMS (/api/lms/sync) tidak tersedia pada mode statis. Jalankan lewat "npm run dev" / "npm run preview".',
      };
    }

    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      errorcode?: string;
      tasks?: IncomingLmsTask[];
      courseMap?: CourseAliasMap;
      siteInfo?: {
        sitename: string;
        fullname: string;
        username?: string;
        userid?: number;
      };
      syncedAt?: string;
    };

    if (!res.ok || !data.ok || !Array.isArray(data.tasks)) {
      return {
        ok: false,
        authExpired: res.status === 401,
        message: data.message || 'Gagal menyinkronkan jadwal dari server LMS.',
      };
    }

    return {
      ok: true,
      tasks: data.tasks,
      courseMap: data.courseMap || {},
      siteInfo: data.siteInfo,
      syncedAt: data.syncedAt || new Date().toISOString(),
    };
  } catch {
    return {
      ok: false,
      message: 'Gagal menghubungi server sinkronisasi LMS.',
    };
  }
}

/**
 * Menggabungkan hasil sinkronisasi LMS ke daftar tugas lokal secara cerdas:
 * - Tugas yang sudah ada (cocok UID atau judul + tanggal) diperbarui detail/deadlinenya tanpa menghapus status `completed`.
 * - Tugas baru ditambahkan dengan timestamp `createdAt` unik berurutan.
 */
export function mergeSyncedLmsTasks(
  existingTasks: DeadlineTask[],
  incomingTasks: IncomingLmsTask[],
  generateId: () => string
): {
  mergedTasks: DeadlineTask[];
  addedCount: number;
  updatedCount: number;
} {
  const copy = [...existingTasks];
  let addedCount = 0;
  let updatedCount = 0;
  const newItems: DeadlineTask[] = [];
  const baseMs = Date.now();

  incomingTasks.forEach((incoming, idx) => {
    const matchedInExisting = findMatchingSyncedTask(copy, incoming);
    const existingIndex = matchedInExisting
      ? copy.findIndex((ex) => ex.id === matchedInExisting.id)
      : -1;

    if (existingIndex !== -1) {
      const current = copy[existingIndex];
      const changed =
        current.title !== incoming.title ||
        current.course !== incoming.course ||
        current.dueAt !== incoming.dueAt ||
        (incoming.notes && current.notes !== incoming.notes) ||
        (incoming.taskUrl && current.taskUrl !== incoming.taskUrl);

      if (changed) {
        copy[existingIndex] = {
          ...current,
          title: incoming.title,
          course: incoming.course,
          dueAt: incoming.dueAt,
          notes: incoming.notes ?? current.notes,
          taskUrl: incoming.taskUrl ?? current.taskUrl,
          externalUid: incoming.externalUid ?? current.externalUid,
          confidence: 'tinggi',
        };
        updatedCount += 1;
      }
      return;
    }

    // Cegah juga duplikat di dalam batch incomingTasks yang sama
    const alreadyInNewBatch = findMatchingSyncedTask(newItems, incoming);
    if (alreadyInNewBatch) {
      return;
    }

    newItems.push({
      ...incoming,
      id: generateId(),
      completed: false,
      createdAt: new Date(baseMs + (incomingTasks.length - idx) * 10).toISOString(),
    });
    addedCount += 1;
  });

  return {
    mergedTasks: [...newItems, ...copy],
    addedCount,
    updatedCount,
  };
}
