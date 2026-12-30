/**
 * Pemetaan kode mata kuliah CeLOE (khususnya kurikulum S1 Sistem Informasi / SS1SI Telkom University)
 * agar kode seperti "BBK2GAB3-SS1SI-08-REG-02" langsung menampilkan nama mata kuliahnya di samping kode.
 */
export const BUILTIN_COURSE_CATALOG: Record<string, string> = {
  // Semester 1 (S1 Sistem Informasi)
  BBK1AAB4: 'Algoritma dan Pemrograman',
  BBK1BAB3: 'Matematika Diskrit',
  BBK1CAB3: 'Matematika untuk Sistem Informasi',
  BBK1DAB3: 'Pengantar Sistem Informasi',
  BBK1EAB3: 'Sistem Enterprise',

  // Semester 2 (S1 Sistem Informasi)
  BBK1FAB3: 'Design Thinking',
  BBK1GAB3: 'Jaringan Komputer',
  BBK1HAB2: 'Kepemimpinan dan Komunikasi Interpersonal',
  BBK1IAB3: 'Manajemen Rantai Pasok',
  BBK1JAB3: 'Pemrograman Berorientasi Objek',
  BBK1KAB2: 'Probabilitas dan Statistik',
  BBK1LAB3: 'Sistem Basis Data',

  // Semester 3 (S1 Sistem Informasi)
  BBK2AAB3: 'Analisis dan Perancangan Sistem Informasi',
  BBK2BAB2: 'Etika Profesi, Regulasi TI & Properti Intelektual',
  BBK2CAB3: 'Pemodelan Proses Bisnis',
  BBK2DAB3: 'Pengembangan Aplikasi Website',
  BBK2EAB3: 'Perancangan Interaksi',
  BBK2FAB3: 'Sistem Operasi',
  BBK2GAB3: 'Statistika Industri',

  // Semester 4 (S1 Sistem Informasi)
  BBK2HAB3: 'Integrasi Aplikasi Enterprise',
  BBK2IAB3: 'Keamanan Sistem Informasi',
  BBK2JAB3: 'Manajemen Proyek Sistem Informasi',
  BBK2KAB3: 'Manajemen Sumber Daya Manusia',
};

export type CourseAliasMap = Record<string, string>;

export interface ResolvedCourseInfo {
  raw: string;
  codeKey: string | null;
  isCodeOnly: boolean;
  courseName: string | null;
  displayLabel: string;
}

const FULL_CODE_PATTERN = /^([A-Za-z]{2,5}\d[A-Za-z0-9]{1,6})(?:[-_][A-Za-z0-9]+)*$/;

/**
 * Mengekstrak kunci kode mata kuliah (mis. "BBK2GAB3" dari "BBK2GAB3-SS1SI-08-REG-02")
 * apabila string merupakan kode kelas/MK CeLOE.
 */
export function extractCourseCodeKey(rawCourse: string): string | null {
  const trimmed = rawCourse.trim();
  const match = trimmed.match(FULL_CODE_PATTERN);
  if (!match) return null;
  return match[1].toUpperCase();
}

/**
 * Memeriksa apakah string mata kuliah berupa kode akademik tanpa nama mata kuliah.
 */
export function isCourseCodeOnly(rawCourse: string): boolean {
  return extractCourseCodeKey(rawCourse) !== null;
}

/**
 * Menyelesaikan kode mata kuliah menjadi informasi tampilan (kode + nama mata kuliah di sampingnya).
 * Prioritas: customCourseMap (input pengguna) -> BUILTIN_COURSE_CATALOG.
 */
export function resolveCourseDisplay(
  rawCourse: string,
  customCourseMap: CourseAliasMap = {}
): ResolvedCourseInfo {
  const trimmed = rawCourse.trim();
  if (!trimmed) {
    return {
      raw: 'Umum',
      codeKey: null,
      isCodeOnly: false,
      courseName: 'Umum',
      displayLabel: 'Umum',
    };
  }

  const codeKey = extractCourseCodeKey(trimmed);
  if (!codeKey) {
    return {
      raw: trimmed,
      codeKey: null,
      isCodeOnly: false,
      courseName: trimmed,
      displayLabel: trimmed,
    };
  }

  const exactUpper = trimmed.toUpperCase();
  const resolvedName =
    customCourseMap[exactUpper]?.trim() ||
    customCourseMap[codeKey]?.trim() ||
    BUILTIN_COURSE_CATALOG[codeKey] ||
    null;

  return {
    raw: trimmed,
    codeKey,
    isCodeOnly: true,
    courseName: resolvedName,
    displayLabel: resolvedName ? `${trimmed} — ${resolvedName}` : trimmed,
  };
}
