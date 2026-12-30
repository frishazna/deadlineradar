import type { ConfidenceLevel, WhatsAppExtractionResult } from '../types';
import { pad2, toLocalDateInput } from './dateUtils';

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  januari: 0,
  january: 0,
  feb: 1,
  februari: 1,
  february: 1,
  mar: 2,
  maret: 2,
  march: 2,
  apr: 3,
  april: 3,
  mei: 4,
  may: 4,
  jun: 5,
  juni: 5,
  june: 5,
  jul: 6,
  juli: 6,
  july: 6,
  agu: 7,
  agustus: 7,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  des: 11,
  desember: 11,
  dec: 11,
  december: 11,
};

const WEEKDAY_MAP: Record<string, number> = {
  minggu: 0,
  ahad: 0,
  senin: 1,
  selasa: 2,
  rabu: 3,
  kamis: 4,
  jumat: 5,
  "jum'at": 5,
  sabtu: 6,
};

function resolveUpcomingWeekday(targetDay: number, forceNextWeek: boolean, now: Date): Date {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const currentDay = base.getDay();
  let diff = (targetDay - currentDay + 7) % 7;
  if (diff === 0 && forceNextWeek) diff = 7;
  if (forceNextWeek && diff > 0 && diff < 7) diff += 7;
  base.setDate(base.getDate() + diff);
  return base;
}

function extractDateFromText(
  text: string,
  now: Date
): { date: Date | null; matchedText: string | null; isExact: boolean } {
  // 1. Tanggal ISO YYYY-MM-DD
  const isoMatch = text.match(/\b(20\d{2})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    const dt = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return { date: dt, matchedText: isoMatch[0], isExact: true };
  }

  // 2. Tanggal Indonesia dengan nama bulan: "18 Des", "18 Desember 2026", "tgl 5 Jan"
  const monthNamesRegex = Object.keys(MONTH_MAP).join('|');
  const namedDateRegex = new RegExp(
    `\\b(?:(?:tgl|tanggal)\\s+)?(0?[1-9]|[12]\\d|3[01])\\s+(${monthNamesRegex})(?:\\s+(20\\d{2}))?\\b`,
    'i'
  );
  const namedMatch = text.match(namedDateRegex);
  if (namedMatch) {
    const day = Number(namedMatch[1]);
    const month = MONTH_MAP[namedMatch[2].toLowerCase()];
    let year = namedMatch[3] ? Number(namedMatch[3]) : now.getFullYear();
    let candidate = new Date(year, month, day);
    // Jika tanpa tahun dan sudah lewat lebih dari 30 hari, anggap tahun depan
    if (!namedMatch[3] && candidate.getTime() < now.getTime() - 30 * 86400000) {
      year += 1;
      candidate = new Date(year, month, day);
    }
    return { date: candidate, matchedText: namedMatch[0], isExact: true };
  }

  // 3. Format numerik DD/MM/YYYY atau DD/MM atau DD-MM
  const numericRegex = /\b(?:(?:tgl|tanggal)\s+)?(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])(?:[\/\-](20\d{2}|\d{2}))?\b/i;
  const numMatch = text.match(numericRegex);
  if (numMatch) {
    const day = Number(numMatch[1]);
    const month = Number(numMatch[2]) - 1;
    let year = now.getFullYear();
    if (numMatch[3]) {
      year = numMatch[3].length === 2 ? 2000 + Number(numMatch[3]) : Number(numMatch[3]);
    }
    let candidate = new Date(year, month, day);
    if (!numMatch[3] && candidate.getTime() < now.getTime() - 30 * 86400000) {
      candidate = new Date(year + 1, month, day);
    }
    return { date: candidate, matchedText: numMatch[0], isExact: true };
  }

  // 4. Relatif: hari ini / besok / lusa
  const relMatch = text.match(/\b(hari\s+ini|hr\s+ini|nanti\s+malam|mlm\s+ini|besok|bsk|lusa)\b/i);
  if (relMatch) {
    const token = relMatch[1].toLowerCase().replace(/\s+/g, ' ');
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (token === 'besok' || token === 'bsk') {
      dt.setDate(dt.getDate() + 1);
    } else if (token === 'lusa') {
      dt.setDate(dt.getDate() + 2);
    }
    return { date: dt, matchedText: relMatch[0], isExact: true };
  }

  // 5. Nama hari: Senin, Selasa, ..., Jumat depan
  const weekdayRegex = /\b(senin|selasa|rabu|kamis|jum'?at|sabtu|minggu|ahad)(?:\s+(ini|depan|besok))?\b/i;
  const wdMatch = text.match(weekdayRegex);
  if (wdMatch) {
    const dayKey = wdMatch[1].toLowerCase();
    const modifier = (wdMatch[2] || '').toLowerCase();
    const targetDay = WEEKDAY_MAP[dayKey];
    if (targetDay !== undefined) {
      const dt = resolveUpcomingWeekday(targetDay, modifier === 'depan', now);
      return { date: dt, matchedText: wdMatch[0], isExact: false };
    }
  }

  return { date: null, matchedText: null, isExact: false };
}

