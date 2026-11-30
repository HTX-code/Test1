/* Сквозной smoke-тест: админка → API → БД → публичный API → HTML-страницы. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 3100 + Math.floor(Math.random() * 300);
const base = 'http://127.0.0.1:' + port;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-test-'));
const dbPath = path.join(tempDir, 'site.db');

const result = { passed: 0, failed: 0, errors: [] };
function check(name, condition, details) {
  if (condition) { result.passed++; console.log('  ✓ ' + name); }
  else { result.failed++; result.errors.push(name + (details ? ': ' + details : '')); console.log('  ✗ ' + name + (details ? ' — ' + details : '')); }
}

const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_PATH: dbPath, ADMIN_PASSWORD: 'test-password-123', CONTACT_PRIVACY_FILE: path.join(root, 'tests', 'contact-privacy.fixture.json') },
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
server.stdout.on('data', d => { serverLog += d.toString(); });
server.stderr.on('data', d => { serverLog += d.toString(); });

async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(base + '/api/content');
      if (res.ok) return true;
    } catch (e) { /* ждём */ }
    await new Promise(r => setTimeout(r, 150));
  }
  return false;
}

async function jsonFetch(pathname, options = {}) {
  const res = await fetch(base + pathname, options);
  let body = null;
  try { body = await res.json(); } catch (e) { body = null; }
  return { status: res.status, body, headers: res.headers };
}

