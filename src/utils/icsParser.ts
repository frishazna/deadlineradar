import type { DeadlineTask, IcsParseResult } from '../types';
import { pad2 } from './dateUtils';

function unfoldIcsLines(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  const unfolded: string[] = [];

  for (const line of rawLines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else {
      unfolded.push(line);
    }
  }
  return unfolded;
}

function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function parseIcsDate(rawVal: string, paramPart: string): Date | null {
  const clean = rawVal.trim();
  const isDateOnly = /VALUE=DATE\b/i.test(paramPart) || /^\d{8}$/.test(clean);

  const dateMatch = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i);
  if (!dateMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);

  if (isDateOnly || !dateMatch[4]) {
    // Event seharian di CeLOE biasanya batas pengumpulan akhir hari
    return new Date(year, month - 1, day, 23, 59, 0, 0);
  }

  const hour = Number(dateMatch[4]);
  const minute = Number(dateMatch[5] || '0');
  const second = Number(dateMatch[6] || '0');
  const isUtc = Boolean(dateMatch[7]);

  if (isUtc) {
    return new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  }
  return new Date(year, month - 1, day, hour, minute, second);
}

function inferCourseAndTitle(
  summary: string,
  categories: string,
  description: string
): { course: string; title: string } {
  let course = categories ? categories.split(',')[0].trim() : '';
  let title = summary.trim();

  // Bersihkan akhiran standar Moodle/CeLOE
  title = title.replace(/\s+(is due|jatuh tempo|closes)$/i, '').trim();

  // Pola "[KODE] Judul" atau "MK - Judul"
  const bracketMatch = title.match(/^\[([^\]]{2,20})\]\s*(.+)$/);
  if (bracketMatch) {
    if (!course) course = bracketMatch[1].trim();
    title = bracketMatch[2].trim();
  } else {
    const dashMatch = title.match(/^([A-Za-z0-9\s&]{2,28})\s[-–:]\s(.+)$/);
    if (dashMatch && !course) {
      course = dashMatch[1].trim();
      title = dashMatch[2].trim();
    }
  }

  if (!course && description) {
    const descCourse = description.match(/(?:Course|Mata Kuliah|MK)\s*:\s*([^\n]+)/i);
    if (descCourse) {
      course = descCourse[1].trim();
    }
  }

  return {
    course: course || 'CeLOE LMS',
    title: title || 'Tugas CeLOE Tanpa Judul',
  };
}

export function parseIcsContent(icsText: string): IcsParseResult {
  if (!icsText || !icsText.trim()) {
    return {
      tasks: [],
      skippedCount: 0,
      errorMessage: 'File kalender kosong. Pastikan file .ics yang diekspor dari CeLOE berisi jadwal tugas.',
    };
  }

  if (!/BEGIN:VCALENDAR/i.test(icsText)) {
    return {
      tasks: [],
      skippedCount: 0,
      errorMessage: 'Format file tidak dikenali sebagai kalender .ics (tidak ditemukan BEGIN:VCALENDAR).',
    };
  }

  const lines = unfoldIcsLines(icsText);
  const events: Record<string, { val: string; params: string }>[] = [];
  let current: Record<string, { val: string; params: string }> | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (/^BEGIN:VEVENT$/i.test(trimmed)) {
      current = {};
      continue;
    }
    if (/^END:VEVENT$/i.test(trimmed)) {
      if (current) events.push(current);
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const propPart = line.slice(0, colonIdx);
    const valPart = line.slice(colonIdx + 1);
    const semiIdx = propPart.indexOf(';');
    const propName = (semiIdx === -1 ? propPart : propPart.slice(0, semiIdx)).toUpperCase().trim();
    const params = semiIdx === -1 ? '' : propPart.slice(semiIdx + 1);

    current[propName] = { val: valPart, params };
  }

  if (events.length === 0) {
    return {
      tasks: [],
      skippedCount: 0,
      errorMessage: 'Tidak ada jadwal/event tugas (VEVENT) di dalam file .ics ini.',
    };
  }

  const tasks: Omit<DeadlineTask, 'id' | 'completed' | 'createdAt'>[] = [];
  let skippedCount = 0;

  for (const ev of events) {
    const summaryRaw = ev.SUMMARY?.val ? unescapeIcsText(ev.SUMMARY.val) : '';
    const descRaw = ev.DESCRIPTION?.val ? unescapeIcsText(ev.DESCRIPTION.val) : '';
    const catRaw = ev.CATEGORIES?.val ? unescapeIcsText(ev.CATEGORIES.val) : '';
    const uidRaw = ev.UID?.val ? ev.UID.val.trim() : undefined;
    const rawEventUrl = ev.URL?.val ? ev.URL.val.trim() : '';
    const validEventUrl = /^https?:\/\/\S+$/i.test(rawEventUrl) ? rawEventUrl : undefined;

    // Di Moodle/CeLOE, DTEND atau DTSTART menandakan batas waktu tugas
    const dtSource = ev.DTEND ?? ev.DTSTART;
    if (!dtSource) {
      skippedCount += 1;
      continue;
    }

    const parsedDate = parseIcsDate(dtSource.val, dtSource.params);
    if (!parsedDate || Number.isNaN(parsedDate.getTime())) {
      skippedCount += 1;
      continue;
    }

    const { course, title } = inferCourseAndTitle(summaryRaw, catRaw, descRaw);
    const compactNotes = descRaw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(' • ');

    tasks.push({
      title,
      course,
      dueAt: parsedDate.toISOString(),
      source: 'celoe',
      notes: compactNotes || undefined,
      externalUid: uidRaw,
      taskUrl: validEventUrl,
      confidence: 'tinggi',
    });
  }

  return {
    tasks,
    skippedCount,
    errorMessage:
      tasks.length === 0
        ? 'Semua event pada file .ics memiliki tanggal yang tidak dapat dibaca.'
        : null,
  };
}

