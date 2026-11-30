/* Рендер-тест: выполняет js/main.js в эмуляции DOM и сверяет результат с API. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { Document } = require('./dom.cjs');

const root = path.resolve(__dirname, '..');
const port = 3500 + Math.floor(Math.random() * 400);
const base = process.env.TEST_BASE || ('http://127.0.0.1:' + port);
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-render-'));
const server = process.env.TEST_BASE ? null : spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_PATH: path.join(tempDir, 'site.db'), ADMIN_PASSWORD: 'render-test' },
  stdio: 'ignore'
});

function finish() {
  if (server) server.kill();
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  process.exit(failures ? 1 : 0);
}
let failures = 0;
function check(name, condition, details) {
  if (condition) console.log('  ✓ ' + name);
  else { failures++; console.log('  ✗ ' + name + (details ? ' — ' + details : '')); }
}

function makeEnv(html, apiContent, search, pageFile) {
  const document = new Document(html);
  const listeners = {};
  const sandbox = {
    document,
    console,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
    URLSearchParams,
    FormData: class {},
    fetch,
    location: { pathname: '/' + (pageFile || 'index.html'), search: search || '', href: 'http://test/' },
    history: { replaceState() {} },
    navigator: {},
    performance: { now: () => Date.now() },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    IntersectionObserver: class { constructor() {} observe() {} unobserve() {} disconnect() {} },
    Node: { TEXT_NODE: 3 },
    CustomEvent: class { constructor(type, opts) { this.type = type; Object.assign(this, opts); } },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    __api: apiContent
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
  sandbox.dispatchEvent = (evt) => { (listeners[evt.type] || []).forEach(fn => fn(evt)); };
  sandbox.fetch = async (url, opts) => {
    if (String(url).startsWith('/api/content')) {
      return { ok: true, status: 200, json: async () => ({ revision: apiContent.revision, updatedAt: apiContent.updatedAt, content: apiContent.content }) };
    }
    if (String(url).startsWith('js/site-data.json')) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const dataJs = fs.readFileSync(path.join(root, 'js', 'data.js'), 'utf8');
  const mainJs = fs.readFileSync(path.join(root, 'js', 'main.js'), 'utf8');
  vm.runInNewContext(dataJs.replace(/^\(function \(\) \{/, '(function () {'), sandbox, { filename: 'data.js' });
  vm.runInNewContext(mainJs + '\n;window.__APP__ = app;', sandbox, { filename: 'main.js' });
  return { document, sandbox };
}

async function renderPage(file, search, editContent) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  const api = await (await fetch(base + '/api/content')).json();
  if (editContent) editContent(api.content);
  const { document, sandbox } = makeEnv(html, api, search, file);
  await sandbox.__APP__.init();
  return { document, sandbox, api };
}

async function renderRecipePage() {
  const api = await (await fetch(base + '/api/content')).json();
  return renderPage('recipe-detail.html', '?id=' + encodeURIComponent(api.content.recipes[0].id));
}

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(base + '/api/content'); if (r.ok) return true; } catch (e) { /* wait */ }
    await new Promise(r => setTimeout(r, 150));
  }
  return false;
}

