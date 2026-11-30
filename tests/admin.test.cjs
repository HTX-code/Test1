/* Тест админ-интерфейса: выполняет admin/js/admin.js в эмуляции DOM
   и проверяет, что каждое поле формы реально уходит в API (PUT) и затем читается обратно. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { Document } = require('./dom.cjs');

const root = path.resolve(__dirname, '..');
const port = 3100 + Math.floor(Math.random() * 300);
const base = 'http://127.0.0.1:' + port;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-admin-test-'));
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_PATH: path.join(tempDir, 'site.db'), ADMIN_PASSWORD: 'admin-test-pass' },
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
server.stdout.on('data', d => { serverLog += d.toString(); });
server.stderr.on('data', d => { serverLog += d.toString(); });
server.on('exit', (code) => { serverLog += '\n[server exited ' + code + ']'; });

let failures = 0;
function check(name, condition, details) {
  if (condition) console.log('  ✓ ' + name);
  else { failures++; console.log('  ✗ ' + name + (details ? ' — ' + details : '')); }
}

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(base + '/api/content'); if (r.ok) return true; } catch (e) { /* wait */ }
    await new Promise(r => setTimeout(r, 150));
  }
  return false;
}

function makeAdminEnv() {
  const html = fs.readFileSync(path.join(root, 'admin', 'index.html'), 'utf8');
  const document = new Document(html);
  const listeners = [];
  const sandbox = {
    document,
    console,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
    URLSearchParams,
    FormData: class {},
    cookieJar: [],
    fetch: async (url, opts = {}) => {
      const headers = { ...(opts.headers || {}) };
      if (sandbox.cookieJar.length && !headers.Cookie && !headers.cookie) headers.Cookie = sandbox.cookieJar.join('; ');
      const res = await fetch(base + url, { ...opts, headers });
      const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
      for (const c of setCookies) {
        const pair = c.split(';')[0];
        const name = pair.split('=')[0];
        sandbox.cookieJar = sandbox.cookieJar.filter(x => x.split('=')[0] !== name);
        if (pair.split('=')[1]) sandbox.cookieJar.push(pair);
      }
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { json = null; }
      return { ok: res.ok, status: res.status, json: async () => json };
    },
    location: { pathname: '/admin/index.html', search: '', href: base + '/admin/', reload() {} },
    history: { replaceState() {} },
    navigator: {},
    performance: { now: () => Date.now() },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    IntersectionObserver: class { observe() {} unobserve() {} },
    Node: { TEXT_NODE: 3 },
    CustomEvent: class { constructor(type, opts) { this.type = type; Object.assign(this, opts); } },
    localStorage: { getItem: () => null, setItem() {} },
    confirm: () => true,
    alert: (msg) => { throw new Error('alert: ' + msg); }
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = (type, fn) => { if (type === 'beforeunload') listeners.push(fn); };
  sandbox.dispatchEvent = () => {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'admin', 'js', 'admin.js'), 'utf8') + '\n;window.__ADMIN__ = admin;', sandbox, { filename: 'admin.js' });
  return { document, sandbox, admin: sandbox.__ADMIN__ };
}

