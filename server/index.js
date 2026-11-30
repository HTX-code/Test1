import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDatabase, readContent, writeContent, listMessages, addMessage, markMessage, deleteMessage, getMeta } from './db.js';
import { validateContent } from './validate.js';
import { loadPrivacy, renderPrivacyPage } from './privacy.js';
import { seedDatabase, DB_PATH, ROOT } from './seed.js';
import {
  loadAdminPassword, checkLoginRate, clearLoginRate, verifyPassword, createSession,
  destroySession, getSession, sessionCookie, clearSessionCookie, isSecureRequest, sameOrigin, clientIp
} from './auth.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY = 4 * 1024 * 1024;
const UPLOAD_DIR = path.join(ROOT, 'assets', 'uploads');
const ALLOWED_UPLOAD_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/gif': 'gif'
};

const db = openDatabase(DB_PATH);
seedDatabase(db);
const adminPassword = loadAdminPassword(path.join(ROOT, 'data'));
const privacy = await loadPrivacy(process.env.CONTACT_PRIVACY_FILE);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.woff2': 'font/woff2'
};

const NO_CACHE = { 'Cache-Control': 'no-store, must-revalidate', Pragma: 'no-cache', Expires: '0' };

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...NO_CACHE,
    ...extraHeaders
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Слишком большой запрос'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw Object.assign(new Error('Некорректный JSON'), { status: 400 });
  }
}

function requireAuth(req, res) {
  const session = getSession(req);
  if (!session) {
    sendJson(res, 401, { error: 'Требуется вход в админ-панель', code: 'UNAUTHORIZED' });
    return null;
  }
  return session;
}

function requireMutation(req, res) {
  if (!sameOrigin(req)) {
    sendJson(res, 403, { error: 'Запрос отклонён: неверный источник (CSRF)', code: 'BAD_ORIGIN' });
    return false;
  }
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    sendJson(res, 415, { error: 'Ожидается Content-Type: application/json' });
    return false;
  }
  return true;
}

function sanitizeSlug(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
function sanitizeId(value) {
  return String(value || '').replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 64);
}

function normalizeContentShape(content) {
  // Приводит значения к ожидаемым типам, чтобы валидация решала только за бизнес-правила.
  if (!content || typeof content !== 'object') return content;
  for (const key of ['productsLines', 'recipes', 'news', 'pages', 'stats', 'timeline', 'quality', 'advantages']) {
    if (!Array.isArray(content[key])) content[key] = [];
  }
  return content;
}