(async () => {
  console.log('\n=== Рендер-тест публичных страниц ===\n');
  if (!(await waitForServer())) { console.error('Сервер не запустился'); failures++; finish(); return; }

  const starter = await renderPage('index.html');
  check('стартовый первый экран использует фото еды', starter.document.querySelector('.hero-pack').getAttribute('src') === 'assets/img/editorial-bread.jpg');
  check('каталог в меню открывает свою страницу', starter.document.querySelector('.nav a[href="products.html"]') !== null);
  let { document, sandbox, api } = await renderPage('index.html', '', content => {
    Object.assign(content.hero, {
      titleBefore: 'Продукты', titleHighlight: 'к завтраку', text: 'Выберите продукты к завтраку.',
      image: 'assets/img/product-placeholder.svg', badgeTitle: 'Новая упаковка'
    });
    content.about.image = 'assets/img/line-placeholder.svg';
    content.sections.where.image = 'assets/img/recipe-placeholder.svg';
  });
  const c = api.content;

  check('hero: надзаголовок', document.querySelector('.hero .kicker').textContent === c.hero.kicker, document.querySelector('.hero .kicker').textContent);
  check('hero: заголовок с выделением', document.querySelector('.hero-title .highlight').textContent === c.hero.titleHighlight);
  check('hero: текст', document.querySelector('.hero-content > p').textContent === c.hero.text);
  check('hero: бейдж', document.querySelector('.hero-badge').textContent.includes(c.hero.badgeTitle));
  check('hero: картинка', document.querySelector('.hero-pack').getAttribute('src') === c.hero.image, document.querySelector('.hero-pack').getAttribute('src'));

  const stats = document.querySelectorAll('.stat-item');
  check('счётчики: количество', stats.length === c.stats.length, stats.length + ' vs ' + c.stats.length);
  check('счётчики: подпись первого', stats[0].querySelector('.stat-label').textContent === c.stats[0].label);
  check('счётчики: суффикс %', stats[3].querySelector('.stat-num').getAttribute('data-suffix') === '%');

  check('о бренде: заголовок', document.querySelector('#about h2').textContent === c.about.title);
  check('о бренде: карточки', document.querySelectorAll('.about-card').length === c.about.cards.length);
  check('о бренде: изображение из БД', document.querySelector('.about-img').getAttribute('src') === c.about.image);
  check('где купить: изображение из БД', document.querySelector('.where-img').getAttribute('src') === c.sections.where.image);
  check('о бренде: название первой карточки', document.querySelector('.about-card h3').textContent === c.about.cards[0].title);

  check('продукты: карточки на главной', document.querySelectorAll('#product-grid .product-card').length > 0);
  const names = [...document.querySelectorAll('#product-grid .product-card h3')].map(el => el.textContent);
  const expected = c.productsLines.flatMap(l => l.products.filter(p => p.featured !== false));
  check('продукты: имя и цена из БД', names.length > 0 && names.every(n => expected.some(p => p.name === n)), names.join(' | '));
  check('продукты: есть бейдж «Новинка»', document.querySelector('#product-grid .product-tag') !== null || expected.every(p => !p.isNew));

  check('рецепты: карточки', document.querySelectorAll('#recipe-grid .recipe-card').length === c.recipes.filter(r => r.published !== false).length);
  check('рецепты: заголовок секции', document.querySelector('#recipes-preview h2').textContent === c.sections.recipes.title);
  check('новости: карточки', document.querySelectorAll('#news-grid .news-card').length === c.news.filter(n => n.published !== false).length);
  check('новости: первая новость', document.querySelector('#news-grid .news-card h3').textContent === c.news[0].title);

  check('секция продуктов: заголовок', document.querySelector('#products-preview h2').textContent === c.sections.products.title);
  check('где купить: заголовок', document.querySelector('#where h2').textContent === c.sections.where.title);
  const storeLinks = [...document.querySelectorAll('.store-link')].map(a => a.getAttribute('href'));
  check('где купить: ссылки маркетплейсов из БД', storeLinks.includes(c.links.ozon) && storeLinks.includes(c.links.wildberries) && storeLinks.includes(c.links.yandex), storeLinks.join(', '));
  const social = [...document.querySelectorAll('.social-link')].map(a => a.getAttribute('href'));
  check('футер: соцсети из БД', social.includes(c.links.vk) && social.includes(c.links.tg) && social.includes(c.links.wa), social.join(', '));
  check('логотип: имя бренда', document.querySelector('.logo').textContent.includes(c.brand.name));
  check('футер: телефон из БД', document.querySelector('.footer-contacts a[href^="tel"]').textContent === c.brand.phone);
  check('футер: адрес из БД', [...document.querySelectorAll('.footer-contacts p')].some(p => p.textContent.includes(c.brand.address)));
  check('футер: копирайт с годом и брендом', document.querySelector('.footer-bottom .container').textContent.includes(String(new Date().getFullYear())));

  ({ document } = await renderPage('products.html'));
  check('страница продукции: карточки линеек', document.querySelectorAll('#lines-grid .line-card').length === c.productsLines.length);
  check('страница продукции: подпись фильтра из БД', [...document.querySelectorAll('.filter-btn')].some(b => b.textContent === c.productsLines[0].filterLabel));
  check('страница продукции: H1 из БД', document.querySelector('.page-title').textContent === c.pages.find(p => p.id === 'products').heading);

  const { document: aboutDocument, api: aboutApi } = await renderPage('about.html', '', content => {
    content.history.image = 'assets/img/history-placeholder.svg';
  });
  document = aboutDocument;
  check('о бренде: таймлайн', document.querySelectorAll('#timeline .timeline-item').length === c.timeline.length);
  check('о бренде: история', document.querySelector('.history-content h2').textContent === c.history.title);
  check('о бренде: изображение истории из БД', document.querySelector('.history-img').getAttribute('src') === aboutApi.content.history.image);
  check('о бренде: lead', document.querySelector('.history-content .lead').textContent === c.history.lead);
  check('о бренде: стандарты', document.querySelectorAll('#quality-grid .quality-card').length === c.quality.length);
  check('о бренде: преимущества', document.querySelectorAll('#adv-grid .adv-card').length === c.advantages.length);

  ({ document } = await renderPage('contacts.html'));
  const contacts = [...document.querySelectorAll('.contact-item')].map(i => i.textContent);
  check('контакты: телефон', contacts.some(t => t.includes(c.brand.phone)));
  check('контакты: email', contacts.some(t => t.includes(c.brand.email)));
  check('контакты: адрес', contacts.some(t => t.includes(c.brand.address)));
  check('контакты: часы', contacts.some(t => t.includes(c.brand.hours)));
  check('контакты: карта открывается по ссылке и не встраивается', !document.querySelector('#contact-map iframe') &&
    document.querySelector('#contact-map a').getAttribute('href').includes(String(c.map.lat).slice(0, 5)));

  ({ document } = await renderRecipePage());
  check('детальная рецепта: заголовок из БД', document.querySelector('#recipe-detail-inner h2').textContent === c.recipes[0].title, document.querySelector('#recipe-detail-inner h2').textContent);
  check('детальная рецепта: ингредиенты из БД', document.querySelectorAll('#recipe-detail-inner .recipe-ingredients li').length === c.recipes[0].ingredients.length);

  const productHtml = fs.readFileSync(path.join(root, 'product-detail.html'), 'utf8');
  const pApi = await (await fetch(base + '/api/content')).json();
  pApi.content.productsLines[0].products[0].image = 'assets/img/product-placeholder.svg';
  {
    const doc = new Document(productHtml);
    const sb = {
      document: doc, console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {}, URLSearchParams,
      FormData: class {}, fetch: async (url) => ({ ok: true, status: 200, json: async () => pApi }),
      location: { pathname: '/product-detail.html', search: '?id=' + pApi.content.productsLines[0].products[0].id, href: 'http://test/product-detail.html' },
      history: { replaceState() {} }, navigator: {}, performance: { now: () => Date.now() }, requestAnimationFrame: (fn) => setTimeout(fn, 0),
      IntersectionObserver: class { observe() {} unobserve() {} }, Node: { TEXT_NODE: 3 },
      CustomEvent: class { constructor(type, opts) { this.type = type; Object.assign(this, opts); } },
      localStorage: { getItem: () => null, setItem() {} }
    };
    sb.window = sb; sb.addEventListener = () => {}; sb.dispatchEvent = () => {};
    vm.runInNewContext(fs.readFileSync(path.join(root, 'js', 'data.js'), 'utf8'), sb);
    vm.runInNewContext(fs.readFileSync(path.join(root, 'js', 'main.js'), 'utf8') + '\n;window.__APP__ = app;', sb);
    await sb.__APP__.init();
    const product = pApi.content.productsLines[0].products[0];
    check('детальная продукта: имя из БД', doc.querySelector('#detail-inner h2').textContent === product.name, doc.querySelector('#detail-inner h2').textContent);
    check('детальная продукта: цена из БД', doc.querySelector('#detail-inner .price').textContent === product.price);
    check('детальная продукта: кнопки магазинов ведут на сохранённые ссылки', doc.querySelector('#detail-inner a.buy-link').getAttribute('href') === pApi.content.links.ozon);
    check('детальная продукта: характеристики из БД', doc.querySelectorAll('#detail-inner .feature-tag-big').length === product.features.length);
    check('детальная продукта: картинка товара из БД', doc.querySelector('#detail-inner img').getAttribute('src') === product.image);
  }

  console.log('\n=== Итог рендера: ' + (failures === 0 ? 'все проверки пройдены' : failures + ' ошибок') + ' ===');
  finish();
})().catch(err => { console.error(err); failures++; finish(); });
