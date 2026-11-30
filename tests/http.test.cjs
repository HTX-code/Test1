/* Проверка HTTP-заголовков, кодов ответа и защиты путей. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const port = 3100 + Math.floor(Math.random() * 300);
const base = 'http://127.0.0.1:' + port;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-http-'));
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  cwd: root, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_PATH: path.join(tempDir, 'site.db'), ADMIN_PASSWORD: 'http-test' }, stdio: 'ignore'
});
let failures = 0;
const check = (name, cond, details) => { if (cond) console.log('  ✓ ' + name); else { failures++; console.log('  ✗ ' + name + (details ? ' — ' + details : '')); } };
(async () => {
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/content')).ok) break; } catch (e) {} await new Promise(r => setTimeout(r, 150)); }
  console.log('\n=== HTTP-тест ===\n');
  let r = await fetch(base + '/');
  check('HTML: 200', r.status === 200);
  check('HTML: Cache-Control no-cache (без устаревших данных)', /no-cache/.test(r.headers.get('cache-control') || ''), r.headers.get('cache-control'));
  check('HTML: CSP выставлен', /default-src 'self'/.test(r.headers.get('content-security-policy') || ''));
  check('HTML: X-Content-Type-Options', r.headers.get('x-content-type-options') === 'nosniff');
  r = await fetch(base + '/api/content');
  check('API: no-store', /no-store/.test(r.headers.get('cache-control') || ''), r.headers.get('cache-control'));
  check('API: ETag с ревизией', /^"\d+"$/.test(r.headers.get('etag') || ''), r.headers.get('etag'));
  r = await fetch(base + '/admin/');
  check('Админка: 200', r.status === 200);
  r = await fetch(base + '/custom.html');
  check('Несуществующая страница: 404 JSON', r.status === 404);
  r = await fetch(base + '/..%2F..%2Fwindows%2Fwin.ini');
  check('Path traversal заблокирован', r.status === 403 || r.status === 404, String(r.status));
  r = await fetch(base + '/css/editorial.css');
  check('CSS отдаётся', r.status === 200 && /text\/css/.test(r.headers.get('content-type') || ''));
  const internal = await fetch(base + '/start-server.cjs', { method: 'HEAD' });
  check('Служебный сценарий запуска не раздаётся', internal.status === 404, String(internal.status));
  for (const guarded of ['/Data/admin-password.txt', '/DATA/ADMIN-PASSWORD.TXT', '/Server/auth.js', '/SERVER/index.js', '/README.md', '/README.MD', '/server.log']) {
    const probe = await fetch(base + guarded, { method: 'HEAD' });
    check('Служебный файл не раздаётся при любом регистре: ' + guarded, probe.status === 404, String(probe.status));
  }
  for (const publicPath of ['/admin/js/admin.js', '/js/site-data.json', '/assets/img/editorial-bread.jpg', '/assets/fonts/golos-cyrillic.woff2']) {
    const asset = await fetch(base + publicPath, { method: 'HEAD' });
    check('Публичный ресурс отдаётся: ' + publicPath, asset.ok, String(asset.status));
  }
  const fixtureDir = path.join(tempDir, 'credential-output');
  const bootstrap = spawnSync(process.execPath, ['--input-type=module', '-e',
    "import { loadAdminPassword } from './server/auth.js'; loadAdminPassword(process.argv[1]);", fixtureDir], {
    cwd: root, env: { ...process.env, ADMIN_PASSWORD: '' }, encoding: 'utf8', timeout: 10_000
  });
  const fixtureFile = path.join(fixtureDir, 'admin-password.txt');
  const generated = bootstrap.status === 0 && fs.existsSync(fixtureFile) ? fs.readFileSync(fixtureFile, 'utf8').trim() : '';
  check('Первый запуск сохраняет локальный пароль', Boolean(generated));
  check('Первый запуск не записывает пароль в stdout/stderr',
    Boolean(generated) && !(bootstrap.stdout + bootstrap.stderr).includes(generated));
  const login = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ password: 'http-test' })
  });
  check('Вход в админку с текущим паролем работает', login.status === 200, String(login.status));
  check('Вход не возвращает пароль клиенту', login.ok && !(await login.text()).includes('http-test'));
  r = await fetch(base + '/admin/', { method: 'POST' });
  check('POST на статику: 405', r.status === 405);
  console.log('\n=== Итог HTTP: ' + (failures ? failures + ' ошибок' : 'все проверки пройдены') + ' ===');
})().catch(e => { console.error(e); failures++; }).finally(() => {
  server.kill();
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) {}
  setTimeout(() => process.exit(failures ? 1 : 0), 100);
});