async function handleApi(req, res, url) {
  const method = req.method || 'GET';
  const route = url.pathname;

  /* ---------- публичные ---------- */
  if (route === '/api/content' && method === 'GET') {
    const data = readContent(db);
    return sendJson(res, 200, {
      revision: data.revision,
      updatedAt: data.updatedAt,
      content: data.content
    }, { ETag: '"' + data.revision + '"' });
  }

  if (route === '/api/privacy' && method === 'GET') {
    const { operator, contactEnabled, consentVersion } = privacy;
    return sendJson(res, 200, { operator: privacy.policy ? operator : null, contactEnabled, consentVersion });
  }

  if (route === '/api/contact' && method === 'POST') {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Запрос отклонён' });
    if (!privacy.contactEnabled) return sendJson(res, 503, { error: 'Форма обратной связи отключена' });
    const body = await readJson(req);
    if (body?.consent !== true) return sendJson(res, 400, { error: 'Для отправки нужно отдельное согласие' });
    if (body.consentVersion !== privacy.consentVersion) {
      return sendJson(res, 409, { error: 'Документы обновились. Обновите страницу и прочитайте их перед отправкой.' });
    }
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim();
    const message = String(body.message || '').trim();
    const errors = [];
    if (name.length < 2 || name.length > 100) errors.push('Укажите имя (2–100 символов)');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.push('Укажите корректный email');
    if (message.length < 5 || message.length > 5000) errors.push('Сообщение должно быть от 5 до 5000 символов');
    if (errors.length) return sendJson(res, 400, { error: errors.join('. ') });
    const saved = addMessage(db, { name, email, message }, privacy);
    return sendJson(res, 201, { ok: true, id: saved.id });
  }

  /* ---------- авторизация ---------- */
  if (route === '/api/auth/login' && method === 'POST') {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Запрос отклонён' });
    const ip = clientIp(req);
    if (!checkLoginRate(ip)) {
      return sendJson(res, 429, { error: 'Слишком много попыток входа. Подождите 5 минут.' });
    }
    const body = await readJson(req);
    if (!verifyPassword(body.password, adminPassword)) {
      return sendJson(res, 401, { error: 'Неверный пароль' });
    }
    clearLoginRate(ip);
    const session = createSession();
    return sendJson(res, 200, { ok: true, expiresAt: session.expiresAt }, {
      'Set-Cookie': sessionCookie(session.token, session.maxAge, isSecureRequest(req))
    });
  }

  if (route === '/api/auth/logout' && method === 'POST') {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Запрос отклонён' });
    const session = getSession(req);
    if (session) destroySession(session.token);
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': clearSessionCookie(isSecureRequest(req))
    });
  }

  if (route === '/api/auth/me' && method === 'GET') {
    const session = getSession(req);
    if (!session) return sendJson(res, 200, { authenticated: false });
    return sendJson(res, 200, { authenticated: true, expiresAt: session.expiresAt });
  }

  /* ---------- админ: контент ---------- */
  if (route === '/api/admin/content') {
    if (!requireAuth(req, res)) return;
    if (method === 'GET') {
      const data = readContent(db);
      return sendJson(res, 200, { revision: data.revision, updatedAt: data.updatedAt, content: data.content });
    }
    if (method === 'PUT') {
      if (!requireMutation(req, res)) return;
      const body = await readJson(req);
      const candidate = normalizeContentShape(body.content);
      const { value, errors } = validateContent(candidate);
      if (errors.length) {
        return sendJson(res, 400, {
          error: 'Не удалось сохранить: ' + (errors[0].message || 'проверьте поля'),
          details: errors.slice(0, 20)
        });
      }
      try {
        const expected = body.revision == null ? null : Number(body.revision);
        const saved = writeContent(db, value, Number.isFinite(expected) ? expected : null);
        return sendJson(res, 200, {
          ok: true,
          revision: saved.revision,
          updatedAt: saved.updatedAt,
          content: readContent(db).content
        });
      } catch (err) {
        if (err.code === 'REVISION_CONFLICT') {
          return sendJson(res, 409, {
            error: 'Контент был изменён в другой вкладке. Загрузите свежую версию.',
            code: 'REVISION_CONFLICT',
            revision: err.revision
          });
        }
        throw err;
      }
    }
    return sendJson(res, 405, { error: 'Метод не поддерживается' });
  }

  /* ---------- админ: загрузка изображений ---------- */
  if (route === '/api/admin/upload' && method === 'POST') {
    if (!requireAuth(req, res)) return;
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Запрос отклонён' });
    const raw = await readBody(req);
    if (!raw.length) return sendJson(res, 400, { error: 'Файл не получен' });
    if (raw.length > MAX_BODY) return sendJson(res, 413, { error: 'Файл больше 4 МБ' });
    // Разбираем multipart вручную: единственное поле file.
    const contentType = String(req.headers['content-type'] || '');
    const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
    if (!match) return sendJson(res, 400, { error: 'Ожидается multipart/form-data' });
    const boundary = Buffer.from('--' + (match[1] || match[2]).trim());
    const parts = [];
    let start = raw.indexOf(boundary) + boundary.length;
    while (start > 0 && start < raw.length) {
      const end = raw.indexOf(boundary, start);
      if (end === -1) break;
      parts.push(raw.subarray(start, end));
      start = end + boundary.length;
    }
    let file = null;
    for (const part of parts) {
      const headerEnd = part.indexOf('\r\n\r\n');
      if (headerEnd === -1) continue;
      const headers = part.subarray(0, headerEnd).toString('utf8');
      if (!/name="file"/i.test(headers)) continue;
      const typeMatch = /content-type:\s*([^\r\n]+)/i.exec(headers);
      file = { type: typeMatch ? typeMatch[1].trim().toLowerCase() : '', data: part.subarray(headerEnd + 4, part.length - 2) };
      break;
    }
    if (!file) return sendJson(res, 400, { error: 'Поле file не найдено' });
    const ext = ALLOWED_UPLOAD_TYPES[file.type];
    if (!ext) return sendJson(res, 415, { error: 'Разрешены только PNG, JPEG, WebP, GIF и SVG' });
    if (!file.data.length) return sendJson(res, 400, { error: 'Файл пустой' });
    if (file.type === 'image/svg+xml') {
      const text = file.data.toString('utf8');
      if (/<script|javascript:|on[a-z]+\s*=|foreignObject/i.test(text)) {
        return sendJson(res, 400, { error: 'SVG содержит недопустимый код' });
      }
    }
    await fsp.mkdir(UPLOAD_DIR, { recursive: true });
    const name = Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex') + '.' + ext;
    await fsp.writeFile(path.join(UPLOAD_DIR, name), file.data);
    return sendJson(res, 201, { url: 'assets/uploads/' + name });
  }

  /* ---------- админ: сообщения ---------- */
  if (route === '/api/admin/messages' && method === 'GET') {
    if (!requireAuth(req, res)) return;
    return sendJson(res, 200, { messages: listMessages(db) });
  }
  const msgMatch = /^\/api\/admin\/messages\/(\d+)$/.exec(route);
  if (msgMatch) {
    if (!requireAuth(req, res)) return;
    if (method === 'PATCH') {
      if (!requireMutation(req, res)) return;
      const body = await readJson(req);
      const row = markMessage(db, Number(msgMatch[1]), body.read !== false);
      return sendJson(res, 200, { ok: true, message: row ? { ...row, read: !!row.read } : null });
    }
    if (method === 'DELETE') {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Запрос отклонён' });
      deleteMessage(db, Number(msgMatch[1]));
      return sendJson(res, 200, { ok: true });
    }
  }

  return sendJson(res, 404, { error: 'API-маршрут не найден' });
}

