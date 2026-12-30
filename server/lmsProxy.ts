export interface ProxyReq {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  on(event: 'data' | 'end' | 'error', listener: (...args: unknown[]) => void): unknown;
}

export interface ProxyRes {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

function sendJson(res: ProxyRes, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: ProxyReq): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: string[] = [];
    let totalBytes = 0;
    const decoder = new TextDecoder();

    req.on('data', (chunk: unknown) => {
      let textChunk = '';
      if (typeof chunk === 'string') {
        textChunk = chunk;
      } else if (chunk instanceof Uint8Array) {
        textChunk = decoder.decode(chunk, { stream: true });
      } else if (chunk !== undefined && chunk !== null) {
        textChunk = String(chunk);
      }
      totalBytes += textChunk.length;
      if (totalBytes > 256 * 1024) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(textChunk);
    });

    req.on('end', () => {
      try {
        const raw = chunks.join('').trim();
        if (!raw) {
          resolve({});
          return;
        }
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          resolve({});
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch (err) {
        reject(err);
      }
    });

    req.on('error', (err: unknown) => {
      reject(err);
    });
  });
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === '::1' ||
    h === '0.0.0.0'
  ) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d{1,3})\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function normalizeSafeHttpUrl(
  rawUrl: string
): { ok: true; url: string } | { ok: false; message: string } {
  let trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, message: 'URL LMS tidak boleh kosong.' };
  }
  trimmed = trimmed.replace(/^webcals?:\/\//i, 'https://');
  if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, message: 'Protokol URL harus https://, http://, atau webcal://.' };
    }
    if (isBlockedHostname(parsed.hostname)) {
      return { ok: false, message: 'Host URL lokal/privat tidak diizinkan.' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, message: 'Format URL tidak valid.' };
  }
}

