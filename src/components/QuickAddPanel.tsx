import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Calendar,
  CalendarSync,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Download,
  ExternalLink,
  FileUp,
  Globe,
  Link2,
  Loader2,
  Lock,
  MessageSquareText,
  PenLine,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ConfidenceLevel, DeadlineTask, LmsConnection, SyncMeta } from '../types';
import { type CourseAliasMap, resolveCourseDisplay } from '../utils/courseCatalog';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';
import {
  combineDateTimeToIso,
  formatReadableDate,
  formatSyncStatusTime,
  toLocalDateInput,
} from '../utils/dateUtils';
import {
  buildSampleCeloeIcs,
  fetchIcsFromUrl,
  normalizeCalendarUrl,
  parseIcsContent,
} from '../utils/icsParser';
import { findExactTitleConflict, findMatchingSyncedTask } from '../utils/lmsSync';
import { extractFromWhatsAppText, SAMPLE_WA_MESSAGES } from '../utils/waRegexParser';

export type AddSheetTab = 'whatsapp' | 'ics' | 'manual';
export type CeloeInputMode = 'file' | 'url';

export interface QuickAddPanelProps {
  activeTab: AddSheetTab;
  onTabChange: (tab: AddSheetTab) => void;
  variant: 'sheet' | 'dock' | 'full_ics';
  existingTasks: DeadlineTask[];
  knownCourses: string[];
  customCourseMap?: CourseAliasMap;
  syncMeta?: SyncMeta;
  lmsConnection?: LmsConnection | null;
  now?: Date;
  onAddSingleTask: (task: Omit<DeadlineTask, 'id' | 'completed' | 'createdAt'>) => void;
  onImportIcsTasks: (
    tasks: Omit<DeadlineTask, 'id' | 'completed' | 'createdAt'>[],
    fileName: string
  ) => void;
  onSaveCeloeUrl?: (url: string | null) => void;
  onConnectLmsUrl?: (url: string) => void;
  onDone?: () => void;
}

interface HighlightedSnippetProps {
  text: string;
  dateMatch: string | null;
  timeMatch: string | null;
  courseMatch: string | null;
}

const HighlightedSnippet: React.FC<HighlightedSnippetProps> = ({
  text,
  dateMatch,
  timeMatch,
  courseMatch,
}) => {
  const tokens: { match: string; label: string; cls: string }[] = [];
  if (dateMatch) {
    tokens.push({
      match: dateMatch,
      label: 'Tanggal',
      cls: 'bg-indigo-100 text-indigo-900 border-b-2 border-indigo-400 px-1 rounded',
    });
  }
  if (timeMatch) {
    tokens.push({
      match: timeMatch,
      label: 'Jam',
      cls: 'bg-emerald-100 text-emerald-900 border-b-2 border-emerald-400 px-1 rounded',
    });
  }
  if (courseMatch) {
    tokens.push({
      match: courseMatch,
      label: 'Matkul',
      cls: 'bg-amber-100 text-amber-900 border-b-2 border-amber-400 px-1 rounded',
    });
  }

  if (tokens.length === 0) {
    return <p className="text-xs text-slate-600 leading-relaxed">{text}</p>;
  }

  interface Segment {
    start: number;
    end: number;
    cls?: string;
    label?: string;
  }

  const hits: Segment[] = [];
  const lowerText = text.toLowerCase();

  for (const tk of tokens) {
    const idx = lowerText.indexOf(tk.match.toLowerCase());
    if (idx !== -1) {
      const end = idx + tk.match.length;
      const overlaps = hits.some((h) => !(end <= h.start || idx >= h.end));
      if (!overlaps) {
        hits.push({ start: idx, end, cls: tk.cls, label: tk.label });
      }
    }
  }

  hits.sort((a, b) => a.start - b.start);

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  hits.forEach((hit, i) => {
    if (hit.start > cursor) {
      parts.push(<span key={`plain-${i}`}>{text.slice(cursor, hit.start)}</span>);
    }
    parts.push(
      <mark key={`hit-${i}`} className={hit.cls} title={`Terdeteksi sebagai ${hit.label}`}>
        {text.slice(hit.start, hit.end)}
      </mark>
    );
    cursor = hit.end;
  });
  if (cursor < text.length) {
    parts.push(<span key="tail">{text.slice(cursor)}</span>);
  }

  return <p className="text-xs text-slate-700 leading-relaxed">{parts}</p>;
};