const PUBLIC_STATIC_PATHS = [
  /^(?:index|about|products|product-detail|recipes|recipe-detail|contacts|page)\.html$/i,
  /^(?:robots\.txt|sitemap\.xml|favicon\.ico|admin\/index\.html|js\/site-data\.json)$/i,
  /^(?:admin\/)?(?:css\/[^/]+\.css|js\/[^/]+\.m?js)$/i,
  /^assets\/(?:img|uploads)\/[^/]+\.(?:svg|png|jpe?g|webp|gif|ico)$/i,
  /^assets\/fonts\/[^/]+\.woff2$/i
];

function isPublicStaticPath(relative) {
  return !relative.split('/').some(segment => segment.startsWith('.') || /[:\\]|[. ]$/.test(segment)) &&
    PUBLIC_STATIC_PATHS.some(pattern => pattern.test(relative));
}

async function serveStatic(req, res, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return sendJson(res, 400, { error: 'Некорректный путь' });
  }
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/admin' || pathname === '/admin/') pathname = '/admin/index.html';

  const filePath = path.resolve(ROOT, '.' + pathname);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    return sendJson(res, 403, { error: 'Доступ запрещён' });
  }
  const relative = path.relative(ROOT, filePath).split(path.sep).join('/');
  const notFound = () => sendJson(res, 404, { error: 'Файл не найден' });
  let fileToServe = filePath;
  if (!isPublicStaticPath(relative)) {
    // Пользовательскому маршруту из CMS отдаём один общий шаблон, а не файл с таким именем.
    if (!/^[a-z0-9][a-z0-9_.-]*\.html$/i.test(relative)) return notFound();
    const { content } = readContent(db);
    const page = (content.pages || []).find(p => p.path.split('#')[0] === relative && p.status === 'published');
    if (!page) return notFound();
    fileToServe = path.join(ROOT, 'page.html');
  }

  // Проверяем фактический путь после разрешения локальных ссылок.
  try {
    const realPath = await fsp.realpath(fileToServe);
    const realRelative = path.relative(ROOT, realPath).split(path.sep).join('/');
    if (!isPublicStaticPath(realRelative)) return notFound();
    const stat = await fsp.stat(realPath);
    if (!stat.isFile()) return notFound();
    return streamFile(req, res, realPath, stat);
  } catch {
    return notFound();
  }
}

function streamFile(req, res, filePath, stat) {
  const ext = path.extname(filePath).toLowerCase();
  const etag = 'W/"' + stat.size.toString(16) + '-' + Math.floor(stat.mtimeMs).toString(16) + '"';
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, NO_CACHE);
    return res.end();
  }
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'Last-Modified': stat.mtime.toUTCString(),
    ETag: etag,
    'X-Content-Type-Options': 'nosniff'
  };
  if (ext === '.html') {
    headers['Content-Security-Policy'] = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      path.relative(ROOT, filePath).split(path.sep)[0] === 'admin' ? "img-src 'self' data: https:" : "img-src 'self' data:",
      "frame-src 'none'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join('; ');
  }
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://' + (req.headers.host || 'localhost'));
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: 'Метод не поддерживается' });
    }
    const legalPage = url.pathname === '/privacy.html' ? 'policy' : url.pathname === '/consent.html' ? 'consent' : null;
    if (legalPage) {
      const html = renderPrivacyPage(legalPage, privacy);
      res.writeHead(200, {
        ...NO_CACHE,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(html),
        'Content-Security-Policy': "default-src 'none'; style-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer'
      });
      return res.end(req.method === 'HEAD' ? undefined : html);
    }
    await serveStatic(req, res, url);
  } catch (err) {
    console.error('[http]', req.method, url.pathname, err);
    if (!res.headersSent) {
      sendJson(res, err.status || 500, { error: err.status ? err.message : 'Внутренняя ошибка сервера' });
    } else {
      res.end();
    }
  }
});

server.listen(PORT, HOST, () => {
  const revision = getMeta(db, 'content_revision');
  console.log('Сайт:   http://' + HOST + ':' + PORT + '/');
  console.log('Админка: http://' + HOST + ':' + PORT + '/admin/');
  console.log('БД:     ' + DB_PATH + ' (ревизия ' + revision + ')');
});

function shutdown() {
  server.close(() => {
    try { db.close(); } catch {}
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
