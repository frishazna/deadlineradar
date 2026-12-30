import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Copy,
  Link2,
  MessageSquareText,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { DataManagementModal } from './components/DataManagementModal';
import {
  DesktopSidebar,
  type DesktopViewMode,
  type SidebarFilterTab,
} from './components/DesktopSidebar';
import { HciInfoModal } from './components/HciInfoModal';
import { HorizontalScrollStrip } from './components/HorizontalScrollStrip';
import { LmsIntegrationModal } from './components/LmsIntegrationModal';
import { QuickAddPanel, type AddSheetTab } from './components/QuickAddPanel';
import { QuickAddSheet } from './components/QuickAddSheet';
import { StatusHeader } from './components/StatusHeader';
import { TaskCard } from './components/TaskCard';
import { TaskEditModal } from './components/TaskEditModal';
import { ToastBar } from './components/ToastBar';
import type { DeadlineTask, LmsConnection, SyncMeta, ToastItem } from './types';
import { type CourseAliasMap, resolveCourseDisplay } from './utils/courseCatalog';
import {
  formatReadableDate,
  formatRelativeDeadline,
  getUrgencyTier,
} from './utils/dateUtils';
import {
  connectToLmsWithIcsUrl,
  findExactTitleConflict,
  type LmsSyncResult,
  mergeSyncedLmsTasks,
  syncWithLmsConnection,
} from './utils/lmsSync';
import {
  createDemoTasks,
  loadCourseMapFromStorage,
  loadLmsConnectionFromStorage,
  loadSyncMetaFromStorage,
  loadTasksFromStorage,
  saveCourseMapToStorage,
  saveLmsConnectionToStorage,
  saveSyncMetaToStorage,
  saveTasksToStorage,
} from './utils/storage';

type FilterTab = SidebarFilterTab;
type SortMode = 'due_asc' | 'due_desc' | 'created_desc' | 'course_asc';

const SORT_LABELS: Record<SortMode, string> = {
  due_asc: 'Urut: Tenggat Terdekat',
  due_desc: 'Urut: Tenggat Terjauh',
  created_desc: 'Urut: Baru Ditambahkan',
  course_asc: 'Urut: Mata Kuliah (A–Z)',
};

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readInitialQueryParams(): {
  initialFilter: FilterTab;
  initialSheetTab: AddSheetTab | null;
  initialDockTab: AddSheetTab;
  initialDesktopView: DesktopViewMode;
  initialModal: 'hci' | 'data' | null;
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const f = params.get('filter');
    const validFilters: FilterTab[] = ['semua', 'mendesak', 'celoe', 'whatsapp', 'selesai'];
    const initialFilter: FilterTab = validFilters.includes(f as FilterTab)
      ? (f as FilterTab)
      : 'semua';

    const t = params.get('tab');
    let initialDockTab: AddSheetTab = 'whatsapp';
    let initialSheetTab: AddSheetTab | null = null;
    let initialDesktopView: DesktopViewMode = 'radar';

    if (t === 'whatsapp') {
      initialDockTab = 'whatsapp';
      initialSheetTab = 'whatsapp';
    } else if (t === 'celoe-ics' || t === 'ics') {
      initialDockTab = 'ics';
      initialSheetTab = 'ics';
      initialDesktopView = 'ics_workspace';
    } else if (t === 'manual') {
      initialDockTab = 'manual';
      initialSheetTab = 'manual';
    }

    const m = params.get('modal');
    const initialModal = m === 'hci' ? 'hci' : m === 'kelola-data' || m === 'data' ? 'data' : null;

    return {
      initialFilter,
      initialSheetTab,
      initialDockTab,
      initialDesktopView,
      initialModal,
    };
  } catch {
    return {
      initialFilter: 'semua',
      initialSheetTab: null,
      initialDockTab: 'whatsapp',
      initialDesktopView: 'radar',
      initialModal: null,
    };
  }
}