export function normalizeMoodleRootUrl(
  rawBaseUrl: string
): { ok: true; rootUrl: string } | { ok: false; message: string } {
  const checked = normalizeSafeHttpUrl(rawBaseUrl);
  if (!checked.ok) return checked;

  const parsed = new URL(checked.url);
  // Jika pengguna menempel URL halaman seperti /my/, /login/index.php, /calendar/view.php, pangkas ke root LMS
  const cleanPath = parsed.pathname
    .replace(/\/(login|my|calendar|course|mod|user|webservice)\/.*$/i, '')
    .replace(/\/+$/, '');
  return { ok: true, rootUrl: `${parsed.origin}${cleanPath}` };
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function proxyFetchIcs(rawUrl: string): Promise<{
  status: number;
  body:
    | { ok: true; text: string; resolvedUrl: string }
    | {
        ok: false;
        reason: 'invalid_url' | 'http_error' | 'invalid_ics' | 'network_error';
        message: string;
        resolvedUrl?: string;
      };
}> {
  const check = normalizeSafeHttpUrl(rawUrl);
  if (!check.ok) {
    return {
      status: 400,
      body: { ok: false, reason: 'invalid_url', message: check.message },
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(check.url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: 'text/calendar, text/plain, */*',
        'User-Agent': 'DeadlineRadar-LMS-Sync/1.0',
      },
    });

    if (!response.ok) {
      return {
        status: 502,
        body: {
          ok: false,
          reason: 'http_error',
          resolvedUrl: check.url,
          message: `Server LMS mengembalikan status HTTP ${response.status}. Pastikan link ekspor kalender (.ics) masih aktif.`,
        },
      };
    }

    const text = await response.text();
    if (!/BEGIN:VCALENDAR/i.test(text)) {
      return {
        status: 422,
        body: {
          ok: false,
          reason: 'invalid_ics',
          resolvedUrl: check.url,
          message:
            'Server LMS merespons, tetapi isinya bukan file kalender .ics (kemungkinan link halaman login atau URL belum berupa link "Get calendar URL").',
        },
      };
    }

    return {
      status: 200,
      body: { ok: true, text, resolvedUrl: response.url || check.url },
    };
  } catch (err) {
    const detail = err instanceof Error && err.name === 'AbortError' ? 'waktu tunggu habis (timeout)' : 'gagal terhubung ke server LMS';
    return {
      status: 502,
      body: {
        ok: false,
        reason: 'network_error',
        resolvedUrl: check.url,
        message: `Proxy gagal mengambil kalender (${detail}). Periksa alamat URL atau koneksi internet.`,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callMoodleWs(
  rootUrl: string,
  token: string,
  wsfunction: string,
  params: Record<string, string | number> = {}
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const body = new URLSearchParams({
      wstoken: token,
      moodlewsrestformat: 'json',
      wsfunction,
    });
    for (const [k, v] of Object.entries(params)) {
      body.set(k, String(v));
    }

    const res = await fetch(`${rootUrl}/webservice/rest/server.php`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'DeadlineRadar-LMS-Sync/1.0',
      },
      body: body.toString(),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = (await res.json()) as Record<string, unknown> | unknown[];
    if (json && !Array.isArray(json) && typeof json === 'object' && typeof json.exception === 'string') {
      const msg = typeof json.message === 'string' ? json.message : json.exception;
      const code = typeof json.errorcode === 'string' ? json.errorcode : 'ws_error';
      const err = new Error(msg) as Error & { errorcode?: string };
      err.errorcode = code;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

function mapMoodleErrorMessage(errorcode: string | undefined, fallbackMsg: string): string {
  switch (errorcode) {
    case 'invalidlogin':
      return 'Username atau password LMS tidak valid. Jika kampus memakai login SSO (seperti SSO Telkom/Microsoft/Google), gunakan tab "Token LMS (SSO)" atau "Auto-Sync URL Kalender".';
    case 'servicenotavailable':
    case 'wsaccessnotenabled':
    case 'enablewsdescription':
      return 'Web Service Mobile Moodle tidak aktif di server LMS ini. Gunakan tab "Auto-Sync URL Kalender" atau "Token LMS (SSO)".';
    case 'invalidtoken':
    case 'accessexception':
      return 'Token LMS tidak valid atau sudah kedaluwarsa. Silakan login ulang atau perbarui token.';
    default:
      return fallbackMsg || 'Gagal berkomunikasi dengan server LMS.';
  }
}

export async function proxyLmsLogin(payload: {
  baseUrl: string;
  username: string;
  password: string;
  service?: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const rootCheck = normalizeMoodleRootUrl(payload.baseUrl);
  if (!rootCheck.ok) {
    return { status: 400, body: { ok: false, message: rootCheck.message } };
  }
  const username = payload.username.trim();
  const password = payload.password;
  if (!username || !password) {
    return { status: 400, body: { ok: false, message: 'Username dan password LMS wajib diisi.' } };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const form = new URLSearchParams({
      username,
      password,
      service: payload.service?.trim() || 'moodle_mobile_app',
    });

    const tokenRes = await fetch(`${rootCheck.rootUrl}/login/token.php`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'DeadlineRadar-LMS-Sync/1.0',
      },
      body: form.toString(),
    });

    const rawText = await tokenRes.text();
    let tokenJson: Record<string, unknown>;
    try {
      tokenJson = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      return {
        status: 502,
        body: {
          ok: false,
          message:
            'Endpoint /login/token.php tidak mengembalikan JSON (kemungkinan LMS mengarahkan ke halaman SSO). Gunakan tab "Token LMS (SSO)" atau "Auto-Sync URL Kalender".',
        },
      };
    }

    if (typeof tokenJson.token !== 'string' || !tokenJson.token) {
      const errCode = typeof tokenJson.errorcode === 'string' ? tokenJson.errorcode : undefined;
      const errMsg =
        typeof tokenJson.error === 'string' ? tokenJson.error : 'Login LMS gagal.';
      return {
        status: 401,
        body: {
          ok: false,
          errorcode: errCode,
          message: mapMoodleErrorMessage(errCode, errMsg),
        },
      };
    }

    const token = tokenJson.token;
    const siteInfo = (await callMoodleWs(
      rootCheck.rootUrl,
      token,
      'core_webservice_get_site_info'
    )) as Record<string, unknown>;

    return {
      status: 200,
      body: {
        ok: true,
        baseUrl: rootCheck.rootUrl,
        token,
        siteInfo: {
          sitename: typeof siteInfo.sitename === 'string' ? siteInfo.sitename : 'Moodle LMS',
          fullname: typeof siteInfo.fullname === 'string' ? siteInfo.fullname : username,
          username: typeof siteInfo.username === 'string' ? siteInfo.username : username,
          userid: typeof siteInfo.userid === 'number' ? siteInfo.userid : undefined,
        },
      },
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? mapMoodleErrorMessage((err as Error & { errorcode?: string }).errorcode, err.message)
        : 'Gagal terhubung ke server LMS.';
    return { status: 502, body: { ok: false, message } };
  } finally {
    clearTimeout(timer);
  }
}

export async function proxyLmsSync(payload: {
  baseUrl: string;
  token: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const rootCheck = normalizeMoodleRootUrl(payload.baseUrl);
  if (!rootCheck.ok) {
    return { status: 400, body: { ok: false, message: rootCheck.message } };
  }
  const token = payload.token.trim();
  if (!token) {
    return { status: 400, body: { ok: false, message: 'Token LMS wajib diisi.' } };
  }

  try {
    const siteInfo = (await callMoodleWs(
      rootCheck.rootUrl,
      token,
      'core_webservice_get_site_info'
    )) as Record<string, unknown>;

    const userid = typeof siteInfo.userid === 'number' ? siteInfo.userid : undefined;
    const courseMap: Record<string, string> = {};
    const courseById = new Map<number, { shortname: string; fullname: string }>();

    if (userid !== undefined) {
      try {
        const enrolled = (await callMoodleWs(
          rootCheck.rootUrl,
          token,
          'core_enrol_get_users_courses',
          { userid }
        )) as Array<Record<string, unknown>>;

        if (Array.isArray(enrolled)) {
          for (const c of enrolled) {
            const id = typeof c.id === 'number' ? c.id : undefined;
            const shortname = typeof c.shortname === 'string' ? c.shortname.trim() : '';
            const fullname = typeof c.fullname === 'string' ? c.fullname.trim() : '';
            if (id !== undefined && (shortname || fullname)) {
              courseById.set(id, { shortname: shortname || fullname, fullname: fullname || shortname });
            }
            if (shortname && fullname && shortname !== fullname) {
              const codeKeyMatch = shortname.match(/^([A-Za-z]{2,5}\d[A-Za-z0-9]{1,6})(?:[-_]|$)/);
              if (codeKeyMatch) {
                courseMap[codeKeyMatch[1].toUpperCase()] = fullname;
              }
              courseMap[shortname.toUpperCase()] = fullname;
            }
          }
        }
      } catch {
        // Lanjutkan walau endpoint course list dibatasi
      }
    }

    const tasksMap = new Map<
      string,
      {
        title: string;
        course: string;
        dueAt: string;
        source: 'celoe';
        notes?: string;
        externalUid: string;
        taskUrl?: string;
        confidence: 'tinggi';
      }
    >();

    // 1. Ambil action events kalender (tugas, kuis, forum, dll.) mulai 7 hari lalu
    try {
      const sevenDaysAgo = Math.floor(Date.now() / 1000) - 7 * 86400;
      const calResp = (await callMoodleWs(
        rootCheck.rootUrl,
        token,
        'core_calendar_get_action_events_by_timesort',
        { timesortfrom: sevenDaysAgo, limitnum: 50 }
      )) as { events?: Array<Record<string, unknown>> };

      if (Array.isArray(calResp?.events)) {
        for (const ev of calResp.events) {
          const evId = ev.id;
          const rawName = typeof ev.name === 'string' ? ev.name.trim() : '';
          const ts =
            typeof ev.timesort === 'number'
              ? ev.timesort
              : typeof ev.timestart === 'number'
                ? ev.timestart
                : null;
          if (!rawName || !ts) continue;

          const courseObj =
            ev.course && typeof ev.course === 'object'
              ? (ev.course as Record<string, unknown>)
              : null;
          const shortname =
            courseObj && typeof courseObj.shortname === 'string' ? courseObj.shortname.trim() : '';
          const fullname =
            courseObj && typeof courseObj.fullname === 'string' ? courseObj.fullname.trim() : '';
          if (shortname && fullname && shortname !== fullname) {
            const codeKeyMatch = shortname.match(/^([A-Za-z]{2,5}\d[A-Za-z0-9]{1,6})(?:[-_]|$)/);
            if (codeKeyMatch) courseMap[codeKeyMatch[1].toUpperCase()] = fullname;
            courseMap[shortname.toUpperCase()] = fullname;
          }

          const title = rawName.replace(/\s+(is due|jatuh tempo|closes)$/i, '').trim();
          const uid = `moodle-ev-${String(evId ?? `${title}-${ts}`)}`;
          const desc = typeof ev.description === 'string' ? stripHtmlTags(ev.description) : '';
          const evUrl = typeof ev.url === 'string' && /^https?:\/\//i.test(ev.url) ? ev.url : undefined;

          tasksMap.set(uid, {
            title,
            course: shortname || fullname || 'CeLOE LMS',
            dueAt: new Date(ts * 1000).toISOString(),
            source: 'celoe',
            notes: desc ? desc.slice(0, 220) : undefined,
            externalUid: uid,
            taskUrl: evUrl,
            confidence: 'tinggi',
          });
        }
      }
    } catch {
      // Coba mod_assign_get_assignments di bawah
    }

    // 2. Lengkapi dari mod_assign_get_assignments (assignment dengan duedate)
    try {
      const assignResp = (await callMoodleWs(
        rootCheck.rootUrl,
        token,
        'mod_assign_get_assignments'
      )) as { courses?: Array<Record<string, unknown>> };

      if (Array.isArray(assignResp?.courses)) {
        const minCutoff = Math.floor(Date.now() / 1000) - 14 * 86400;
        for (const c of assignResp.courses) {
          const cid = typeof c.id === 'number' ? c.id : undefined;
          const shortname =
            typeof c.shortname === 'string'
              ? c.shortname.trim()
              : (cid !== undefined ? courseById.get(cid)?.shortname : '') || '';
          const fullname =
            typeof c.fullname === 'string'
              ? c.fullname.trim()
              : (cid !== undefined ? courseById.get(cid)?.fullname : '') || '';
          if (shortname && fullname && shortname !== fullname) {
            const codeKeyMatch = shortname.match(/^([A-Za-z]{2,5}\d[A-Za-z0-9]{1,6})(?:[-_]|$)/);
            if (codeKeyMatch) courseMap[codeKeyMatch[1].toUpperCase()] = fullname;
            courseMap[shortname.toUpperCase()] = fullname;
          }

          const assignments = Array.isArray(c.assignments)
            ? (c.assignments as Array<Record<string, unknown>>)
            : [];
          for (const a of assignments) {
            const duedate = typeof a.duedate === 'number' ? a.duedate : 0;
            const name = typeof a.name === 'string' ? a.name.trim() : '';
            if (!name || duedate <= 0 || duedate < minCutoff) continue;

            const cmid = typeof a.cmid === 'number' ? a.cmid : undefined;
            const aid = typeof a.id === 'number' ? a.id : undefined;
            const uid = `moodle-assign-${String(aid ?? `${name}-${duedate}`)}`;
            const intro = typeof a.intro === 'string' ? stripHtmlTags(a.intro) : '';
            const taskUrl = cmid
              ? `${rootCheck.rootUrl}/mod/assign/view.php?id=${cmid}`
              : undefined;

            // Hindari duplikasi jika sudah ada event dari calendar untuk judul & waktu sama
            const alreadyInCal = Array.from(tasksMap.values()).some(
              (existing) =>
                existing.title.toLowerCase() === name.toLowerCase() &&
                Math.abs(new Date(existing.dueAt).getTime() - duedate * 1000) < 120000
            );
            if (!alreadyInCal) {
              tasksMap.set(uid, {
                title: name,
                course: shortname || fullname || 'CeLOE LMS',
                dueAt: new Date(duedate * 1000).toISOString(),
                source: 'celoe',
                notes: intro ? intro.slice(0, 220) : undefined,
                externalUid: uid,
                taskUrl,
                confidence: 'tinggi',
              });
            }
          }
        }
      }
    } catch {
      // Abaikan jika modul assign tidak diizinkan
    }

    return {
      status: 200,
      body: {
        ok: true,
        baseUrl: rootCheck.rootUrl,
        siteInfo: {
          sitename: typeof siteInfo.sitename === 'string' ? siteInfo.sitename : 'Moodle LMS',
          fullname: typeof siteInfo.fullname === 'string' ? siteInfo.fullname : 'Mahasiswa',
          username: typeof siteInfo.username === 'string' ? siteInfo.username : '',
          userid,
        },
        courseMap,
        tasks: Array.from(tasksMap.values()),
        syncedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const errCode = (err as Error & { errorcode?: string })?.errorcode;
    const msg = mapMoodleErrorMessage(
      errCode,
      err instanceof Error ? err.message : 'Gagal menyinkronkan tugas LMS.'
    );
    return {
      status: errCode === 'invalidtoken' || errCode === 'accessexception' ? 401 : 502,
      body: { ok: false, errorcode: errCode, message: msg },
    };
  }
}

export async function handleLmsApiRequest(req: ProxyReq, res: ProxyRes): Promise<boolean> {
  const rawUrl = req.url || '';
  if (!rawUrl.startsWith('/api/lms/')) {
    return false;
  }

  const urlObj = new URL(rawUrl, 'http://localhost');
  const pathname = urlObj.pathname;

  if (pathname === '/api/lms/health') {
    sendJson(res, 200, { ok: true, service: 'deadlineradar-lms-proxy' });
    return true;
  }

  if (pathname === '/api/lms/fetch-ics') {
    try {
      let targetUrl = urlObj.searchParams.get('url') || '';
      if (!targetUrl && (req.method === 'POST' || req.method === 'PUT')) {
        const body = await readJsonBody(req);
        targetUrl = typeof body.url === 'string' ? body.url : '';
      }
      const result = await proxyFetchIcs(targetUrl);
      sendJson(res, result.status, result.body);
    } catch {
      sendJson(res, 400, { ok: false, reason: 'invalid_url', message: 'Permintaan tidak valid.' });
    }
    return true;
  }

  if (pathname === '/api/lms/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const result = await proxyLmsLogin({
        baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : '',
        username: typeof body.username === 'string' ? body.username : '',
        password: typeof body.password === 'string' ? body.password : '',
        service: typeof body.service === 'string' ? body.service : undefined,
      });
      sendJson(res, result.status, result.body);
    } catch {
      sendJson(res, 400, { ok: false, message: 'Format data login tidak valid.' });
    }
    return true;
  }

  if (pathname === '/api/lms/sync' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const result = await proxyLmsSync({
        baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : '',
        token: typeof body.token === 'string' ? body.token : '',
      });
      sendJson(res, result.status, result.body);
    } catch {
      sendJson(res, 400, { ok: false, message: 'Format data sinkronisasi tidak valid.' });
    }
    return true;
  }

  sendJson(res, 404, { ok: false, message: 'Endpoint LMS tidak ditemukan.' });
  return true;
}