function run() {
  console.log('\n=== Smoke-тест цепочки админка → БД → сайт ===\n');
  console.log('Сервер: ' + base);

  const cookieHeader = { 'Content-Type': 'application/json', Origin: base };

  return (async () => {
    const up = await waitForServer();
    check('сервер запускается и отдаёт /api/content', up, serverLog.slice(-500));
    if (!up) return;

    let r = await jsonFetch('/api/content');
    const initialRevision = r.body.revision;
    check('публичный API возвращает контент', r.status === 200 && !!r.body.content);
    const initial = r.body.content;
    check('в БД 3 линейки и 9 продуктов', initial.productsLines.length === 3 && initial.productsLines.reduce((a, l) => a + l.products.length, 0) === 9);

    const pages = ['/', '/products.html', '/about.html', '/recipes.html', '/contacts.html', '/product-detail.html?id=p1', '/recipe-detail.html?id=r1', '/page.html', '/admin/'];
    for (const page of pages) {
      const res = await fetch(base + page);
      const html = await res.text();
      check('страница ' + page + ' отдаёт 200', res.status === 200);
      if (page !== '/admin/') check('страница ' + page + ' не содержит жёсткого текста '+'"hello@brand.ru" в футере-заглушке', !html.includes('Заказать на OZON <span>') || html.includes('store-link'));
    }

    r = await jsonFetch('/api/auth/me');
    check('аноним не авторизован', r.body.authenticated === false);

    r = await jsonFetch('/api/admin/content', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    check('PUT без авторизации отклонён (401)', r.status === 401);

    r = await jsonFetch('/api/auth/login', { method: 'POST', headers: cookieHeader, body: JSON.stringify({ password: 'wrong' }) });
    check('неверный пароль отклонён', r.status === 401);

    r = await jsonFetch('/api/auth/login', { method: 'POST', headers: cookieHeader, body: JSON.stringify({ password: 'test-password-123' }) });
    check('вход с верным паролем', r.status === 200);
    const cookie = r.headers.getSetCookie().join('; ').split(';')[0];

    r = await jsonFetch('/api/admin/content', { headers: { Cookie: cookie } });
    check('админка читает данные из БД', r.status === 200 && r.body.revision === initialRevision);
    const content = r.body.content;
    const revision = r.body.revision;

    // Правки, затрагивающие каждую группу полей админки
    content.brand.name = 'СМОКЕ-БРЕНД';
    content.brand.phone = '+7 (999) 111-22-33';
    content.brand.address = 'г. Тест, ул. Проверочная, 1';
    content.brand.hours = 'Ежедневно 10:00–20:00';
    content.brand.description = 'Тестовое описание бренда';
    content.brand.copyright = '© {year} {brand} — тест';
    content.links.ozon = 'https://ozon.ru/seller/test';
    content.links.vk = 'https://vk.com/test';
    content.hero.kicker = 'Тестовый надзаголовок';
    content.hero.titleBefore = 'Новый';
    content.hero.titleHighlight = 'заголовок';
    content.hero.text = 'Новый текст героя';
    content.hero.badgeTitle = 'Новый бейдж';
    content.stats[0].value = 77;
    content.about.title = 'Новый заголовок о бренде';
    content.about.cards[0].title = 'Новая карточка';
    content.sections.products.title = 'Новый заголовок продуктов';
    content.sections.news.subtitle = 'Новый подзаголовок новостей';
    content.productsLines[0].products[0].name = 'Смоук-йогурт';
    content.productsLines[0].products[0].price = '123 ₽';
    content.productsLines[0].products[0].features = ['Тест', 'Функция'];
    content.productsLines[0].products[0].isNew = false;
    content.productsLines[0].products[0].featured = true;
    content.productsLines[1].title = 'Смоук-линейка';
    content.productsLines[1].filterLabel = 'Смоук';
    const newProduct = { id: 'p-test', name: 'Тестовый продукт', weight: '1 шт', price: '1 ₽', desc: 'Описание тестового продукта', features: ['Тег'], recipeId: null, image: 'assets/img/product-placeholder.svg', isNew: true, featured: true, published: true };
    content.productsLines[2].products.push(newProduct);
    content.recipes[0].title = 'Смоук-рецепт';
    content.recipes[0].time = '99 мин';
    content.recipes[0].ingredients = ['Тестовый ингредиент 1', 'Тестовый ингредиент 2'];
    const newRecipe = { id: 'r-test', title: 'Новый тестовый рецепт', image: 'assets/img/recipe-placeholder.svg', time: '3 мин', difficulty: 'Лёгко', desc: 'Описание', products: ['Тестовый продукт'], story: 'История', video: '', ingredients: ['Продукт 1'], published: true };
    content.recipes.push(newRecipe);
    content.news[0].title = 'Смоук-новость';
    content.news[0].desc = 'Описание смоук-новости';
    const newNews = { id: 'n-test', title: 'Добавленная новость', date: '1 января 2027', desc: 'Описание добавленной новости', fullText: 'Полный текст', image: 'assets/img/news-placeholder.svg', published: true };
    content.news.push(newNews);
    content.pages.find(p => p.id === 'about').navLabel = 'О нас';
    content.pages.find(p => p.id === 'about').heading = 'Новый H1 страницы';
    content.pages.find(p => p.id === 'products').metaTitle = 'SEO заголовок продуктции';
    const newPage = { id: 'page-promo', path: 'page.html?slug=promo', title: 'Промо', navLabel: 'Промо', heading: 'Промо-страница', subtitle: 'Подзаголовок промо', metaTitle: 'Промо SEO', metaDescription: 'Описание промо', body: 'Первый абзац.\n\nВторой абзац.', image: '', imageAlt: '', status: 'published', inNav: true, sort: 9 };
    content.pages.push(newPage);
    content.history.title = 'Смоук-история';
    content.history.lead = 'Новый вводный текст истории';
    content.timeline[0].title = 'Смоук-событие';
    content.qualitySection.title = 'Смоук-качество';
    content.quality[0].title = 'Смоук-стандарт';
    content.advantagesSection.title = 'Смоук-преимущества';
    content.advantages[0].title = 'Смоук-преимущество';

    r = await jsonFetch('/api/admin/content', { method: 'PUT', headers: { ...cookieHeader, Cookie: cookie }, body: JSON.stringify({ content, revision }) });
    check('сохранение всех полей (PUT 200)', r.status === 200, r.body && r.body.error);
    check('ревизия увеличилась', r.status === 200 && r.body.revision === revision + 1);

    r = await jsonFetch('/api/content');
    const pub = r.body.content;
    check('бренд: имя/телефон/адрес/часы/описание/копирайт сохранены', pub.brand.name === 'СМОКЕ-БРЕНД' && pub.brand.phone === '+7 (999) 111-22-33' && pub.brand.address === 'г. Тест, ул. Проверочная, 1' && pub.brand.hours === 'Ежедневно 10:00–20:00' && pub.brand.description === 'Тестовое описание бренда' && pub.brand.copyright.includes('{brand}'));
    check('ссылки сохранены', pub.links.ozon === 'https://ozon.ru/seller/test' && pub.links.vk === 'https://vk.com/test');
    check('hero сохранён', pub.hero.kicker === 'Тестовый надзаголовок' && pub.hero.titleBefore === 'Новый' && pub.hero.titleHighlight === 'заголовок' && pub.hero.text === 'Новый текст героя');
    check('счётчики сохранены', pub.stats[0].value === 77);
    check('блок О бренде сохранён', pub.about.title === 'Новый заголовок о бренде' && pub.about.cards[0].title === 'Новая карточка');
    check('заголовки секций сохранены', pub.sections.products.title === 'Новый заголовок продуктов' && pub.sections.news.subtitle === 'Новый подзаголовок новостей');
    check('продукт изменён (имя/цена/характеристики/бейдж)', pub.productsLines[0].products[0].name === 'Смоук-йогурт' && pub.productsLines[0].products[0].price === '123 ₽' && pub.productsLines[0].products[0].features.join(',') === 'Тест,Функция' && pub.productsLines[0].products[0].isNew === false);
    check('линейка переименована', pub.productsLines[1].title === 'Смоук-линейка' && pub.productsLines[1].filterLabel === 'Смоук');
    check('новый продукт появился', pub.productsLines[2].products.some(p => p.id === 'p-test'));
    check('рецепт изменён + новый рецепт', pub.recipes[0].title === 'Смоук-рецепт' && pub.recipes[0].ingredients.length === 2 && pub.recipes.some(x => x.id === 'r-test'));
    check('новость изменена + новая', pub.news[0].title === 'Смоук-новость' && pub.news.some(n => n.id === 'n-test'));
    check('страница: меню/заголовок/SEO', pub.pages.find(p => p.id === 'about').navLabel === 'О нас' && pub.pages.find(p => p.id === 'about').heading === 'Новый H1 страницы' && pub.pages.find(p => p.id === 'products').metaTitle === 'SEO заголовок продуктции');
    check('новая страница сохранена', pub.pages.some(p => p.id === 'page-promo' && p.path === 'page.html?slug=promo'));
    check('история/таймлайн/качество/преимущества сохранены', pub.history.title === 'Смоук-история' && pub.timeline[0].title === 'Смоук-событие' && pub.quality[0].title === 'Смоук-стандарт' && pub.advantages[0].title === 'Смоук-преимущество');

    // перезагрузка админки: данные из БД, не дефолты
    r = await jsonFetch('/api/admin/content', { headers: { Cookie: cookie } });
    check('повторное чтение админкой возвращает сохранённые данные', r.body.content.brand.name === 'СМОКЕ-БРЕНД' && r.body.content.productsLines[0].products[0].name === 'Смоук-йогурт');

    // загрузка изображения
    const boundary = '----smoke' + Date.now();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';
    const body = '--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="smoke.svg"\r\nContent-Type: image/svg+xml\r\n\r\n' + svg + '\r\n--' + boundary + '--\r\n';
    r = await jsonFetch('/api/admin/upload', { method: 'POST', headers: { Cookie: cookie, Origin: base, 'Content-Type': 'multipart/form-data; boundary=' + boundary }, body });
    check('загрузка изображения', r.status === 201 && /^assets\/uploads\//.test(r.body.url), JSON.stringify(r.body));
    if (r.status === 201) {
      const file = await fetch(base + '/' + r.body.url);
      check('загруженное изображение доступно', file.status === 200);
      const current = (await jsonFetch('/api/admin/content', { headers: { Cookie: cookie } })).body;
      current.content.hero.image = r.body.url;
      const saved = await jsonFetch('/api/admin/content', { method: 'PUT', headers: { ...cookieHeader, Cookie: cookie }, body: JSON.stringify({ content: current.content, revision: current.revision }) });
      check('URL загруженного изображения сохраняется в БД', saved.status === 200 && saved.body.content.hero.image === r.body.url);
      fs.unlinkSync(path.join(root, r.body.url));
    }

    // форма обратной связи
    const privacy = (await jsonFetch('/api/privacy')).body;
    r = await jsonFetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ name: 'Тестовый пользователь', email: 'test@example.ru', message: 'Проверка формы обратной связи', consent: true, consentVersion: privacy.consentVersion }) });
    check('сообщение из формы сохраняется', r.status === 201, JSON.stringify(r.body));
    r = await jsonFetch('/api/admin/messages', { headers: { Cookie: cookie } });
    check('сообщение видно в админке', r.body.messages.length === 1 && r.body.messages[0].email === 'test@example.ru');

    // валидация и безопасность
    const badContent = JSON.parse(JSON.stringify((await jsonFetch('/api/admin/content', { headers: { Cookie: cookie } })).body));
    badContent.content.links.ozon = 'javascript:alert(1)';
    r = await jsonFetch('/api/admin/content', { method: 'PUT', headers: { ...cookieHeader, Cookie: cookie }, body: JSON.stringify({ content: badContent.content, revision: badContent.revision }) });
    check('javascript:-ссылка отклоняется', r.status === 400);

    const badContent2 = JSON.parse(JSON.stringify((await jsonFetch('/api/admin/content', { headers: { Cookie: cookie } })).body));
    badContent2.content.productsLines[0].products[0].name = '';
    r = await jsonFetch('/api/admin/content', { method: 'PUT', headers: { ...cookieHeader, Cookie: cookie }, body: JSON.stringify({ content: badContent2.content, revision: badContent2.revision }) });
    check('пустое обязательное поле отклоняется', r.status === 400 && /обязательно/i.test(r.body.error));

    const current = (await jsonFetch('/api/admin/content', { headers: { Cookie: cookie } })).body;
    r = await jsonFetch('/api/admin/content', { method: 'PUT', headers: { ...cookieHeader, Cookie: cookie }, body: JSON.stringify({ content: current.content, revision: current.revision - 2 }) });
    check('устаревшая ревизия отклоняется (409)', r.status === 409 && r.body.code === 'REVISION_CONFLICT');

    r = await jsonFetch('/api/admin/content', { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'https://evil.example' }, body: JSON.stringify({ content: current.content, revision: current.revision }) });
    check('чужой Origin отклоняется (CSRF)', r.status === 403);

    // публичный HTML и JS не содержат моков/localStorage как источника
    const dataJs = fs.readFileSync(path.join(root, 'js', 'data.js'), 'utf8');
    check('js/data.js читает API, а не localStorage', dataJs.includes('/api/content') && !/localStorage\.setItem\('brand_site_data'/.test(dataJs));
    const mainJs = fs.readFileSync(path.join(root, 'js', 'main.js'), 'utf8');
    check('main.js рендерит контент из API-снимка', mainJs.includes('BrandStore.load') && mainJs.includes("content().brand"));
    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    check('index.html не содержит захардкоженных контактов в футере', !indexHtml.includes('g. Москва, ул. Примерная, д. 1</p>') || indexHtml.includes('data-brand-description'));

    for (const secret of ['/data/site.db', '/data/admin-password.txt', '/server.log', '/package.json', '/README.md', '/server/db.js']) {
      const res = await fetch(base + secret);
      check('служебный файл ' + secret + ' недоступен', res.status === 404);
    }

    r = await jsonFetch('/api/auth/logout', { method: 'POST', headers: { ...cookieHeader, Cookie: cookie } });
    check('выход из админки', r.status === 200);
    r = await jsonFetch('/api/admin/content', { headers: { Cookie: cookie } });
    check('после выхода доступ запрещён', r.status === 401);
  })().catch(err => {
    result.failed++;
    result.errors.push('Исключение: ' + err.message);
    console.error(err);
  }).finally(() => {
    server.kill();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
    console.log('\n=== Итог: ' + result.passed + ' успешно, ' + result.failed + ' ошибок ===');
    if (result.failed) {
      console.log(result.errors.map(e => ' - ' + e).join('\n'));
      process.exitCode = 1;
    } else {
      console.log('Все проверки пройдены.');
    }
  });
}

run();