function extractTimeFromText(text: string): { timeStr: string | null; matchedText: string | null } {
  // 1. "jam 23.59", "pukul 13:00 WIB", "pkl 08.30", "23:59", "23.59 WIB"
  const explicitTimeRegex =
    /\b(?:(?:jam|pukul|pkl)\s*)?([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*(wib|wita|wit|pagi|siang|sore|malam|mlm))?\b/i;
  const m1 = text.match(explicitTimeRegex);
  if (m1) {
    let hour = Number(m1[1]);
    const minute = Number(m1[2]);
    const period = (m1[3] || '').toLowerCase();
    if ((period === 'sore' || period === 'malam' || period === 'mlm' || period === 'siang') && hour < 12) {
      if (!(period === 'siang' && hour === 11)) {
        hour += 12;
      }
    }
    return { timeStr: `${pad2(hour)}:${pad2(minute)}`, matchedText: m1[0] };
  }

  // 2. "jam 9 malam", "pukul 2 siang", "jam 10 WIB"
  const hourOnlyRegex = /\b(?:jam|pukul|pkl)\s*([01]?\d|2[0-3])(?:\s*(wib|wita|wit|pagi|siang|sore|malam|mlm))?\b/i;
  const m2 = text.match(hourOnlyRegex);
  if (m2) {
    let hour = Number(m2[1]);
    const period = (m2[2] || '').toLowerCase();
    if ((period === 'sore' || period === 'malam' || period === 'mlm' || period === 'siang') && hour < 12) {
      if (!(period === 'siang' && hour === 11)) {
        hour += 12;
      }
    }
    return { timeStr: `${pad2(hour)}:00`, matchedText: m2[0] };
  }

  // 3. "tengah malam" / "nanti malam"
  const nightMatch = text.match(/\b(tengah\s+malam|tgh\s+mlm)\b/i);
  if (nightMatch) {
    return { timeStr: '23:59', matchedText: nightMatch[0] };
  }

  return { timeStr: null, matchedText: null };
}

function extractCourseFromText(text: string): { course: string; matchedText: string | null } {
  // 1. Tag siku/kurung seperti [IMK], [PBO], #BasisData
  const tagMatch = text.match(/\[([A-Za-z0-9\s\-&]{2,24})\]/);
  if (tagMatch) {
    return { course: tagMatch[1].trim(), matchedText: tagMatch[0] };
  }

  // 2. Label eksplisit: "MK: Perancangan Interaksi" atau "Matkul Kalkulus"
  const labelMatch = text.match(
    /\b(?:mata\s+kuliah|matkul|mk)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\s&\-]{1,32}?)(?=\s*(?:,|\.|;|\n|\bdeadline\b|\bdikumpul\b|\bkumpul\b|\btgl\b|\bjam\b|\bpukul\b|\bbesok\b|\bhari\b|$))/i
  );
  if (labelMatch) {
    return { course: labelMatch[1].trim(), matchedText: labelMatch[0] };
  }

  // 3. Singkatan kapital khas matkul mahasiswa (IMK, PBO, RPL, AI, HCI, Basdat, JarKom, dll.)
  const commonCourses = text.match(
    /\b(Perancangan Interaksi|Interaksi Manusia dan Komputer|Pemrograman Berorientasi Objek|Basis Data|Rekayasa Perangkat Lunak|Kecerdasan Buatan|Jaringan Komputer|Sistem Operasi|Struktur Data|Kalkulus|Statistika|IMK|HCI|PBO|RPL|PPL|Basdat|AI|KTI)\b/i
  );
  if (commonCourses) {
    return { course: commonCourses[1].trim(), matchedText: commonCourses[0] };
  }

  return { course: '', matchedText: null };
}

