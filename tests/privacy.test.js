import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixture = JSON.parse(await readFile(new URL('./contact-privacy.fixture.json', import.meta.url), 'utf8'));
const message = { name: 'Тестовый посетитель', email: 'visitor@example.invalid', message: 'Локальная проверка формы' };

async function startSite(t, settings) {
  const directory = await mkdtemp(join(tmpdir(), 'brand-privacy-'));
  const dbPath = join(directory, 'test.sqlite');
  const reserved = createServer();
  reserved.listen(0, '127.0.0.1');
  await once(reserved, 'listening');
  const { port } = reserved.address();
  await new Promise(resolve => reserved.close(resolve));
  const config = settings ? join(directory, 'privacy.json') : '';
  if (settings) await writeFile(config, JSON.stringify(settings));
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DB_PATH: dbPath,
      ADMIN_PASSWORD: 'privacy-test-only', CONTACT_PRIVACY_FILE: config },
    stdio: 'ignore'
  });
  const stopped = once(child, 'exit');
  t.after(async () => {
    child.kill();
    await stopped;
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 40; i++) {
    if (child.exitCode !== null) break;
    if (await fetch(base + '/api/content').then(res => res.ok, () => false)) return { base, dbPath };
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Isolated test server did not start');
}

function post(base, extra = {}) {
  return fetch(base + '/api/contact', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ ...message, ...extra })
  });
}

function inspect(dbPath, callback) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return callback(db);
  } finally {
    db.close();
  }
}

test('missing launch configuration closes the endpoint and leaves legal links available', async t => {
  const { base, dbPath } = await startSite(t);
  assert.equal((await post(base)).status, 503);
  const state = await (await fetch(base + '/api/privacy')).json();
  assert.equal(state.contactEnabled, false);
  for (const path of ['/', '/about.html', '/contacts.html', '/products.html', '/product-detail.html', '/recipes.html', '/recipe-detail.html', '/page.html']) {
    const page = await fetch(base + path);
    assert.equal(page.status, 200, path);
    assert.equal(page.headers.has('set-cookie'), false, path);
    assert.match(await page.text(), /<footer[\s\S]*href="\/privacy\.html"/i, path);
  }
  const privacy = await fetch(base + '/privacy.html');
  assert.match(await privacy.text(), /форма обратной связи отключена/i);
  const contacts = await (await fetch(base + '/contacts.html')).text();
  assert.match(contacts, /<form[^>]+id="contact-form"[^>]+\bhidden\b/i);
  assert.match(contacts, /<input[^>]+name="consent"[^>]+\brequired\b/i);
  assert.doesNotMatch(contacts, /<input[^>]+name="consent"[^>]+\bchecked\b/i);
  assert.equal(inspect(dbPath, db => db.prepare('SELECT count(*) AS total FROM messages').get().total), 0);
});

test('an incomplete document cannot enable collection', async t => {
  const { base } = await startSite(t, { ...fixture, consent: '' });
  assert.equal((await post(base)).status, 503);
  assert.equal((await (await fetch(base + '/api/privacy')).json()).contactEnabled, false);
});

test('a current affirmative consent is stored atomically with its document', async t => {
  const { base, dbPath } = await startSite(t, fixture);
  const legal = await fetch(base + '/api/privacy');
  assert.equal(legal.status, 200);
  const state = await legal.json();
  assert.equal(state.contactEnabled, true);
  assert.match(state.consentVersion, /^[a-f0-9]{64}$/);
  assert.equal(state.operator.inn, fixture.operator.inn);
  const policy = await (await fetch(base + '/privacy.html')).text();
  const consent = await (await fetch(base + '/consent.html')).text();
  assert.ok(policy.includes(fixture.policy));
  assert.ok(consent.includes(fixture.consent));
  assert.ok(consent.includes('&lt;только тест&gt;'));
  assert.ok(!consent.includes('<только тест>'));
  assert.equal((await post(base, { consentVersion: state.consentVersion })).status, 400);
  assert.equal((await post(base, { consent: 'true', consentVersion: state.consentVersion })).status, 400);
  assert.equal((await post(base, { consent: true, consentVersion: 'old' })).status, 409);
  const accepted = await post(base, { consent: true, consentVersion: state.consentVersion });
  assert.equal(accepted.status, 201);
  const { id } = await accepted.json();
  const evidence = inspect(dbPath, db => db.prepare(
    'SELECT m.created_at, c.document_version, c.document_json FROM messages m JOIN message_consents c ON c.message_id = m.id WHERE m.id = ?'
  ).get(id));
  assert.ok(Number.isFinite(Date.parse(evidence.created_at)));
  assert.equal(evidence.document_version, state.consentVersion);
  assert.deepEqual(JSON.parse(evidence.document_json), { operator: fixture.operator, text: fixture.consent });
  assert.equal(inspect(dbPath, db => db.prepare('SELECT count(*) AS total FROM messages').get().total), 1);

  const login = await fetch(base + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ password: 'privacy-test-only' })
  });
  assert.equal(login.status, 200);
  const session = login.headers.get('set-cookie')?.split(';', 1)[0];
  assert.ok(session);
  const deleted = await fetch(base + '/api/admin/messages/' + id, {
    method: 'DELETE', headers: { Cookie: session, Origin: base }
  });
  assert.equal(deleted.status, 200);
  assert.equal(inspect(dbPath, db => db.prepare('SELECT count(*) AS total FROM message_consents').get().total), 0);
});