export function buildSampleCeloeIcs(now: Date = new Date()): string {
  const formatIcsLocal = (d: Date) =>
    `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}00`;

  const plusHours = (h: number, hourOfDay?: number, minOfHour = 59) => {
    const dt = new Date(now.getTime() + h * 3600 * 1000);
    if (hourOfDay !== undefined) {
      dt.setHours(hourOfDay, minOfHour, 0, 0);
    }
    return dt;
  };

  const d1 = plusHours(18, 23, 59);
  const d2 = plusHours(54, 17, 0);
  const d3 = plusHours(120, 23, 59);

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CeLOE Telkom University//Moodle Calendar//ID',
    'BEGIN:VEVENT',
    'UID:celoe-imk-heuristic-001@lms.telkomuniversity.ac.id',
    `DTSTART;TZID=Asia/Jakarta:${formatIcsLocal(d1)}`,
    `DTEND;TZID=Asia/Jakarta:${formatIcsLocal(d1)}`,
    'CATEGORIES:Perancangan Interaksi',
    'SUMMARY:[IMK] Evaluasi Heuristik & Sketsa Wireframe is due',
    'DESCRIPTION:Unggah PDF laporan evaluasi Nielsen 10 Heuristics ke submission CeLOE.',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:celoe-pbo-modul7-002@lms.telkomuniversity.ac.id',
    `DTSTART;TZID=Asia/Jakarta:${formatIcsLocal(d2)}`,
    `DTEND;TZID=Asia/Jakarta:${formatIcsLocal(d2)}`,
    'CATEGORIES:Pemrograman Berorientasi Objek',
    'SUMMARY:Laporan Praktikum Modul 7 - Exception Handling is due',
    'DESCRIPTION:Kumpulkan file .zip project Java dan screenshot output.',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:celoe-basdat-erd-003@lms.telkomuniversity.ac.id',
    `DTSTART;TZID=Asia/Jakarta:${formatIcsLocal(d3)}`,
    `DTEND;TZID=Asia/Jakarta:${formatIcsLocal(d3)}`,
    'CATEGORIES:Basis Data',
    'SUMMARY:Tugas Besar Tahap 1 - Normalisasi & ERD is due',
    'DESCRIPTION:Submit per kelompok oleh perwakilan saja.',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

function escapeIcsValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function buildExportIcsFromTasks(tasks: DeadlineTask[]): string {
  const formatUtc = (dt: Date) =>
    `${dt.getUTCFullYear()}${pad2(dt.getUTCMonth() + 1)}${pad2(dt.getUTCDate())}T${pad2(dt.getUTCHours())}${pad2(dt.getUTCMinutes())}${pad2(dt.getUTCSeconds())}Z`;

  const activeOrAll = tasks.filter((t) => !t.completed);
  const list = activeOrAll.length > 0 ? activeOrAll : tasks;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DeadlineRadar//Ekspor Tugas Mahasiswa//ID',
    'CALSCALE:GREGORIAN',
  ];

  for (const task of list) {
    const dt = new Date(task.dueAt);
    if (Number.isNaN(dt.getTime())) continue;
    const stamp = formatUtc(new Date());
    const dueUtc = formatUtc(dt);
    const uid = task.externalUid || `${task.id}@deadlineradar.local`;
    const sourceLabel =
      task.source === 'celoe' ? 'CeLOE' : task.source === 'whatsapp' ? 'WhatsApp' : 'Manual';
    const desc = [
      `Mata Kuliah: ${task.course}`,
      `Sumber: ${sourceLabel}`,
      task.notes ? `Catatan: ${task.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeIcsValue(uid)}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${dueUtc}`,
      `DTEND:${dueUtc}`,
      `CATEGORIES:${escapeIcsValue(task.course)}`,
      `SUMMARY:${escapeIcsValue(`[${task.course}] ${task.title}`)}`,
      `DESCRIPTION:${escapeIcsValue(desc)}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function normalizeCalendarUrl(
  rawUrl: string
): { ok: true; url: string } | { ok: false; error: string } {
  const cleaned = rawUrl.replace(/[\r\n]+/g, '').trim();
  if (!cleaned) {
    return {
      ok: false,
      error: 'Masukkan link URL kalender dari LMS terlebih dahulu.',
    };
  }

  let normalized = cleaned.replace(/^webcals?:\/\//i, 'https://');
  if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        ok: false,
        error: 'Link harus diawali dengan https://, http://, atau webcal://.',
      };
    }
    if (/\/calendar\/view\.php/i.test(parsed.pathname)) {
      return {
        ok: false,
        error:
          'Link ini adalah halaman kalender (/calendar/view.php). Di CeLOE klik "Export calendar" → "Get calendar URL" agar mendapat link export_execute.php.',
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return {
      ok: false,
      error: 'Format URL tidak valid. Contoh: https://lms.telkomuniversity.ac.id/calendar/export_execute.php?...',
    };
  }
}

export type FetchIcsUrlResult =
  | { ok: true; text: string; resolvedUrl: string }
  | {
      ok: false;
      reason: 'invalid_url' | 'cors_or_network' | 'http_error' | 'invalid_ics';
      message: string;
      resolvedUrl?: string;
    };

export async function fetchIcsFromUrl(rawUrl: string): Promise<FetchIcsUrlResult> {
  const check = normalizeCalendarUrl(rawUrl);
  if (!check.ok) {
    return { ok: false, reason: 'invalid_url', message: check.error };
  }

  // 1. Coba lewat proxy same-origin (/api/lms/fetch-ics) agar bebas blokir CORS LMS
  const proxyController = new AbortController();
  const proxyTimeoutId = globalThis.setTimeout(() => proxyController.abort(), 16000);
  try {
    const proxyRes = await fetch('/api/lms/fetch-ics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: check.url }),
      signal: proxyController.signal,
    });

    const contentType = proxyRes.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const payload = (await proxyRes.json()) as {
        ok?: boolean;
        text?: string;
        resolvedUrl?: string;
        reason?: string;
        message?: string;
      };
      if (payload.ok && typeof payload.text === 'string') {
        return {
          ok: true,
          text: payload.text,
          resolvedUrl: payload.resolvedUrl || check.url,
        };
      }
      const mappedReason =
        payload.reason === 'invalid_url' ||
        payload.reason === 'http_error' ||
        payload.reason === 'invalid_ics'
          ? payload.reason
          : 'cors_or_network';
      return {
        ok: false,
        reason: mappedReason,
        resolvedUrl: payload.resolvedUrl || check.url,
        message: payload.message || 'Gagal mengambil kalender .ics melalui proxy LMS.',
      };
    }
  } catch {
    // Jika proxy tidak tersedia (misal dibuka sebagai file statis murni), lanjut ke fallback CORS
  } finally {
    globalThis.clearTimeout(proxyTimeoutId);
  }

  // 2. Fallback langsung di browser apabila proxy tidak tersedia
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(check.url, {
      method: 'GET',
      mode: 'cors',
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        ok: false,
        reason: 'http_error',
        resolvedUrl: check.url,
        message: `Server LMS mengembalikan status ${res.status}. Pastikan token/link URL kalender masih aktif.`,
      };
    }

    const text = await res.text();
    if (!/BEGIN:VCALENDAR/i.test(text)) {
      return {
        ok: false,
        reason: 'invalid_ics',
        resolvedUrl: check.url,
        message:
          'Link merespons tetapi isinya bukan kalender .ics (kemungkinan halaman login LMS). Gunakan fitur "Buka Link" atau "Integrasi Login LMS".',
      };
    }

    return { ok: true, text, resolvedUrl: check.url };
  } catch {
    return {
      ok: false,
      reason: 'cors_or_network',
      resolvedUrl: check.url,
      message:
        'Browser memblokir pengambilan langsung (kebijakan CORS server LMS) dan endpoint proxy tidak aktif. Jalankan lewat "npm run dev" / "npm run preview" atau unduh .ics via tombol di bawah.',
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