(async () => {
  console.log('\n=== Тест админ-панели ===\n');
  if (!(await waitForServer())) { console.error('Сервер не запустился:\n' + serverLog); failures++; return; }
  const { document, sandbox, admin } = makeAdminEnv();
  await admin.init();
  if (!serverLog) await new Promise(r => setTimeout(r, 200));
  check('сервер работает', serverLog.length >= 0 && (await fetch(base + '/api/content')).ok, serverLog.slice(-400));

  check('экран входа показан без сессии', document.getElementById('login-screen').hidden === false);

  const loginForm = document.getElementById('login-form');
  loginForm.elements.password.value = 'admin-test-pass';
  await admin.login({ preventDefault() {}, target: loginForm });
  check('вход выполнен, админка открыта', document.getElementById('admin-app').hidden === false);
  check('данные загружены из БД', !!admin.state.content && admin.state.revision >= 1);
  check('пароль очищен после входа', loginForm.elements.password.value === '');

  // ---- Настройки: меняем КАЖДОЕ поле формы ----
  const s = document.getElementById('settings-form');
  const settingsValues = {
    brandName: 'Админ-тест Бренд', brandMark: 'AT', email: 'admin@test.ru', phone: '+7 (900) 123-45-67',
    address: 'г. Тест, ул. Админская, 5', hours: 'Круглосуточно', description: 'Описание из админки',
    copyright: '© {year} {brand} — админ-тест', linkOzon: 'https://ozon.ru/seller/admin-test', linkWb: 'https://wildberries.ru/seller/admin-test',
    linkYm: 'https://market.yandex.ru/seller/admin-test', linkVk: 'https://vk.com/admin-test', linkTg: 'https://t.me/admin_test', linkWa: 'https://wa.me/79990001122',
    mapLat: '59.9343', mapLng: '30.3351', mapZoom: '12'
  };
  Object.entries(settingsValues).forEach(([k, v]) => { s.elements[k].value = v; });
  check('изменения настроек помечены как несохранённые', (admin.markDirty(), admin.state.dirty === true));
  await admin.saveAll();
  check('настройки сохранены без ошибок', admin.state.dirty === false, document.getElementById('admin-toast').textContent);

  let pub = await (await fetch(base + '/api/content')).json();
  const p = pub.content;
  check('БД: имя бренда', p.brand.name === 'Админ-тест Бренд');
  check('БД: буква логотипа', p.brand.logoMark === 'AT');
  check('БД: email', p.brand.email === 'admin@test.ru');
  check('БД: телефон', p.brand.phone === '+7 (900) 123-45-67');
  check('БД: адрес', p.brand.address === 'г. Тест, ул. Админская, 5');
  check('БД: часы', p.brand.hours === 'Круглосуточно');
  check('БД: описание', p.brand.description === 'Описание из админки');
  check('БД: копирайт', p.brand.copyright === '© {year} {brand} — админ-тест');
  check('БД: OZON', p.links.ozon === 'https://ozon.ru/seller/admin-test');
  check('БД: Wildberries', p.links.wildberries === 'https://wildberries.ru/seller/admin-test');
  check('БД: Яндекс', p.links.yandex === 'https://market.yandex.ru/seller/admin-test');
  check('БД: VK', p.links.vk === 'https://vk.com/admin-test');
  check('БД: Telegram', p.links.tg === 'https://t.me/admin_test');
  check('БД: WhatsApp', p.links.wa === 'https://wa.me/79990001122');
  check('БД: координаты карты', p.map.lat === 59.9343 && p.map.lng === 30.3351 && p.map.zoom === 12);

  // ---- Перечитать настройки (как при перезагрузке страницы) ----
  admin.state.content = null;
  await admin.loadFromDb();
  const reloaded = document.getElementById('settings-form');
  check('после перезагрузки в поле «Название бренда» данные из БД', reloaded.elements.brandName.value === 'Админ-тест Бренд');
  check('после перезагрузки телефон из БД', reloaded.elements.phone.value === '+7 (900) 123-45-67');
  check('после перезагрузки координаты из БД', reloaded.elements.mapLat.value === '59.9343' && reloaded.elements.mapZoom.value === '12');

  // ---- Превью изображения обновляется при вводе пути ----
  {
    const aboutForm = document.getElementById('about-form');
    const imageInput = aboutForm.querySelector('.image-row input[type=text]');
    imageInput.value = 'assets/img/test-preview.svg';
    imageInput.dispatchEvent({ type: 'input' });
    check('превью изображения обновляется из поля пути', aboutForm.querySelector('[data-preview="about.image"]').getAttribute('src') === 'assets/img/test-preview.svg');
    imageInput.value = 'assets/img/about-img.svg';
    imageInput.dispatchEvent({ type: 'input' });
  }

  // ---- Hero / About / History / Quality / Advantages формы ----
  const hero = document.getElementById('hero-form');
  const heroValues = { kicker: 'Kicker из админки', titleBefore: 'Заголовок', titleHighlight: 'акцент', titleAfter: 'конец', text: 'Текст героя', badgeTitle: 'Бейдж', badgeSubtitle: 'Подпись бейджа', primaryLabel: 'Кнопка 1', primaryHref: 'products.html', secondaryLabel: 'Кнопка 2', secondaryHref: 'about.html', imageAlt: 'Alt героя' };
  Object.entries(heroValues).forEach(([k, v]) => { hero.elements[k].value = v; });

  const about = document.getElementById('about-form');
  ['kicker', 'title', 'text', 'imageAlt'].forEach(k => { about.elements[k].value = 'About ' + k; });

  const history = document.getElementById('history-form');
  history.elements.title.value = 'История из админки';
  history.elements.lead.value = 'Лид истории';
  history.elements.imageAlt.value = 'Alt истории';

  const quality = document.getElementById('quality-form');
  quality.elements.kicker.value = 'Качество kicker';
  quality.elements.title.value = 'Качество title';
  quality.elements.subtitle.value = 'Качество subtitle';

  const adv = document.getElementById('advantages-form');
  adv.elements.title.value = 'Преимущества title';
  adv.elements.subtitle.value = 'Преимущества subtitle';

  document.querySelectorAll('#sections-editor [data-bind]').forEach(el => {
    el.value = el.dataset.bind === 'sections.where.image' ? 'assets/img/where-img.svg' : 'Section ' + el.dataset.bind;
  });

  await admin.saveAll();
  pub = await (await fetch(base + '/api/content')).json();
  const h = pub.content;
  check('hero: все поля сохранены', h.hero.kicker === 'Kicker из админки' && h.hero.titleBefore === 'Заголовок' && h.hero.titleHighlight === 'акцент' && h.hero.titleAfter === 'конец' && h.hero.text === 'Текст героя' && h.hero.badgeTitle === 'Бейдж' && h.hero.badgeSubtitle === 'Подпись бейджа' && h.hero.primaryLabel === 'Кнопка 1' && h.hero.secondaryHref === 'about.html');
  check('about: поля сохранены', h.about.kicker === 'About kicker' && h.about.title === 'About title' && h.about.text === 'About text');
  check('history: поля сохранены', h.history.title === 'История из админки' && h.history.lead === 'Лид истории');
  check('qualitySection: сохранено', h.qualitySection.title === 'Качество title' && h.qualitySection.subtitle === 'Качество subtitle');
  check('advantagesSection: сохранено', h.advantagesSection.title === 'Преимущества title' && h.advantagesSection.subtitle === 'Преимущества subtitle');
  check('заголовки секций сохранены', h.sections.products.title === 'Section sections.products.title' && h.sections.where.subtitle === 'Section sections.where.subtitle');

  // ---- Продукт через модалку ----
  admin.openProduct(null);
  const productForm = document.getElementById('product-form');
  productForm.elements.name.value = 'Продукт из админки';
  productForm.elements.lineId.value = 'dairy';
  productForm.elements.weight.value = '250 г';
  productForm.elements.price.value = '999 ₽';
  productForm.elements.desc.value = 'Описание продукта из админки';
  productForm.elements.features.value = 'Тег1, Тег2, Тег3';
  productForm.elements.recipeId.value = 'r1';
  productForm.elements.image.value = 'assets/img/product-placeholder.svg';
  productForm.elements.isNew.checked = true;
  productForm.elements.featured.checked = true;
  productForm.elements.published.checked = true;
  await admin.handleModalSubmit({ preventDefault() {} }, productForm);
  await new Promise(r => setTimeout(r, 300));
  pub = await (await fetch(base + '/api/content')).json();
  const created = pub.content.productsLines.find(l => l.id === 'dairy').products.find(x => x.name === 'Продукт из админки');
  check('продукт создан через форму и сохранён в БД', !!created, JSON.stringify(pub.content.productsLines[0].products.map(x => x.name)));
  if (created) {
    check('продукт: вес/цена/описание', created.weight === '250 г' && created.price === '999 ₽' && created.desc === 'Описание продукта из админки');
    check('продукт: характеристики разобраны', created.features.join('|') === 'Тег1|Тег2|Тег3');
    check('продукт: рецепт/картинка/бейджи/публикация', created.recipeId === 'r1' && created.image === 'assets/img/product-placeholder.svg' && created.isNew === true && created.featured === true && created.published === true);
  }

  // ---- Редактирование существующего продукта ----
  const existingId = created ? created.id : pub.content.productsLines[0].products[0].id;
  admin.openProduct({ lineId: 'dairy', productId: existingId });
  check('модалка заполнена данными продукта из БД', productForm.elements.name.value === 'Продукт из админки', productForm.elements.name.value);
  productForm.elements.name.value = 'Продукт изменён';
  productForm.elements.published.checked = false;
  await admin.handleModalSubmit({ preventDefault() {} }, productForm);
  await new Promise(r => setTimeout(r, 300));
  pub = await (await fetch(base + '/api/content')).json();
  const edited = pub.content.productsLines[0].products.find(x => x.id === existingId);
  check('изменение продукта сохранено', edited.name === 'Продукт изменён' && edited.published === false);

  // ---- Новая линейка через кнопку «+ Добавить линейку» ----
  document.querySelector('#admin-lines [data-action="new-line"]').click();
  const lineForm = document.getElementById('line-form');
  check('кнопка «+ Добавить линейку» открывает пустую форму', document.getElementById('line-modal').classList.contains('is-open') && lineForm.elements.title.value === '');
  lineForm.elements.title.value = 'Линейка-новинка';
  lineForm.elements.subtitle.value = 'Свежая';
  lineForm.elements.filterLabel.value = 'Новинки';
  lineForm.elements.image.value = 'assets/img/line-placeholder.svg';
  lineForm.elements.published.checked = true;
  await admin.handleModalSubmit({ preventDefault() {} }, lineForm);
  await new Promise(r => setTimeout(r, 300));
  pub = await (await fetch(base + '/api/content')).json();
  const newLine = pub.content.productsLines.find(l => l.title === 'Линейка-новинка');
  check('новая линейка создана через форму', !!newLine);
  if (newLine) check('новая линейка: поля сохранены', newLine.subtitle === 'Свежая' && newLine.filterLabel === 'Новинки' && newLine.published === true && Array.isArray(newLine.products));
  if (newLine) {
    admin.deleteLine(newLine.id);
    await new Promise(r => setTimeout(r, 300));
  }

  // ---- Линейка ----
  admin.openLine('bakery');
  lineForm.elements.title.value = 'Линейка из админки';
  lineForm.elements.subtitle.value = 'Подзаголовок линейки';
  lineForm.elements.filterLabel.value = 'Фильтр';
  await admin.handleModalSubmit({ preventDefault() {} }, lineForm);
  await new Promise(r => setTimeout(r, 300));
  pub = await (await fetch(base + '/api/content')).json();
  const line = pub.content.productsLines.find(l => l.id === 'bakery');
  check('линейка сохранена', line.title === 'Линейка из админки' && line.subtitle === 'Подзаголовок линейки' && line.filterLabel === 'Фильтр');

  // ---- Рецепт ----
  admin.openRecipe('r1');
  const recipeForm = document.getElementById('recipe-form');
  check('модалка рецепта заполнена без ошибок', recipeForm.elements.title.value.length > 0);
  recipeForm.elements.title.value = 'Рецепт из админки';
  recipeForm.elements.time.value = '1 час';
  recipeForm.elements.difficulty.value = 'Сложно';
  recipeForm.elements.desc.value = 'Описание рецепта';
  recipeForm.elements.products.value = 'Продукт А, Продукт Б';
  recipeForm.elements.story.value = 'История рецепта';
  recipeForm.elements.video.value = 'https://www.youtube.com/embed/test';
  recipeForm.elements.ingredients.value = 'Ингредиент 1, Ингредиент 2';
  recipeForm.elements.image.value = 'assets/img/recipe-placeholder.svg';
  await admin.handleModalSubmit({ preventDefault() {} }, recipeForm);
  await new Promise(r => setTimeout(r, 300));
  pub = await (await fetch(base + '/api/content')).json();
  const recipe = pub.content.recipes.find(r => r.id === 'r1');
  check('рецепт сохранён полностью', recipe.title === 'Рецепт из админки' && recipe.time === '1 час' && recipe.difficulty === 'Сложно' && recipe.desc === 'Описание рецепта' && recipe.story === 'История рецепта' && recipe.video === 'https://www.youtube.com/embed/test' && recipe.products.length === 2 && recipe.ingredients.length === 2);

  // ---- Новость ----
  admin.openNews(null);
  const newsForm = document.getElementById('news-form');
  newsForm.elements.title.value = 'Новость из админки';
  newsForm.elements.date.value = '21 ноября 2026';
  newsForm.elements.desc.value = 'Краткое описание';
  newsForm.elements.fullText.value = 'Полный текст новости';
  newsForm.elements.image.value = 'assets/img/news-placeholder.svg';
  await admin.handleModalSubmit({ preventDefault() {} }, newsForm);
  await new Promise(r => setTimeout(r, 300));
  pub = await (await fetch(base + '/api/content')).json();
  const news = pub.content.news.find(n => n.title === 'Новость из админки');
  check('новость создана', !!news);
  if (news) check('новость: все поля', news.date === '21 ноября 2026' && news.desc === 'Краткое описание' && news.fullText === 'Полный текст новости' && news.image === 'assets/img/news-placeholder.svg');

  // ---- Страница ----
  admin.openPage(null);
  const pageForm = document.getElementById('page-form');
  pageForm.elements.title.value = 'Новая страница';
  pageForm.elements.navLabel.value = 'Новая';
  pageForm.elements.path.value = '';
  pageForm.elements.heading.value = 'Заголовок H1';
  pageForm.elements.subtitle.value = 'Подзаголовок';
  pageForm.elements.metaTitle.value = 'SEO Title';
  pageForm.elements.metaDescription.value = 'SEO Description';
  pageForm.elements.body.value = 'Абзац 1\n\nАбзац 2';
  pageForm.elements.imageAlt.value = 'Alt страницы';
  pageForm.elements.inNav.checked = true;
  pageForm.elements.published.checked = true;
  await admin.handleModalSubmit({ preventDefault() {} }, pageForm);
  await new Promise(r => setTimeout(r, 300));
  pub = await (await fetch(base + '/api/content')).json();
  const page = pub.content.pages.find(x => x.title === 'Новая страница');
  check('страница создана с авто-путём', !!page && /^page\.html\?slug=/.test(page.path), page && page.path);
  if (page) {
    check('страница: все поля', page.navLabel === 'Новая' && page.heading === 'Заголовок H1' && page.subtitle === 'Подзаголовок' && page.metaTitle === 'SEO Title' && page.metaDescription === 'SEO Description' && page.body.includes('Абзац 2') && page.inNav === true && page.status === 'published');
    admin.openPage(page.id);
    check('модалка страницы заполняется сохранёнными данными', pageForm.elements.heading.value === 'Заголовок H1');
    pageForm.elements.title.value = 'Новая страница (изменено)';
    await admin.handleModalSubmit({ preventDefault() {} }, pageForm);
    await new Promise(r => setTimeout(r, 300));
    pub = await (await fetch(base + '/api/content')).json();
    const changed = pub.content.pages.find(x => x.id === page.id);
    check('редактирование страницы сохранено', changed.title === 'Новая страница (изменено)' && changed.path === page.path);
  }

  // ---- Своя страница с собственным путём отдаётся сервером ----
  admin.openPage(null);
  pageForm.elements.title.value = 'Своя страница';
  pageForm.elements.path.value = 'custom-sales.html';
  pageForm.elements.heading.value = 'Своя страница H1';
  pageForm.elements.body.value = 'Текст своей страницы';
  pageForm.elements.inNav.checked = false;
  pageForm.elements.published.checked = true;
  await admin.handleModalSubmit({ preventDefault() {} }, pageForm);
  await new Promise(r => setTimeout(r, 300));
  let customRes = await fetch(base + '/custom-sales.html');
  const customHtml = await customRes.text();
  check('страница с собственным .html-путём отдаётся сервером', customRes.status === 200 && customHtml.includes('custom-page-body'), String(customRes.status));
  pub = await (await fetch(base + '/api/content')).json();
  check('своя страница сохранена в БД', pub.content.pages.some(p => p.path === 'custom-sales.html'));

  // ---- Удаление ----
  admin.deleteNews(news.id);
  await new Promise(r => setTimeout(r, 300));
  pub = await (await fetch(base + '/api/content')).json();
  check('удаление новости сохранено в БД', !pub.content.news.some(n => n.id === news.id));
  if (created) {
    admin.deleteProduct('dairy', existingId);
    await new Promise(r => setTimeout(r, 300));
    pub = await (await fetch(base + '/api/content')).json();
    check('удаление продукта сохранено в БД', !pub.content.productsLines.find(l => l.id === 'dairy').products.some(x => x.id === existingId));
  }

  // ---- Проверка ошибок: пустое обязательное поле не отправляется ----
  admin.openProduct(null);
  productForm.elements.name.value = '';
  const revBefore = admin.state.revision;
  const originalToast = admin.toast;
  let errorShown = null;
  admin.toast = function (message, type) { if (type === 'error') errorShown = message; return originalToast.call(this, message, type); };
  await admin.handleModalSubmit({ preventDefault() {} }, productForm);
  await new Promise(r => setTimeout(r, 200));
  admin.toast = originalToast;
  pub = await (await fetch(base + '/api/content')).json();
  check('пустое имя продукта блокирует сохранение и показывает ошибку', admin.state.revision === revBefore && /название/i.test(String(errorShown)) && !pub.content.productsLines.some(l => l.products.some(p => !p.name)), errorShown);

  console.log('\n=== Итог админки: ' + (failures === 0 ? 'все проверки пройдены' : failures + ' ошибок') + ' ===');
})().catch(err => { console.error(err); failures++; }).finally(() => {
  server.kill();
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  setTimeout(() => process.exit(failures ? 1 : 0), 100);
});