export const QuickAddPanel: React.FC<QuickAddPanelProps> = ({
  activeTab,
  onTabChange,
  variant,
  existingTasks,
  knownCourses,
  customCourseMap = {},
  syncMeta,
  lmsConnection,
  now = new Date(),
  onAddSingleTask,
  onImportIcsTasks,
  onSaveCeloeUrl,
  onConnectLmsUrl,
  onDone,
}) => {
  // --- State Tab WhatsApp ---
  const [waText, setWaText] = useState('');
  const [clipboardFeedback, setClipboardFeedback] = useState<string | null>(null);
  const [waTitle, setWaTitle] = useState('');
  const [waCourse, setWaCourse] = useState('');
  const [waDate, setWaDate] = useState(() => toLocalDateInput(new Date(Date.now() + 86400000)));
  const [waTime, setWaTime] = useState('23:59');
  const [waNotes, setWaNotes] = useState('');
  const [waConfidence, setWaConfidence] = useState<ConfidenceLevel>('perlu_cek');
  const [waWarnings, setWaWarnings] = useState<string[]>([]);
  const [waMatches, setWaMatches] = useState<{
    date: string | null;
    time: string | null;
    course: string | null;
  }>({ date: null, time: null, course: null });

  // --- State Tab CeLOE (.ics & URL LMS) ---
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [celoeMode, setCeloeMode] = useState<CeloeInputMode>('file');
  const [celoeUrl, setCeloeUrl] = useState(() => syncMeta?.savedCeloeUrl ?? '');
  const [rememberCeloeUrl, setRememberCeloeUrl] = useState(true);
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [urlFeedback, setUrlFeedback] = useState<{
    type: 'error' | 'cors' | 'success';
    message: string;
    resolvedUrl?: string;
  } | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [icsFileName, setIcsFileName] = useState<string | null>(null);
  const [icsError, setIcsError] = useState<string | null>(null);
  const [icsSkipped, setIcsSkipped] = useState(0);
  const [icsParsed, setIcsParsed] = useState<
    (Omit<DeadlineTask, 'id' | 'completed' | 'createdAt'> & {
      selected: boolean;
      isDuplicate: boolean;
    })[]
  >([]);

  // --- State Tab Manual ---
  const [manTitle, setManTitle] = useState('');
  const [manCourse, setManCourse] = useState('');
  const [manDate, setManDate] = useState(() => toLocalDateInput(new Date(Date.now() + 86400000)));
  const [manTime, setManTime] = useState('23:59');
  const [manNotes, setManNotes] = useState('');

  const runWaExtraction = (textValue: string) => {
    setWaText(textValue);
    setClipboardFeedback(null);
    const res = extractFromWhatsAppText(textValue);
    setWaTitle(res.title);
    setWaCourse(res.course);
    setWaDate(res.dateStr);
    setWaTime(res.timeStr);
    setWaNotes(res.notes);
    setWaConfidence(res.confidence);
    setWaWarnings(res.warnings);
    setWaMatches({
      date: res.matchedDateText,
      time: res.matchedTimeText,
      course: res.matchedCourseText,
    });
  };

  const resetWaForm = () => {
    setWaText('');
    setWaTitle('');
    setWaCourse('');
    setWaDate(toLocalDateInput(new Date(Date.now() + 86400000)));
    setWaTime('23:59');
    setWaNotes('');
    setWaConfidence('perlu_cek');
    setWaWarnings([]);
    setWaMatches({ date: null, time: null, course: null });
    setClipboardFeedback(null);
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        setClipboardFeedback(
          'Browser tidak mendukung tempel otomatis. Silakan tempel manual (Ctrl+V / tahan lama).'
        );
        return;
      }
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setClipboardFeedback('Clipboard kosong. Salin pesan WhatsApp terlebih dahulu.');
        return;
      }
      runWaExtraction(clip);
      setClipboardFeedback('Pesan berhasil ditempel dan diekstrak.');
    } catch {
      setClipboardFeedback(
        'Izin clipboard dibatasi browser. Silakan tempel langsung ke kotak teks di bawah.'
      );
    }
  };

  const detectSimilarDuplicate = (title: string, dateStr: string): DeadlineTask | undefined => {
    const cleanTitle = title.trim().toLowerCase();
    if (cleanTitle.length < 4) return undefined;
    return existingTasks.find((t) => {
      if (t.completed) return false;
      const sameDay = toLocalDateInput(new Date(t.dueAt)) === dateStr;
      const existingTitle = t.title.toLowerCase();
      return (
        sameDay && (existingTitle.includes(cleanTitle) || cleanTitle.includes(existingTitle))
      );
    });
  };

  const waExactConflict = useMemo(
    () => findExactTitleConflict(existingTasks, waTitle),
    [existingTasks, waTitle]
  );
  const waSimilarDuplicate = useMemo(
    () => (waExactConflict ? undefined : detectSimilarDuplicate(waTitle, waDate)),
    [waTitle, waDate, existingTasks, waExactConflict]
  );
  const manExactConflict = useMemo(
    () => findExactTitleConflict(existingTasks, manTitle),
    [existingTasks, manTitle]
  );
  const manSimilarDuplicate = useMemo(
    () => (manExactConflict ? undefined : detectSimilarDuplicate(manTitle, manDate)),
    [manTitle, manDate, existingTasks, manExactConflict]
  );

  const handleSaveWa = (e: React.FormEvent) => {
    e.preventDefault();
    const iso = combineDateTimeToIso(waDate, waTime);
    if (!waTitle.trim() || !iso || waExactConflict) return;

    onAddSingleTask({
      title: waTitle.trim(),
      course: waCourse.trim() || 'Grup Kelas WA',
      dueAt: iso,
      source: 'whatsapp',
      notes: waNotes.trim() || undefined,
      rawSnippet: waText.trim() || undefined,
      confidence: waConfidence,
    });
    resetWaForm();
    onDone?.();
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    const iso = combineDateTimeToIso(manDate, manTime);
    if (!manTitle.trim() || !iso || manExactConflict) return;

    onAddSingleTask({
      title: manTitle.trim(),
      course: manCourse.trim() || 'Umum',
      dueAt: iso,
      source: 'manual',
      notes: manNotes.trim() || undefined,
      confidence: 'tinggi',
    });
    setManTitle('');
    setManNotes('');
    onDone?.();
  };

  const processIcsText = (rawText: string, fileName: string) => {
    setIcsFileName(fileName);
    const result = parseIcsContent(rawText);
    setIcsSkipped(result.skippedCount);
    setIcsError(result.errorMessage);

    const mapped = result.tasks.map((task) => {
      const matched = findMatchingSyncedTask(existingTasks, task);
      const isDuplicate = Boolean(matched);
      return {
        ...task,
        isDuplicate,
        selected: !isDuplicate,
      };
    });

    setIcsParsed(mapped);
  };

  const readLocalIcsFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith('.ics')) {
      setIcsError('File harus berformat .ics (ekspor kalender dari CeLOE).');
      setIcsParsed([]);
      setIcsFileName(file.name);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      processIcsText(String(reader.result ?? ''), file.name);
    };
    reader.onerror = () => {
      setIcsError('Gagal membaca file dari perangkat. Silakan coba lagi.');
    };
    reader.readAsText(file);
  };

  const handleIcsFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    readLocalIcsFile(file);
    e.target.value = '';
  };

  const handleDropIcsFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      readLocalIcsFile(file);
    }
  };

  const handleLoadSampleIcs = () => {
    const sampleText = buildSampleCeloeIcs(new Date());
    processIcsText(sampleText, 'contoh-kalender-celoe.ics');
  };

  const handleDownloadSampleIcs = () => {
    const sampleText = buildSampleCeloeIcs(new Date());
    const blob = new Blob([sampleText], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'contoh-kalender-celoe.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  const liveIcsItems = useMemo(() => {
    return icsParsed.map((item) => {
      const matched = findMatchingSyncedTask(existingTasks, item);
      const isDuplicate = Boolean(matched);
      const hasChanges = Boolean(
        matched &&
          (matched.title !== item.title ||
            matched.course !== item.course ||
            matched.dueAt !== item.dueAt ||
            (item.notes && matched.notes !== item.notes) ||
            (item.taskUrl && matched.taskUrl !== item.taskUrl))
      );
      return {
        ...item,
        isDuplicate,
        hasChanges,
        // Item yang sudah ada di radar tidak pernah bisa dicentang untuk ditambah baru
        selected: isDuplicate ? false : item.selected,
      };
    });
  }, [icsParsed, existingTasks]);

  const newIcsItems = useMemo(
    () => liveIcsItems.filter((item) => !item.isDuplicate),
    [liveIcsItems]
  );
  const changedDuplicateItems = useMemo(
    () => liveIcsItems.filter((item) => item.isDuplicate && item.hasChanges),
    [liveIcsItems]
  );
  const selectedIcsCount = liveIcsItems.filter((t) => !t.isDuplicate && t.selected).length;

  const handleConfirmImportIcs = () => {
    const chosen = liveIcsItems
      .filter((t) => !t.isDuplicate && t.selected)
      .map(({ selected: _s, isDuplicate: _d, hasChanges: _h, ...rest }) => rest);
    if (chosen.length === 0) return;
    onImportIcsTasks(chosen, icsFileName || 'kalender-celoe.ics');
    setIcsParsed([]);
    setIcsFileName(null);
    setIcsError(null);
    setUrlFeedback(null);
    onDone?.();
  };

  const handleReplaceChangedIcs = () => {
    const changedOnly = changedDuplicateItems.map(
      ({ selected: _s, isDuplicate: _d, hasChanges: _h, ...rest }) => rest
    );
    if (changedOnly.length === 0) return;
    onImportIcsTasks(changedOnly, icsFileName || 'kalender-celoe.ics');
    setIcsParsed([]);
    setIcsFileName(null);
    setIcsError(null);
    setUrlFeedback(null);
    onDone?.();
  };

  const normalizedUrlPreview = useMemo(() => normalizeCalendarUrl(celoeUrl), [celoeUrl]);
  const isUrlAlreadySynced = Boolean(
    lmsConnection?.connected &&
      lmsConnection.mode === 'ics_url' &&
      normalizedUrlPreview.ok &&
      lmsConnection.icsFeedUrl &&
      lmsConnection.icsFeedUrl === normalizedUrlPreview.url
  );

  const handleFetchFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setUrlFeedback(null);
    setIcsError(null);
    setIsFetchingUrl(true);

    const check = normalizeCalendarUrl(celoeUrl);
    if (check.ok && rememberCeloeUrl) {
      onSaveCeloeUrl?.(check.url);
    }

    const result = await fetchIcsFromUrl(celoeUrl);
    setIsFetchingUrl(false);

    if (!result.ok) {
      setIcsParsed([]);
      setUrlFeedback({
        type:
          result.reason === 'cors_or_network' || result.reason === 'invalid_ics'
            ? 'cors'
            : 'error',
        message: result.message,
        resolvedUrl: result.resolvedUrl,
      });
      return;
    }

    let labelName = 'kalender-url-lms.ics';
    try {
      const host = new URL(result.resolvedUrl).hostname;
      labelName = `URL (${host})`;
    } catch {
      // gunakan fallback nama label
    }

    processIcsText(result.text, labelName);
    setUrlFeedback({
      type: 'success',
      message: 'Kalender berhasil diambil dari URL! Periksa jadwal di pratinjau sebelum impor.',
      resolvedUrl: result.resolvedUrl,
    });
  };

  const renderConfidenceBadge = (conf: ConfidenceLevel) => {
    if (conf === 'tinggi') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
          <ShieldCheck className="w-3.5 h-3.5" />
          Akurasi Tinggi
        </span>
      );
    }
    if (conf === 'sedang') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
          <AlertTriangle className="w-3.5 h-3.5" />
          Akurasi Sedang
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800">
        <AlertTriangle className="w-3.5 h-3.5" />
        Perlu Periksa
      </span>
    );
  };

  const applyDatePreset = (offsetDays: number, target: 'manual' | 'wa') => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const formatted = toLocalDateInput(d);
    if (target === 'manual') {
      setManDate(formatted);
    } else {
      setWaDate(formatted);
    }
  };

  const renderTabButton = (
    tab: AddSheetTab,
    label: string,
    icon: React.ReactNode,
    badge?: string
  ) => {
    const active = activeTab === tab;
    return (
      <button
        type="button"
        onClick={() => onTabChange(tab)}
        className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
          active
            ? 'bg-slate-900 text-white shadow-xs'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
        }`}
      >
        {icon}
        <span className="truncate">{label}</span>
        {badge && (
          <span
            className={`text-[9px] px-1.5 py-0.2 rounded-full ${
              active ? 'bg-indigo-500 text-white' : 'bg-indigo-100 text-indigo-700'
            }`}
          >
            {badge}
          </span>
        )}
      </button>
    );
  };

  const renderIcsDropzone = () => (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".ics,text/calendar"
        onChange={handleIcsFileChange}
        className="hidden"
      />
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={handleDropIcsFile}
        className={`rounded-2xl border-2 border-dashed p-5 text-center space-y-2.5 transition-colors ${
          isDraggingOver
            ? 'border-indigo-500 bg-indigo-50/70'
            : 'border-slate-300 bg-slate-50 hover:border-indigo-300'
        }`}
      >
        <div className="w-11 h-11 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center mx-auto">
          <FileUp className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs font-semibold text-slate-800">
            {icsFileName
              ? `File dipilih: ${icsFileName}`
              : 'Seret & lepas file .ics CeLOE di sini, atau pilih dari komputer lokal'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Semua data diproses langsung di browser, tanpa dikirim ke server.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Pilih File .ics dari Komputer</span>
          </button>
          <button
            type="button"
            onClick={handleLoadSampleIcs}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
            <span>Coba Contoh .ics</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleDownloadSampleIcs}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
        >
          <Download className="w-3 h-3" />
          <span>Unduh file contoh-kalender-celoe.ics untuk uji upload</span>
        </button>
      </div>
    </>
  );

  const renderIcsPreview = () => (
    <>
      {icsError && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-800">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
          <span>{icsError}</span>
        </div>
      )}

      {liveIcsItems.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-bold text-slate-800">
              Pratinjau Jadwal Ditemukan ({liveIcsItems.length} Event)
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {icsSkipped > 0 && (
                <span className="text-[11px] text-amber-700">
                  {icsSkipped} dilewati (tanggal invalid)
                </span>
              )}
              {newIcsItems.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    setIcsParsed((prev) => {
                      const allNewSelected = liveIcsItems
                        .filter((p) => !p.isDuplicate)
                        .every((p) => p.selected);
                      return prev.map((p, i) =>
                        liveIcsItems[i]?.isDuplicate ? { ...p, selected: false } : { ...p, selected: !allNewSelected }
                      );
                    })
                  }
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  {newIcsItems.every((p) => p.selected) ? 'Batal Pilih Baru' : 'Pilih Semua Baru'}
                </button>
              ) : (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                  Semua sudah ada
                </span>
              )}
            </div>
          </div>

          {newIcsItems.length === 0 && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-[11px] text-amber-900">
              <Lock className="w-3.5 h-3.5 shrink-0 text-amber-700 mt-0.5" />
              <span>
                Semua jadwal dari sumber ini sudah terdaftar di radar
                {lmsConnection?.connected ? ' / sudah tersinkronisasi dengan LMS' : ''}. Jadwal
                yang sama dikunci agar tidak terjadi duplikat.
              </span>
            </div>
          )}

          <div
            className={`space-y-2 overflow-y-auto thin-scrollbar pr-1 ${
              variant === 'full_ics' ? 'max-h-[380px]' : 'max-h-56'
            }`}
          >
            {liveIcsItems.map((item, idx) => {
              const courseInfo = resolveCourseDisplay(item.course, customCourseMap);
              return (
              <label
                key={`${item.externalUid ?? idx}`}
                className={`flex items-start gap-2.5 p-2.5 rounded-2xl border transition-colors ${
                  item.isDuplicate
                    ? 'border-slate-200 bg-slate-50/90 opacity-75 cursor-not-allowed'
                    : item.selected
                      ? 'border-indigo-300 bg-indigo-50/40 cursor-pointer'
                      : 'border-slate-200 bg-white cursor-pointer'
                }`}
              >
                <input
                  type="checkbox"
                  checked={!item.isDuplicate && item.selected}
                  disabled={item.isDuplicate}
                  onChange={() => {
                    if (item.isDuplicate) return;
                    setIcsParsed((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, selected: !p.selected } : p))
                    );
                  }}
                  className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                      {courseInfo.raw}
                    </span>
                    {courseInfo.isCodeOnly && courseInfo.courseName && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">
                        {courseInfo.courseName}
                      </span>
                    )}
                    {item.isDuplicate ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                        <Lock className="w-2.5 h-2.5" />
                        {lmsConnection?.connected
                          ? 'Sudah tersinkronisasi'
                          : 'Sudah ada di radar'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        Baru
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-slate-900 mt-0.5 truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {formatReadableDate(new Date(item.dueAt))}
                  </div>
                </div>
              </label>
              );
            })}
          </div>

          {changedDuplicateItems.length > 0 && (
            <button
              type="button"
              onClick={handleReplaceChangedIcs}
              className="w-full py-2 px-4 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                Perbarui (Replace) {changedDuplicateItems.length} Jadwal yang Berubah Tanpa Duplikat
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={selectedIcsCount === 0}
            onClick={handleConfirmImportIcs}
            className="w-full py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>
              {newIcsItems.length === 0
                ? 'Semua Jadwal Sudah Ada di Radar'
                : `Impor ${selectedIcsCount} Tugas Baru ke Radar`}
            </span>
          </button>
        </div>
      )}
    </>
  );

  const renderCeloeGuide = () => (
    <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200 p-3.5 text-xs text-indigo-950 space-y-1.5">
      <div className="font-bold text-indigo-900">
        {celoeMode === 'url'
          ? 'Cara mendapatkan Link URL Kalender di CeLOE / Moodle:'
          : 'Panduan Ekspor File Kalender CeLOE (3 Langkah):'}
      </div>
      {celoeMode === 'url' ? (
        <p className="text-[11px] leading-relaxed text-indigo-900/90">
          1. Masuk ke <strong>CeLOE &rarr; Calendar &rarr; Export calendar</strong>
          <br />
          2. Pilih <em>All events</em> &amp; rentang waktu, lalu klik{' '}
          <strong>Get calendar URL</strong>
          <br />
          3. Salin link URL tersebut dan tempel di kolom bawah (mendukung <code>https://</code> &amp;{' '}
          <code>webcal://</code>)
        </p>
      ) : (
        <p className="text-[11px] leading-relaxed text-indigo-900/90">
          1. Masuk ke <strong>CeLOE &rarr; Calendar &rarr; Export calendar</strong>
          <br />
          2. Pilih <em>All events</em> &amp; rentang <em>This month</em> /{' '}
          <em>Recent and next 60 days</em>
          <br />
          3. Klik <strong>Export</strong> lalu unggah atau seret file <code>.ics</code> di sini
        </p>
      )}
    </div>
  );

  const renderCeloeModeSwitch = () => (
    <div className="p-1 rounded-xl bg-slate-100 border border-slate-200/80 grid grid-cols-2 gap-1">
      <button
        type="button"
        onClick={() => {
          setCeloeMode('file');
          setUrlFeedback(null);
        }}
        className={`py-1.5 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
          celoeMode === 'file'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <Upload className="w-3.5 h-3.5 text-indigo-600" />
        <span>Upload File .ics</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setCeloeMode('url');
          setIcsError(null);
        }}
        className={`py-1.5 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
          celoeMode === 'url'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <Link2 className="w-3.5 h-3.5 text-sky-600" />
        <span>Link URL LMS</span>
      </button>
    </div>
  );

  const renderUrlInputBox = () => (
    <form onSubmit={handleFetchFromUrl} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`celoe-url-${variant}`} className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          <Globe className="w-4 h-4 text-sky-600" />
          <span>Tempel Link URL Kalender LMS</span>
        </label>
        {syncMeta?.savedCeloeUrl && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
            <BookmarkCheck className="w-3 h-3" />
            URL tersimpan
          </span>
        )}
      </div>

      {lmsConnection?.connected && (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2 text-[11px] text-emerald-900">
          <Lock className="w-3.5 h-3.5 shrink-0 text-emerald-700 mt-0.5" />
          <span>
            {isUrlAlreadySynced
              ? 'URL kalender ini sudah tersinkronisasi otomatis dengan Radar. Jadwal yang sama terkunci agar tidak bisa ditambahkan ulang.'
              : `Akun LMS sudah terhubung & tersinkronisasi (${lmsConnection.siteName}). Jadwal yang sudah ada di radar tidak akan terduplikasi.`}
          </span>
        </div>
      )}

      {syncMeta?.savedCeloeUrl && celoeUrl !== syncMeta.savedCeloeUrl && (
        <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-indigo-50 border border-indigo-200">
          <button
            type="button"
            onClick={() => {
              setCeloeUrl(syncMeta.savedCeloeUrl || '');
              setUrlFeedback(null);
            }}
            className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 truncate cursor-pointer"
          >
            + Gunakan URL LMS tersimpan
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveCeloeUrl?.(null);
              setCeloeUrl('');
            }}
            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
            title="Hapus URL tersimpan"
            aria-label="Hapus URL tersimpan"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <input
        id={`celoe-url-${variant}`}
        type="text"
        value={celoeUrl}
        onChange={(e) => {
          setCeloeUrl(e.target.value);
          setUrlFeedback(null);
        }}
        placeholder="https://lms.kampus.ac.id/calendar/export_execute.php?userid=... atau webcal://..."
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
      />

      <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={rememberCeloeUrl}
          onChange={(e) => setRememberCeloeUrl(e.target.checked)}
          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
        />
        <span>Simpan URL kalender ini di browser untuk sinkronisasi berikutnya</span>
      </label>

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={isFetchingUrl || !celoeUrl.trim()}
          className="flex-1 min-w-[180px] py-2.5 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {isFetchingUrl ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Mengambil kalender...</span>
            </>
          ) : (
            <>
              <CalendarSync className="w-3.5 h-3.5" />
              <span>Ambil &amp; Pratinjau Jadwal</span>
            </>
          )}
        </button>

        {normalizedUrlPreview.ok && (
          <a
            href={normalizedUrlPreview.url}
            target="_blank"
            rel="noopener noreferrer"
            className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            title="Unduh file .ics langsung lewat tab browser"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Buka Link</span>
          </a>
        )}
      </div>

      {urlFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs space-y-2 ${
            urlFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : urlFeedback.type === 'cors'
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {urlFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  urlFeedback.type === 'cors' ? 'text-amber-600' : 'text-rose-600'
                }`}
              />
            )}
            <span className="text-[11px] leading-relaxed">{urlFeedback.message}</span>
          </div>

          {urlFeedback.type === 'success' && onConnectLmsUrl && urlFeedback.resolvedUrl && (
            <div className="pt-1 flex flex-wrap gap-2">
              {isUrlAlreadySynced ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-semibold">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Auto-Sync URL Ini Sudah Aktif (Anti-Duplikat)</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onConnectLmsUrl(urlFeedback.resolvedUrl!)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Aktifkan Auto-Sync Berkala untuk URL Ini</span>
                </button>
              )}
            </div>
          )}

          {urlFeedback.type === 'cors' && (
            <div className="flex flex-wrap gap-2 pt-1">
              {urlFeedback.resolvedUrl && (
                <a
                  href={urlFeedback.resolvedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh .ics via Tab Baru</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setCeloeMode('file')}
                className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-950 text-[11px] font-semibold cursor-pointer"
              >
                Upload File .ics Hasil Unduhan
              </button>
            </div>
          )}
        </div>
      )}
    </form>
  );

  // Mode Workspace Full-Screen CeLOE (.ics / URL) untuk Desktop (sesuai Figma Desktop 02)
  if (variant === 'full_ics') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          {renderCeloeModeSwitch()}
          {celoeMode === 'file' ? renderIcsDropzone() : renderUrlInputBox()}
          {renderIcsPreview()}
        </div>

        <div className="lg:col-span-5 space-y-4">
          {renderCeloeGuide()}

          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">Status Sinkronisasi CeLOE</span>
              <CalendarSync className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-xs text-slate-600 space-y-1">
              <p>
                Terakhir impor:{' '}
                <strong className="text-slate-900">
                  {syncMeta?.lastCeloeImportAt
                    ? formatSyncStatusTime(syncMeta.lastCeloeImportAt, now)
                    : 'Belum pernah'}
                </strong>
              </p>
              {syncMeta?.lastCeloeFileName && (
                <p className="text-[11px] text-slate-500">
                  Sumber terakhir: <code>{syncMeta.lastCeloeFileName}</code>
                </p>
              )}
              {syncMeta?.savedCeloeUrl && (
                <p className="text-[11px] text-slate-500 truncate">
                  URL tersimpan: <code>{syncMeta.savedCeloeUrl}</code>
                </p>
              )}
            </div>
            <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
              <strong>Pencegahan Duplikat Otomatis:</strong> Baik lewat <em>Upload File .ics</em>{' '}
              maupun <em>Link URL LMS</em>, event yang memiliki <code>UID</code> sama atau judul +
              tanggal identik ditandai otomatis sebagai <em>Sudah ada di radar</em>.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Sub-bar Tab Sumber Input */}
      <div className="p-1 bg-slate-100 rounded-2xl flex items-center gap-1">
        {renderTabButton(
          'whatsapp',
          'Tempel WA',
          <MessageSquareText className="w-3.5 h-3.5" />,
          'Cepat'
        )}
        {renderTabButton('ics', 'CeLOE (.ics/URL)', <Calendar className="w-3.5 h-3.5" />)}
        {renderTabButton('manual', 'Manual', <PenLine className="w-3.5 h-3.5" />)}
      </div>

      {/* ================= TAB 1: TEMPEL PESAN WHATSAPP ================= */}
      {activeTab === 'whatsapp' && (
        <form onSubmit={handleSaveWa} className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold text-slate-600">
                Coba contoh pesan grup kelas:
              </span>
              <button
                type="button"
                onClick={handlePasteFromClipboard}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Tempel Clipboard</span>
              </button>
            </div>
            <HorizontalScrollStrip
              contentClassName="flex gap-1.5"
              ariaLabel="Contoh pesan WhatsApp"
            >
              {SAMPLE_WA_MESSAGES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => runWaExtraction(sample.text)}
                  className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors cursor-pointer"
                >
                  + {sample.label}
                </button>
              ))}
            </HorizontalScrollStrip>
          </div>

          <div>
            <label htmlFor={`wa-textarea-${variant}`} className="block text-xs font-semibold text-slate-700 mb-1">
              Pesan WhatsApp dari grup kelas / dosen
            </label>
            <textarea
              id={`wa-textarea-${variant}`}
              rows={3}
              value={waText}
              onChange={(e) => runWaExtraction(e.target.value)}
              placeholder='Contoh: "Guys jangan lupa tugas Perancangan Interaksi dikumpul besok jam 23.59 di CeLOE"'
              className="w-full rounded-2xl border border-slate-300 px-3 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
            {clipboardFeedback && (
              <p className="mt-1 text-[11px] text-indigo-700">{clipboardFeedback}</p>
            )}
          </div>

          {waText.trim().length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  Hasil Deteksi Regex Lokal
                </span>
                {renderConfidenceBadge(waConfidence)}
              </div>

              <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                <HighlightedSnippet
                  text={waText.trim()}
                  dateMatch={waMatches.date}
                  timeMatch={waMatches.time}
                  courseMatch={waMatches.course}
                />
                <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100 text-[10px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-xs bg-indigo-400" /> Tanggal
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-xs bg-emerald-400" /> Jam
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-xs bg-amber-400" /> Matkul
                  </span>
                </div>
              </div>

              {waWarnings.length > 0 && (
                <ul className="space-y-1">
                  {waWarnings.map((w, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="space-y-2.5 pt-1 border-t border-slate-100">
            <div className="text-xs font-bold text-slate-800">
              Periksa &amp; Sesuaikan Sebelum Simpan
            </div>

            <div>
              <label htmlFor={`wa-title-${variant}`} className="block text-[11px] font-medium text-slate-600 mb-1">
                Judul Tugas <span className="text-rose-500">*</span>
              </label>
              <input
                id={`wa-title-${variant}`}
                type="text"
                required
                value={waTitle}
                onChange={(e) => setWaTitle(e.target.value)}
                placeholder="Mis. Wireframe Low-Fi / Kuis Kalkulus"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label htmlFor={`wa-course-${variant}`} className="block text-[11px] font-medium text-slate-600 mb-1">
                Mata Kuliah
              </label>
              <input
                id={`wa-course-${variant}`}
                type="text"
                value={waCourse}
                onChange={(e) => setWaCourse(e.target.value)}
                placeholder="Mis. Perancangan Interaksi"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {knownCourses.length > 0 && (
                <HorizontalScrollStrip
                  className="mt-1.5"
                  contentClassName="flex gap-1.5"
                  ariaLabel="Pilihan cepat mata kuliah"
                >
                  {knownCourses.map((c) => {
                    const info = resolveCourseDisplay(c, customCourseMap);
                    return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setWaCourse(c)}
                      className="shrink-0 px-2 py-0.5 rounded-lg text-[10px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                    >
                      {info.displayLabel}
                    </button>
                    );
                  })}
                </HorizontalScrollStrip>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor={`wa-date-${variant}`} className="block text-[11px] font-medium text-slate-600 mb-1">
                  Tanggal Tenggat <span className="text-rose-500">*</span>
                </label>
                <input
                  id={`wa-date-${variant}`}
                  type="date"
                  required
                  value={waDate}
                  onChange={(e) => setWaDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label htmlFor={`wa-time-${variant}`} className="block text-[11px] font-medium text-slate-600 mb-1">
                  Jam Tenggat
                </label>
                <input
                  id={`wa-time-${variant}`}
                  type="time"
                  value={waTime}
                  onChange={(e) => setWaTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {waExactConflict && (
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-[11px] text-rose-900">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span>
                  Jadwal dengan nama <strong>{waExactConflict.title}</strong> sudah ada di radar.
                  Tidak dapat menambahkan jadwal dengan nama yang sama.
                </span>
              </div>
            )}

            {waSimilarDuplicate && (
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  Terdeteksi tugas mirip di radar: <strong>{waSimilarDuplicate.title}</strong>. Kamu
                  tetap bisa menyimpan jika ini tugas berbeda.
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={!waTitle.trim() || !waDate || Boolean(waExactConflict)}
              className="w-full py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              {waExactConflict ? 'Jadwal Sudah Ada di Radar' : 'Simpan ke Radar Prioritas'}
            </button>
          </div>
        </form>
      )}

      {/* ================= TAB 2: IMPOR CELOE (.ICS / LINK URL) ================= */}
      {activeTab === 'ics' && (
        <div className="space-y-3.5">
          {renderCeloeModeSwitch()}
          {renderCeloeGuide()}
          {celoeMode === 'file' ? renderIcsDropzone() : renderUrlInputBox()}
          {renderIcsPreview()}
        </div>
      )}

      {/* ================= TAB 3: INPUT MANUAL ================= */}
      {activeTab === 'manual' && (
        <form onSubmit={handleSaveManual} className="space-y-3">
          <div>
            <label htmlFor={`man-title-${variant}`} className="block text-xs font-semibold text-slate-700 mb-1">
              Judul Tugas / Ujian <span className="text-rose-500">*</span>
            </label>
            <input
              id={`man-title-${variant}`}
              type="text"
              required
              value={manTitle}
              onChange={(e) => setManTitle(e.target.value)}
              placeholder="Mis. Presentasi Studi Kasus Heuristic Evaluation"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor={`man-course-${variant}`} className="block text-xs font-semibold text-slate-700 mb-1">
              Mata Kuliah
            </label>
            <input
              id={`man-course-${variant}`}
              type="text"
              value={manCourse}
              onChange={(e) => setManCourse(e.target.value)}
              placeholder="Mis. Perancangan Interaksi"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {knownCourses.length > 0 && (
              <HorizontalScrollStrip
                className="mt-1.5"
                contentClassName="flex gap-1.5"
                ariaLabel="Pilihan cepat mata kuliah manual"
              >
                {knownCourses.map((c) => {
                  const info = resolveCourseDisplay(c, customCourseMap);
                  return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setManCourse(c)}
                    className="shrink-0 px-2 py-0.5 rounded-lg text-[10px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                  >
                    {info.displayLabel}
                  </button>
                  );
                })}
              </HorizontalScrollStrip>
            )}
          </div>

          <div>
            <span className="block text-[11px] font-medium text-slate-600 mb-1">
              Pintasan tanggal cepat:
            </span>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {[
                { label: 'Hari Ini', offset: 0 },
                { label: 'Besok', offset: 1 },
                { label: 'Lusa', offset: 2 },
                { label: '+7 Hari', offset: 7 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyDatePreset(preset.offset, 'manual')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor={`man-date-${variant}`} className="block text-[11px] font-medium text-slate-600 mb-1">
                  Tanggal <span className="text-rose-500">*</span>
                </label>
                <input
                  id={`man-date-${variant}`}
                  type="date"
                  required
                  value={manDate}
                  onChange={(e) => setManDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label htmlFor={`man-time-${variant}`} className="block text-[11px] font-medium text-slate-600 mb-1">
                  Jam
                </label>
                <input
                  id={`man-time-${variant}`}
                  type="time"
                  value={manTime}
                  onChange={(e) => setManTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor={`man-notes-${variant}`} className="block text-xs font-semibold text-slate-700 mb-1">
              Catatan (opsional)
            </label>
            <textarea
              id={`man-notes-${variant}`}
              rows={2}
              value={manNotes}
              onChange={(e) => setManNotes(e.target.value)}
              placeholder="Link submission, ruang kelas, atau pembagian kelompok..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {manExactConflict && (
            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-[11px] text-rose-900">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              <span>
                Jadwal dengan nama <strong>{manExactConflict.title}</strong> sudah ada di radar.
                Tidak dapat menambahkan jadwal dengan nama yang sama.
              </span>
            </div>
          )}

          {manSimilarDuplicate && (
            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                Ada tugas mirip pada tanggal yang sama: <strong>{manSimilarDuplicate.title}</strong>.
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={!manTitle.trim() || !manDate || Boolean(manExactConflict)}
            className="w-full py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            {manExactConflict ? 'Jadwal Sudah Ada di Radar' : 'Tambahkan Tugas Manual'}
          </button>
        </form>
      )}
    </div>
  );
};