export function App() {
  const initialQuery = useMemo(() => readInitialQueryParams(), []);
  const initialLoad = useMemo(() => loadTasksFromStorage(), []);

  const [tasks, setTasks] = useState<DeadlineTask[]>(initialLoad.tasks);
  const [storageError, setStorageError] = useState<string | null>(initialLoad.storageError);
  const [syncMeta, setSyncMeta] = useState<SyncMeta>(() => loadSyncMetaFromStorage());
  const [lmsConnection, setLmsConnection] = useState<LmsConnection | null>(() =>
    loadLmsConnectionFromStorage()
  );
  const [isSyncingLms, setIsSyncingLms] = useState(false);
  const [customCourseMap, setCustomCourseMap] = useState<CourseAliasMap>(() =>
    loadCourseMapFromStorage()
  );
  const [now, setNow] = useState<Date>(() => new Date());

  const [filterTab, setFilterTab] = useState<FilterTab>(initialQuery.initialFilter);
  const [courseFilter, setCourseFilter] = useState<string>('semua');
  const [sortMode, setSortMode] = useState<SortMode>('due_asc');
  const [searchQuery, setSearchQuery] = useState('');

  // State Desktop & Mobile Input
  const [desktopView, setDesktopView] = useState<DesktopViewMode>(initialQuery.initialDesktopView);
  const [dockTab, setDockTab] = useState<AddSheetTab>(initialQuery.initialDockTab);
  const [addSheetTab, setAddSheetTab] = useState<AddSheetTab | null>(
    () =>
      typeof window !== 'undefined' && window.innerWidth < 1280
        ? initialQuery.initialSheetTab
        : null
  );

  const [editingTask, setEditingTask] = useState<DeadlineTask | null>(null);
  const [showLmsModal, setShowLmsModal] = useState(false);
  const [showDataModal, setShowDataModal] = useState(initialQuery.initialModal === 'data');
  const [showHciModal, setShowHciModal] = useState(initialQuery.initialModal === 'hci');
  const [toast, setToast] = useState<ToastItem | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (
      message: string,
      type: ToastItem['type'] = 'info',
      undoOption?: { label?: string; onUndo: () => void }
    ) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({
        id: String(Date.now()),
        type,
        message,
        undoLabel: undoOption?.label,
        onUndo: undoOption?.onUndo,
      });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 5000);
    },
    []
  );

  // Sinkronkan URL query ringan tanpa reload untuk sub-route bookmark/share
  useEffect(() => {
    try {
      const params = new URLSearchParams();
      if (filterTab !== 'semua') params.set('filter', filterTab);
      if (desktopView === 'ics_workspace' || addSheetTab === 'ics') {
        params.set('tab', 'celoe-ics');
      } else if (addSheetTab === 'whatsapp') {
        params.set('tab', 'whatsapp');
      } else if (addSheetTab === 'manual') {
        params.set('tab', 'manual');
      }
      if (showHciModal) params.set('modal', 'hci');
      else if (showDataModal) params.set('modal', 'kelola-data');

      const qs = params.toString();
      const targetUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
      window.history.replaceState(null, '', targetUrl);
    } catch {
      // Abaikan jika browser membatasi history API
    }
  }, [filterTab, desktopView, addSheetTab, showHciModal, showDataModal]);

  // Perbarui jam setiap 30 detik agar hitung mundur & status urgensi selalu akurat
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  // Simpan otomatis ke localStorage setiap perubahan tasks
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const res = saveTasksToStorage(tasks);
    if (!res.ok) {
      setStorageError(res.error);
    } else {
      setStorageError(null);
      const nextMeta: SyncMeta = {
        ...syncMeta,
        lastSavedAt: new Date().toISOString(),
      };
      setSyncMeta(nextMeta);
      saveSyncMetaToStorage(nextMeta);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks]);

  // Statistik ringkas
  const stats = useMemo(() => {
    let overdue = 0;
    let urgent = 0;
    let active = 0;
    let completed = 0;
    let celoe = 0;
    let whatsapp = 0;

    for (const t of tasks) {
      if (t.completed) {
        completed += 1;
        continue;
      }
      active += 1;
      if (t.source === 'celoe') celoe += 1;
      if (t.source === 'whatsapp') whatsapp += 1;
      const tier = getUrgencyTier(t.dueAt, false, now);
      if (tier === 'terlewat') overdue += 1;
      if (tier === 'kritis' || tier === 'segera') urgent += 1;
    }

    return { overdue, urgent, active, completed, celoe, whatsapp };
  }, [tasks, now]);

  // Daftar mata kuliah unik untuk Recognition over Recall
  const knownCourses = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (t.course && t.course !== 'Umum' && t.course !== 'Grup Kelas WA') {
        set.add(t.course);
      }
    }
    return Array.from(set);
  }, [tasks]);

  // Daftar tugas tersaring dan terurut
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return tasks
      .filter((t) => {
        if (filterTab === 'selesai') return t.completed;
        if (t.completed) return false;
        if (filterTab === 'mendesak') {
          const tier = getUrgencyTier(t.dueAt, false, now);
          return tier === 'terlewat' || tier === 'kritis' || tier === 'segera';
        }
        if (filterTab === 'celoe') return t.source === 'celoe';
        if (filterTab === 'whatsapp') return t.source === 'whatsapp';
        return true;
      })
      .filter((t) => {
        if (courseFilter !== 'semua' && t.course !== courseFilter) return false;
        if (!q) return true;
        const resolvedCourse = resolveCourseDisplay(t.course, customCourseMap);
        return (
          t.title.toLowerCase().includes(q) ||
          t.course.toLowerCase().includes(q) ||
          (resolvedCourse.courseName?.toLowerCase().includes(q) ?? false) ||
          (t.notes?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        const dueDiffAsc = new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
        if (sortMode === 'due_desc') {
          const diff = new Date(b.dueAt).getTime() - new Date(a.dueAt).getTime();
          return diff !== 0 ? diff : a.title.localeCompare(b.title, 'id');
        }
        if (sortMode === 'created_desc') {
          const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
          return diff !== 0 ? diff : dueDiffAsc;
        }
        if (sortMode === 'course_asc') {
          const nameA = resolveCourseDisplay(a.course, customCourseMap).displayLabel;
          const nameB = resolveCourseDisplay(b.course, customCourseMap).displayLabel;
          const cmp = nameA.localeCompare(nameB, 'id', { sensitivity: 'base' });
          return cmp !== 0 ? cmp : dueDiffAsc;
        }
        return dueDiffAsc !== 0 ? dueDiffAsc : a.title.localeCompare(b.title, 'id');
      });
  }, [tasks, filterTab, courseFilter, sortMode, searchQuery, now, customCourseMap]);

  const groupedActive = useMemo(() => {
    if (filterTab === 'selesai' || sortMode !== 'due_asc') return null;
    const attention: DeadlineTask[] = [];
    const soon: DeadlineTask[] = [];
    const later: DeadlineTask[] = [];

    for (const t of filteredTasks) {
      const tier = getUrgencyTier(t.dueAt, false, now);
      if (tier === 'terlewat' || tier === 'kritis') {
        attention.push(t);
      } else if (tier === 'segera') {
        soon.push(t);
      } else {
        later.push(t);
      }
    }

    return { attention, soon, later };
  }, [filteredTasks, filterTab, sortMode, now]);

  // --- Handlers ---
  const handleAddSingleTask = (newItem: Omit<DeadlineTask, 'id' | 'completed' | 'createdAt'>) => {
    const conflict = findExactTitleConflict(tasks, newItem.title);
    if (conflict) {
      showToast(
        `Jadwal "${conflict.title}" sudah ada di radar. Tidak bisa menambahkan jadwal dengan nama yang sama.`,
        'galat'
      );
      return;
    }

    const created: DeadlineTask = {
      ...newItem,
      id: generateId(),
      completed: false,
      createdAt: new Date().toISOString(),
    };
    setTasks((prev) => [created, ...prev]);
    setFilterTab('semua');
    showToast(`"${created.title}" ditambahkan ke radar.`, 'sukses');
  };

  const handleImportIcsTasks = (
    items: Omit<DeadlineTask, 'id' | 'completed' | 'createdAt'>[],
    fileName: string
  ) => {
    const nowIso = new Date().toISOString();
    const { mergedTasks, addedCount, updatedCount } = mergeSyncedLmsTasks(
      tasks,
      items,
      generateId
    );

    if (addedCount === 0 && updatedCount === 0) {
      showToast(
        `Semua jadwal dari ${fileName} sudah ada di radar (tidak ada jadwal baru atau perubahan).`,
        'peringatan'
      );
      return;
    }

    setTasks(mergedTasks);

    const nextMeta: SyncMeta = {
      ...syncMeta,
      lastCeloeImportAt: nowIso,
      lastCeloeFileName: fileName,
      lastSavedAt: nowIso,
    };
    setSyncMeta(nextMeta);
    saveSyncMetaToStorage(nextMeta);
    setFilterTab('semua');
    setDesktopView('radar');

    if (addedCount > 0 && updatedCount > 0) {
      showToast(
        `${addedCount} tugas baru ditambahkan & ${updatedCount} jadwal diperbarui (replace) dari ${fileName}.`,
        'sukses'
      );
    } else if (addedCount > 0) {
      showToast(`${addedCount} tugas baru berhasil diimpor dari ${fileName}.`, 'sukses');
    } else {
      showToast(
        `${updatedCount} jadwal yang sudah ada berhasil diperbarui (replace) tanpa duplikat.`,
        'sukses'
      );
    }
  };

  const applyLmsSyncPayload = useCallback(
    (
      conn: LmsConnection,
      result: LmsSyncResult,
      options: { showNotification: boolean; isInitialConnect?: boolean }
    ) => {
      if (Object.keys(result.courseMap).length > 0) {
        setCustomCourseMap((prev) => {
          const next = { ...result.courseMap, ...prev };
          saveCourseMapToStorage(next);
          return next;
        });
      }

      let addedCount = 0;
      let updatedCount = 0;

      setTasks((prev) => {
        const merged = mergeSyncedLmsTasks(prev, result.tasks, generateId);
        addedCount = merged.addedCount;
        updatedCount = merged.updatedCount;
        return merged.mergedTasks;
      });

      const updatedConn: LmsConnection = {
        ...conn,
        siteName: result.siteInfo?.sitename || conn.siteName,
        userFullName: result.siteInfo?.fullname || conn.userFullName,
        username: result.siteInfo?.username ?? conn.username,
        userid: result.siteInfo?.userid ?? conn.userid,
        lastSyncAt: result.syncedAt,
        lastSyncStatus: 'ok',
        lastSyncedCount: result.tasks.length,
        lastSyncMessage:
          addedCount > 0
            ? `${addedCount} tugas baru masuk`
            : updatedCount > 0
              ? `${updatedCount} tugas diperbarui`
              : `${result.tasks.length} tugas up-to-date`,
      };
      setLmsConnection(updatedConn);
      saveLmsConnectionToStorage(updatedConn);

      setSyncMeta((prev) => {
        const nextMeta: SyncMeta = {
          ...prev,
          lastCeloeImportAt: result.syncedAt,
          lastCeloeFileName: updatedConn.siteName,
          savedCeloeUrl: updatedConn.icsFeedUrl ?? prev.savedCeloeUrl,
          lastSavedAt: result.syncedAt,
        };
        saveSyncMetaToStorage(nextMeta);
        return nextMeta;
      });

      if (options.showNotification) {
        if (options.isInitialConnect) {
          showToast(
            `LMS terhubung (${updatedConn.siteName}). ${addedCount} tugas baru & ${updatedCount} pembaruan disinkronkan.`,
            'sukses'
          );
        } else if (addedCount > 0 || updatedCount > 0) {
          showToast(
            `Sinkronisasi LMS: ${addedCount} tugas baru, ${updatedCount} diperbarui.`,
            'sukses'
          );
        } else {
          showToast('Sinkronisasi LMS selesai — semua deadline sudah terbaru.', 'info');
        }
      }
    },
    [showToast]
  );

  const lmsConnectionRef = useRef<LmsConnection | null>(lmsConnection);
  lmsConnectionRef.current = lmsConnection;
  const isSyncingLmsRef = useRef(isSyncingLms);
  isSyncingLmsRef.current = isSyncingLms;

  const runLmsSync = useCallback(
    async (silent: boolean) => {
      const conn = lmsConnectionRef.current;
      if (!conn?.connected || isSyncingLmsRef.current) return;

      setIsSyncingLms(true);
      const res = await syncWithLmsConnection(conn);
      setIsSyncingLms(false);

      if (!res.ok) {
        const errored: LmsConnection = {
          ...conn,
          lastSyncStatus: 'error',
          lastSyncMessage: res.message,
        };
        setLmsConnection(errored);
        saveLmsConnectionToStorage(errored);
        if (!silent) {
          showToast(res.message, 'galat');
        }
        return;
      }

      applyLmsSyncPayload(conn, res, {
        showNotification: !silent || res.tasks.length > 0,
      });
    },
    [applyLmsSyncPayload, showToast]
  );

  const handleLmsConnected = (conn: LmsConnection, result: LmsSyncResult) => {
    applyLmsSyncPayload(conn, result, { showNotification: true, isInitialConnect: true });
    setFilterTab('semua');
    setDesktopView('radar');
  };

  const handleUpdateLmsSettings = (patch: Partial<LmsConnection>) => {
    if (!lmsConnection) return;
    const next = { ...lmsConnection, ...patch };
    setLmsConnection(next);
    saveLmsConnectionToStorage(next);
    showToast('Pengaturan auto-sync LMS diperbarui.', 'info');
  };

  const handleDisconnectLms = () => {
    setLmsConnection(null);
    saveLmsConnectionToStorage(null);
    showToast('Koneksi akun LMS diputuskan. Tugas di radar tetap aman.', 'info');
  };

  const handleConnectLmsFromUrl = async (url: string) => {
    setIsSyncingLms(true);
    const res = await connectToLmsWithIcsUrl(url);
    setIsSyncingLms(false);
    if (!res.ok) {
      showToast(res.message, 'galat');
      return;
    }
    handleLmsConnected(res.connection, res.syncResult);
    setAddSheetTab(null);
  };

  // Jalankan auto-sync berkala sesuai interval yang dipilih saat LMS terhubung
  useEffect(() => {
    if (!lmsConnection?.connected || !lmsConnection.autoSyncEnabled) return;
    const intervalMs = lmsConnection.syncIntervalMinutes * 60 * 1000;
    const timerId = window.setInterval(() => {
      void runLmsSync(true);
    }, intervalMs);

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const latest = lmsConnectionRef.current;
      if (!latest?.connected || !latest.autoSyncEnabled) return;
      const lastMs = latest.lastSyncAt ? new Date(latest.lastSyncAt).getTime() : 0;
      if (Date.now() - lastMs >= 2 * 60 * 1000) {
        void runLmsSync(true);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [lmsConnection?.connected, lmsConnection?.autoSyncEnabled, lmsConnection?.syncIntervalMinutes, runLmsSync]);

  const handleSaveCeloeUrl = (url: string | null) => {
    const nextMeta: SyncMeta = {
      ...syncMeta,
      savedCeloeUrl: url,
    };
    setSyncMeta(nextMeta);
    saveSyncMetaToStorage(nextMeta);
    showToast(
      url ? 'Link URL kalender LMS disimpan di browser.' : 'Link URL tersimpan dihapus.',
      'info'
    );
  };

  const handleToggleComplete = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    if (!target) return;
    const nextCompleted = !target.completed;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              completed: nextCompleted,
              completedAt: nextCompleted ? new Date().toISOString() : undefined,
            }
          : t
      )
    );

    showToast(
      nextCompleted
        ? `Mantap! "${target.title}" ditandai selesai.`
        : `"${target.title}" dikembalikan ke radar aktif.`,
      nextCompleted ? 'sukses' : 'info',
      {
        label: 'Urungkan',
        onUndo: () => {
          setTasks((prev) =>
            prev.map((t) =>
              t.id === id
                ? {
                    ...t,
                    completed: target.completed,
                    completedAt: target.completedAt,
                  }
                : t
            )
          );
        },
      }
    );
  };

  const handleDeleteTask = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    if (!target) return;
    const idx = tasks.findIndex((t) => t.id === id);

    setTasks((prev) => prev.filter((t) => t.id !== id));

    showToast(`"${target.title}" dihapus dari radar.`, 'info', {
      label: 'Urungkan',
      onUndo: () => {
        setTasks((prev) => {
          const copy = [...prev];
          copy.splice(Math.min(idx, copy.length), 0, target);
          return copy;
        });
      },
    });
  };

  const handleSaveEdit = (
    updated: DeadlineTask,
    courseAliasUpdate?: { codeKey: string; courseName: string }
  ) => {
    const conflict = findExactTitleConflict(tasks, updated.title, updated.id);
    if (conflict) {
      showToast(
        `Jadwal "${conflict.title}" sudah ada di radar. Gunakan nama tugas yang berbeda.`,
        'galat'
      );
      return;
    }

    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    if (courseAliasUpdate) {
      setCustomCourseMap((prev) => {
        const next = {
          ...prev,
          [courseAliasUpdate.codeKey.toUpperCase()]: courseAliasUpdate.courseName,
        };
        saveCourseMapToStorage(next);
        return next;
      });
    }
    setEditingTask(null);
    showToast(`Perubahan pada "${updated.title}" tersimpan.`, 'sukses');
  };

  const handleLoadDemo = () => {
    const demo = createDemoTasks(new Date());
    setTasks((prev) => {
      const existingIds = new Set(prev.map((t) => t.id));
      const fresh = demo.filter((d) => !existingIds.has(d.id));
      return [...fresh, ...prev];
    });
    const nowIso = new Date().toISOString();
    const nextMeta: SyncMeta = {
      ...syncMeta,
      lastCeloeImportAt: nowIso,
      lastCeloeFileName: 'simulasi-celoe.ics',
      lastSavedAt: nowIso,
    };
    setSyncMeta(nextMeta);
    saveSyncMetaToStorage(nextMeta);
    setFilterTab('semua');
    setDesktopView('radar');
    showToast('4 tugas contoh CeLOE & WA dimuat ke radar.', 'sukses');
  };

  const handleRestoreBackup = (restored: DeadlineTask[], mode: 'merge' | 'replace') => {
    if (mode === 'replace') {
      setTasks(restored);
      showToast(`Daftar radar diganti dengan ${restored.length} tugas dari cadangan.`, 'sukses');
      return;
    }
    let addedCount = 0;
    setTasks((prev) => {
      const existingIds = new Set(prev.map((t) => t.id));
      const newOnes = restored.filter((r) => !existingIds.has(r.id));
      addedCount = newOnes.length;
      return [...newOnes, ...prev];
    });
    showToast(`${addedCount} tugas baru digabungkan dari file cadangan.`, 'sukses');
  };

  const handleClearCompleted = () => {
    const doneTasks = tasks.filter((t) => t.completed);
    setTasks((prev) => prev.filter((t) => !t.completed));
    showToast(`${doneTasks.length} tugas selesai dibersihkan.`, 'info', {
      label: 'Urungkan',
      onUndo: () => setTasks((prev) => [...prev, ...doneTasks]),
    });
  };

  const handleResetAll = () => {
    const backup = [...tasks];
    setTasks([]);
    const clearedMeta: SyncMeta = {
      lastCeloeImportAt: null,
      lastCeloeFileName: null,
      savedCeloeUrl: null,
      lastSavedAt: new Date().toISOString(),
    };
    setSyncMeta(clearedMeta);
    saveSyncMetaToStorage(clearedMeta);
    showToast('Semua data radar dikosongkan.', 'peringatan', {
      label: 'Urungkan',
      onUndo: () => setTasks(backup),
    });
  };

  const handleQuickCopyWaSummary = async () => {
    const active = tasks
      .filter((t) => !t.completed)
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());

    const text =
      active.length === 0
        ? 'Radar Tugas: Semua deadline sudah beres!'
        : [
            '📌 *Ringkasan DeadlineRadar*',
            ...active.slice(0, 8).map((t, idx) => {
              const { dayLabel, countdownLabel } = formatRelativeDeadline(t.dueAt, now);
              const src =
                t.source === 'celoe' ? 'CeLOE' : t.source === 'whatsapp' ? 'WA' : 'Manual';
              const courseLabel = resolveCourseDisplay(t.course, customCourseMap).displayLabel;
              return `${idx + 1}. [${courseLabel}] ${t.title} — ${dayLabel} (${countdownLabel}) [${src}]`;
            }),
          ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      showToast('Ringkasan radar disalin — siap ditempel ke grup WA.', 'sukses');
    } catch {
      setShowDataModal(true);
      showToast('Gunakan tombol salin di panel Ringkasan & Data.', 'peringatan');
    }
  };

  const openQuickInput = (tab: AddSheetTab) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1280) {
      if (tab === 'ics') {
        setDesktopView('ics_workspace');
      } else {
        setDesktopView('radar');
        setDockTab(tab);
      }
      return;
    }
    setAddSheetTab(tab);
  };

  const filterChips: { id: FilterTab; label: string; count: number }[] = [
    { id: 'semua', label: 'Semua Aktif', count: stats.active },
    { id: 'mendesak', label: 'Mendesak', count: stats.overdue + stats.urgent },
    { id: 'celoe', label: 'CeLOE', count: stats.celoe },
    { id: 'whatsapp', label: 'WhatsApp', count: stats.whatsapp },
    { id: 'selesai', label: 'Selesai', count: stats.completed },
  ];

  const renderSection = (title: string, items: DeadlineTask[], badgeColor: string) => {
    if (items.length === 0) return null;
    return (
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">{title}</h2>
          <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${badgeColor}`}>
            {items.length} tugas
          </span>
        </div>
        {/* 1 kolom di Mobile, 2 kolom di Tablet & Desktop 2xl */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2 gap-3">
          {items.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              now={now}
              customCourseMap={customCourseMap}
              onToggleComplete={handleToggleComplete}
              onEdit={setEditingTask}
              onDelete={handleDeleteTask}
            />
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="min-h-screen w-full bg-slate-50 flex flex-col md:flex-row">
      {/* Sidebar Responsif (76px Icon Rail di Tablet md-lg, 272px Full Sidebar di Desktop xl+) */}
      <DesktopSidebar
        desktopView={desktopView}
        filterTab={filterTab}
        counts={stats}
        syncMeta={syncMeta}
        lmsConnection={lmsConnection}
        isSyncingLms={isSyncingLms}
        storageError={storageError}
        now={now}
        onSelectFilter={(tab) => setFilterTab(tab)}
        onSelectWorkspace={(view) => setDesktopView(view)}
        onOpenLmsModal={() => setShowLmsModal(true)}
        onTriggerLmsSync={() => void runLmsSync(false)}
        onOpenHciInfo={() => setShowHciModal(true)}
        onOpenDataModal={() => setShowDataModal(true)}
      />

      {/* Main Content Area (Mobile Full-Width -> Tablet/Desktop Full-Screen) */}
      <div className="flex-1 min-w-0 flex flex-col pb-24 md:pb-8">
        {/* Header Mobile (< md) */}
        <div className="md:hidden">
          <StatusHeader
            totalActive={stats.active}
            urgentCount={stats.urgent}
            overdueCount={stats.overdue}
            completedCount={stats.completed}
            syncMeta={syncMeta}
            lmsConnection={lmsConnection}
            isSyncingLms={isSyncingLms}
            storageError={storageError}
            now={now}
            onOpenHciInfo={() => setShowHciModal(true)}
            onOpenDataModal={() => setShowDataModal(true)}
            onQuickOpenIcs={() => setAddSheetTab('ics')}
            onOpenLmsModal={() => setShowLmsModal(true)}
            onTriggerLmsSync={() => void runLmsSync(false)}
          />
        </div>

        {/* Top Bar Tablet & Desktop (>= md) */}
        <header className="hidden md:block bg-white border-b border-slate-200 px-6 lg:px-8 pt-5 pb-4 sticky top-0 z-20">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 tracking-tight">
                {desktopView === 'ics_workspace'
                  ? 'Impor Kalender CeLOE (.ics) — File Lokal'
                  : 'Radar Prioritas Tugas Mahasiswa'}
              </h1>
              <p className="text-xs text-slate-500">
                {formatReadableDate(now)} • Hitung mundur diperbarui otomatis setiap 30 detik
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {desktopView === 'radar' && (
                <div className="relative w-64 lg:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari judul tugas atau mata kuliah..."
                    aria-label="Cari tugas atau mata kuliah"
                    className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Hapus pencarian"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {desktopView === 'ics_workspace' ? (
                <button
                  type="button"
                  onClick={() => setDesktopView('radar')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke Radar Tugas</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setShowLmsModal(true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer border transition-colors ${
                      lmsConnection?.connected
                        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{lmsConnection?.connected ? 'LMS Terhubung' : 'Login LMS'}</span>
                  </button>
                  {lmsConnection?.connected && (
                    <button
                      type="button"
                      disabled={isSyncingLms}
                      onClick={() => void runLmsSync(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      title="Sinkronkan tugas terbaru dari LMS"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncingLms ? 'animate-spin' : ''}`} />
                      <span>{isSyncingLms ? 'Sync...' : 'Sync'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openQuickInput('ics')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Impor CeLOE .ics</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openQuickInput('whatsapp')}
                    className="xl:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <MessageSquareText className="w-3.5 h-3.5" />
                    <span>+ Tempel WA</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleQuickCopyWaSummary}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Ringkasan WA</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Filter & Sort Bar (Desktop & Tablet) */}
          {desktopView === 'radar' && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <HorizontalScrollStrip
                className="flex-1 min-w-0"
                contentClassName="flex items-center gap-1.5"
                ariaLabel="Filter status tugas"
              >
                {filterChips.map((chip) => {
                  const active = filterTab === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFilterTab(chip.id)}
                      className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                          active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </HorizontalScrollStrip>

              <div className="flex items-center gap-2">
                {knownCourses.length > 0 && (
                  <select
                    value={courseFilter}
                    onChange={(e) => setCourseFilter(e.target.value)}
                    aria-label="Filter Mata Kuliah"
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="semua">Semua Mata Kuliah</option>
                    {knownCourses.map((c) => {
                      const courseInfo = resolveCourseDisplay(c, customCourseMap);
                      return (
                        <option key={c} value={c}>
                          {courseInfo.displayLabel}
                        </option>
                      );
                    })}
                  </select>
                )}

                <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700">
                  <ArrowDownUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <select
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    aria-label="Urutkan daftar tugas"
                    className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none cursor-pointer"
                  >
                    <option value="due_asc">{SORT_LABELS.due_asc}</option>
                    <option value="due_desc">{SORT_LABELS.due_desc}</option>
                    <option value="created_desc">{SORT_LABELS.created_desc}</option>
                    <option value="course_asc">{SORT_LABELS.course_asc}</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </header>

        {/* Bar Pencarian & Filter Mobile (< md) */}
        <div className="md:hidden px-4 pt-3.5 pb-2 space-y-2.5 sticky top-0 z-20 bg-slate-50/95 backdrop-blur-xs border-b border-slate-200/70">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul tugas atau mata kuliah..."
              aria-label="Cari tugas atau mata kuliah"
              className="w-full pl-9 pr-8 py-2 rounded-2xl bg-white border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <HorizontalScrollStrip
            contentClassName="flex items-center gap-1.5"
            ariaLabel="Filter status tugas mobile"
          >
            {filterChips.map((chip) => {
              const active = filterTab === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilterTab(chip.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>{chip.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {chip.count}
                  </span>
                </button>
              );
            })}
          </HorizontalScrollStrip>

          <div className="flex items-center gap-2">
            {knownCourses.length > 0 && (
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                aria-label="Filter Mata Kuliah Mobile"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="semua">Semua Matkul</option>
                {knownCourses.map((c) => {
                  const courseInfo = resolveCourseDisplay(c, customCourseMap);
                  return (
                    <option key={c} value={c}>
                      {courseInfo.displayLabel}
                    </option>
                  );
                })}
              </select>
            )}

            <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-medium text-slate-700 shrink-0">
              <ArrowDownUp className="w-3 h-3 text-slate-500 shrink-0" />
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="Urutkan daftar tugas mobile"
                className="bg-transparent text-[11px] font-medium text-slate-700 focus:outline-none"
              >
                <option value="due_asc">{SORT_LABELS.due_asc}</option>
                <option value="due_desc">{SORT_LABELS.due_desc}</option>
                <option value="created_desc">{SORT_LABELS.created_desc}</option>
                <option value="course_asc">{SORT_LABELS.course_asc}</option>
              </select>
            </div>
          </div>
        </div>

        {/* MAIN CONTENT WORKSPACE */}
        <main className="flex-1 px-4 md:px-6 lg:px-8 pt-4 md:pt-6">
          {desktopView === 'ics_workspace' ? (
            /* Dedicated Desktop Full-Screen CeLOE .ics Import Workspace */
            <div className="max-w-5xl mx-auto">
              <QuickAddPanel
                activeTab="ics"
                onTabChange={(t) => {
                  if (t !== 'ics') {
                    setDesktopView('radar');
                    setDockTab(t);
                  }
                }}
                variant="full_ics"
                existingTasks={tasks}
                knownCourses={knownCourses}
                customCourseMap={customCourseMap}
                syncMeta={syncMeta}
                lmsConnection={lmsConnection}
                now={now}
                onAddSingleTask={handleAddSingleTask}
                onImportIcsTasks={handleImportIcsTasks}
                onSaveCeloeUrl={handleSaveCeloeUrl}
                onConnectLmsUrl={(url) => void handleConnectLmsFromUrl(url)}
              />
            </div>
          ) : (
            /* 2-Column Desktop Split: Left Radar List + Right Sticky Quick-Add Dock (xl+) */
            <div className="flex flex-col xl:flex-row items-start gap-6">
              {/* Kolom Kiri/Tengah: Daftar Radar Prioritas */}
              <div className="flex-1 min-w-0 w-full space-y-5">
                {tasks.length === 0 ? (
                  <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 text-center space-y-4 shadow-xs max-w-xl mx-auto xl:mx-0">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                      <Radar className="w-6 h-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-base font-bold text-slate-900">
                        Radar Tugas Masih Kosong
                      </h2>
                      <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
                        Satukan deadline dari <strong>pesan grup WhatsApp</strong> dan file{' '}
                        <strong>kalender .ics CeLOE</strong> agar tidak ada tugas yang terlewat
                        lagi.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 max-w-md mx-auto">
                      <button
                        type="button"
                        onClick={() => openQuickInput('whatsapp')}
                        className="py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <MessageSquareText className="w-4 h-4" />
                        <span>Tempel Pesan WA</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openQuickInput('ics')}
                        className="py-2.5 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Calendar className="w-4 h-4" />
                        <span>Impor CeLOE (.ics)</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleLoadDemo}
                        className="sm:col-span-2 py-2.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Muat 4 Tugas Contoh (Simulasi Presentasi)</span>
                      </button>
                    </div>
                  </div>
                ) : filteredTasks.length === 0 ? (
                  <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-2">
                    <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
                    <div className="text-sm font-bold text-slate-800">
                      {filterTab === 'selesai'
                        ? 'Belum ada tugas yang ditandai selesai'
                        : searchQuery || courseFilter !== 'semua'
                          ? 'Tidak ada tugas yang cocok dengan filter'
                          : 'Tidak ada tugas di kategori ini'}
                    </div>
                    <p className="text-xs text-slate-500">
                      {searchQuery || courseFilter !== 'semua'
                        ? 'Coba kata kunci lain atau reset filter di atas.'
                        : 'Cek tab "Semua Aktif" atau tambahkan jadwal baru.'}
                    </p>
                    {(searchQuery || courseFilter !== 'semua') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setCourseFilter('semua');
                        }}
                        className="mt-2 px-3.5 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer"
                      >
                        Reset Filter &amp; Pencarian
                      </button>
                    )}
                  </div>
                ) : filterTab === 'selesai' || !groupedActive ? (
                  <section className="space-y-2.5">
                    {filterTab !== 'selesai' && (
                      <div className="flex items-center justify-between px-1">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                          {SORT_LABELS[sortMode]}
                        </h2>
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                          {filteredTasks.length} tugas
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2 gap-3">
                      {filteredTasks.map((task) => (
                        <TaskCard
                          key={task.id}
                          task={task}
                          now={now}
                          customCourseMap={customCourseMap}
                          onToggleComplete={handleToggleComplete}
                          onEdit={setEditingTask}
                          onDelete={handleDeleteTask}
                        />
                      ))}
                    </div>
                  </section>
                ) : (
                  <div className="space-y-6">
                    {renderSection(
                      'Prioritas Tinggi (Terlewat / <24 Jam)',
                      groupedActive.attention,
                      'bg-rose-100 text-rose-800'
                    )}
                    {renderSection(
                      'Mendekati Deadline (1–3 Hari)',
                      groupedActive.soon,
                      'bg-amber-100 text-amber-800'
                    )}
                    {renderSection(
                      'Terjadwal (>3 Hari)',
                      groupedActive.later,
                      'bg-sky-100 text-sky-800'
                    )}
                  </div>
                )}
              </div>

              {/* Panel Kanan Sticky Dock (Hanya Desktop xl+ >= 1280px, sesuai Figma 04) */}
              <aside className="hidden xl:flex flex-col w-[390px] 2xl:w-[410px] shrink-0 sticky top-[128px] max-h-[calc(100vh-144px)]">
                <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col min-h-0 max-h-full">
                  <div className="flex items-center justify-between shrink-0 mb-3">
                    <h2 className="text-sm font-bold text-slate-900">Tambah Cepat ke Radar</h2>
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      Tersimpan otomatis
                    </span>
                  </div>
                  <div className="overflow-y-auto thin-scrollbar pr-1 min-h-0 flex-1">
                    <QuickAddPanel
                      activeTab={dockTab}
                      onTabChange={setDockTab}
                      variant="dock"
                      existingTasks={tasks}
                      knownCourses={knownCourses}
                      customCourseMap={customCourseMap}
                      syncMeta={syncMeta}
                      lmsConnection={lmsConnection}
                      now={now}
                      onAddSingleTask={handleAddSingleTask}
                      onImportIcsTasks={handleImportIcsTasks}
                      onSaveCeloeUrl={handleSaveCeloeUrl}
                      onConnectLmsUrl={(url) => void handleConnectLmsFromUrl(url)}
                    />
                  </div>
                </div>
              </aside>
            </div>
          )}
        </main>

        {/* Sticky Bottom Action Bar (Khusus Mobile < md) */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 px-4 pb-3 pt-2 bg-gradient-to-t from-slate-100 via-slate-100/95 to-transparent pointer-events-none">
          <div className="pointer-events-auto max-w-[460px] mx-auto flex items-center gap-2 bg-white/95 backdrop-blur-md p-1.5 rounded-2xl border border-slate-200 shadow-lg">
            <button
              type="button"
              onClick={() => setAddSheetTab('whatsapp')}
              className="flex-1 py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <MessageSquareText className="w-4 h-4 shrink-0" />
              <span>Tempel Pesan WA</span>
            </button>
            <button
              type="button"
              onClick={() => setAddSheetTab('ics')}
              className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>CeLOE .ics</span>
            </button>
            <button
              type="button"
              onClick={() => setAddSheetTab('manual')}
              className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
              aria-label="Tambah Tugas Manual"
              title="Tambah Tugas Manual"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Toast Feedback dengan tombol Urungkan */}
      <ToastBar toast={toast} onDismiss={() => setToast(null)} />

      {/* Modals / Sheets */}
      {addSheetTab && (
        <QuickAddSheet
          initialTab={addSheetTab}
          existingTasks={tasks}
          knownCourses={knownCourses}
          customCourseMap={customCourseMap}
          syncMeta={syncMeta}
          lmsConnection={lmsConnection}
          now={now}
          onClose={() => setAddSheetTab(null)}
          onAddSingleTask={handleAddSingleTask}
          onImportIcsTasks={handleImportIcsTasks}
          onSaveCeloeUrl={handleSaveCeloeUrl}
          onConnectLmsUrl={(url) => void handleConnectLmsFromUrl(url)}
        />
      )}

      {showLmsModal && (
        <LmsIntegrationModal
          connection={lmsConnection}
          isSyncing={isSyncingLms}
          now={now}
          savedCeloeUrl={syncMeta.savedCeloeUrl}
          onClose={() => setShowLmsModal(false)}
          onConnected={handleLmsConnected}
          onTriggerSync={() => runLmsSync(false)}
          onUpdateSettings={handleUpdateLmsSettings}
          onDisconnect={handleDisconnectLms}
        />
      )}

      {editingTask && (
        <TaskEditModal
          task={editingTask}
          existingTasks={tasks}
          customCourseMap={customCourseMap}
          onClose={() => setEditingTask(null)}
          onSave={handleSaveEdit}
        />
      )}

      {showDataModal && (
        <DataManagementModal
          tasks={tasks}
          now={now}
          customCourseMap={customCourseMap}
          onClose={() => setShowDataModal(false)}
          onLoadDemo={handleLoadDemo}
          onRestoreBackup={handleRestoreBackup}
          onClearCompleted={handleClearCompleted}
          onResetAll={handleResetAll}
          onShowFeedback={(msg, type) => showToast(msg, type)}
        />
      )}

      {showHciModal && <HciInfoModal onClose={() => setShowHciModal(false)} />}
    </div>
  );
}

export default App;