function extractTitleFromText(
  text: string,
  matchedDateText: string | null,
  matchedTimeText: string | null
): string {
  // Coba ambil frasa tugas inti terlebih dahulu (hindari memutus angka jam seperti 21.00)
  const taskPhraseRegex =
    /\b((?:tugas(?:\s+besar)?|tubes|tucil|kuis|quiz|laporan(?:\s+praktikum)?|laprak|praktikum|presentasi|proposal|proyek|project|uts|uas|resume|essay|makalah)(?:\s+(?:[^\n,;!?]|\.(?=\d)){3,120}))/i;
  const phraseMatch = text.match(taskPhraseRegex);
  let candidate = phraseMatch ? phraseMatch[1] : text.split('\n')[0];

  if (matchedDateText) {
    candidate = candidate.replace(matchedDateText, ' ');
  }
  if (matchedTimeText) {
    candidate = candidate.replace(matchedTimeText, ' ');
  }

  candidate = candidate
    .replace(/\b(?:guys|gaes|temen-temen|teman-teman|halo|hi|permisi|info|reminder|pengingat|tolong|jangan\s+lupa|jgn\s+lupa|dikumpul(?:kan)?|kumpul(?:kan)?|submit|di\s+celoe|via\s+celoe|ke\s+celoe|paling\s+lambat|max|maksimal|deadline|dl|hari(?=\s+(?:di|ke|ini|$))|pada|tgl|tanggal|jam|pukul|pkl|wib|wita|wit)\b/gi, ' ')
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-:,.;]+|[\s\-:,.;]+$/g, '')
    .trim();

  if (candidate.length >= 4) {
    return candidate.charAt(0).toUpperCase() + candidate.slice(1, 72);
  }

  // Fallback jika pembersihan terlalu agresif
  const fallback = text
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return fallback || 'Tugas dari Grup WhatsApp';
}

export function extractFromWhatsAppText(rawText: string, now: Date = new Date()): WhatsAppExtractionResult {
  const cleanText = rawText.trim();
  const warnings: string[] = [];

  if (!cleanText) {
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return {
      title: '',
      course: '',
      dateStr: toLocalDateInput(tomorrow),
      timeStr: '23:59',
      notes: '',
      confidence: 'perlu_cek',
      matchedDateText: null,
      matchedTimeText: null,
      matchedCourseText: null,
      warnings: ['Tempel pesan grup WhatsApp terlebih dahulu untuk diekstrak.'],
      rawText,
    };
  }

  const dateRes = extractDateFromText(cleanText, now);
  const timeRes = extractTimeFromText(cleanText);
  const courseRes = extractCourseFromText(cleanText);
  const title = extractTitleFromText(cleanText, dateRes.matchedText, timeRes.matchedText);

  const fallbackDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const finalDate = dateRes.date ?? fallbackDate;
  const finalTime = timeRes.timeStr ?? '23:59';

  if (!dateRes.date) {
    warnings.push('Tanggal deadline tidak ditemukan di pesan; sementara diarahkan ke besok. Mohon periksa.');
  } else if (!dateRes.isExact) {
    warnings.push(`Hari "${dateRes.matchedText}" diterjemahkan ke tanggal terdekat. Pastikan minggu yang dimaksud sesuai.`);
  }

  if (!timeRes.timeStr) {
    warnings.push('Jam spesifik tidak tertulis; diasumsikan 23:59 WIB.');
  }

  if (!courseRes.course) {
    warnings.push('Nama mata kuliah belum terdeteksi otomatis; kamu bisa melengkapinya di bawah.');
  }

  let confidence: ConfidenceLevel = 'tinggi';
  if (!dateRes.date || title.length < 5) {
    confidence = 'perlu_cek';
  } else if (!timeRes.timeStr || !dateRes.isExact || !courseRes.course) {
    confidence = 'sedang';
  }

  return {
    title,
    course: courseRes.course || 'Grup Kelas WA',
    dateStr: toLocalDateInput(finalDate),
    timeStr: finalTime,
    notes: cleanText.length > 140 ? `${cleanText.slice(0, 140)}...` : cleanText,
    confidence,
    matchedDateText: dateRes.matchedText,
    matchedTimeText: timeRes.matchedText,
    matchedCourseText: courseRes.matchedText,
    warnings,
    rawText: cleanText,
  };
}

export const SAMPLE_WA_MESSAGES: { label: string; text: string }[] = [
  {
    label: 'Pengingat Tugas Besok',
    text: 'Guys jangan lupa tugas Perancangan Interaksi (wireframe low-fi) dikumpul besok jam 23.59 WIB di CeLOE ya!',
  },
  {
    label: 'Info Kuis Mendadak',
    text: '[PBO] Reminder kuis dadakan hari Jumat jam 13:00 siang di ruang A304, bawa laptop masing-masing.',
  },
  {
    label: 'Deadline Tanggal Spesifik',
    text: 'Info kelompok: deadline laporan praktikum Basis Data tgl 21 Des jam 21.00, perwakilan aja yang submit.',
  },
];
