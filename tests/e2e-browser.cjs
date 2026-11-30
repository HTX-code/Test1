/* Полный браузерный E2E: админка (реальный Chrome) → API → SQLite → публичный сайт. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const playwrightModule = process.env.PLAYWRIGHT_MODULE ||
  'C:/Program Files/WindowsApps/OpenAI.Codex_26.1117.4957.0_x64__2p2nqsd0c76g0/app/resources/cua_node/bin/node_modules/playwright';
const pw = require(playwrightModule);

const root = path.resolve(__dirname, '..');
const port = 3100 + Math.floor(Math.random() * 300);
const base = 'http://127.0.0.1:' + port;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-e2e-'));
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  cwd: root, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_PATH: path.join(tempDir, 'site.db'), ADMIN_PASSWORD: 'e2e-password' }, stdio: 'ignore'
});
let failures = 0;
const check = (name, cond, details) => { if (cond) console.log('  ✓ ' + name); else { failures++; console.log('  ✗ ' + name + (details ? ' — ' + details : '')); } };
async function firstRowMetrics(page, gridSelector, cardSelector, bodySelector, actionSelector = null) {
  return page.locator(gridSelector).evaluate((grid, selectors) => {
    const cards = Array.from(grid.querySelectorAll(selectors.card));
    const top = cards[0]?.getBoundingClientRect().top;
    return cards.filter(card => Math.abs(card.getBoundingClientRect().top - top) < 2)
      .map(card => {
        const body = selectors.body ? card.querySelector(selectors.body) : card;
        const action = selectors.action ? card.querySelector(selectors.action) : null;
        return {
          bodyBottom: body.getBoundingClientRect().bottom,
          actionBottom: action ? action.getBoundingClientRect().bottom : null
        };
      });
  }, { card: cardSelector, body: bodySelector, action: actionSelector });
}
function isFirstRowAligned(metrics) {
  const spread = values => Math.max(...values) - Math.min(...values);
  return metrics.length > 1 &&
    spread(metrics.map(card => card.bodyBottom)) <= 1 &&
    (metrics[0].actionBottom === null || spread(metrics.map(card => card.actionBottom)) <= 1);
}

(async () => {
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/content')).ok) break; } catch (e) {} await new Promise(r => setTimeout(r, 150)); }
  console.log('\n=== Браузерный E2E ===\n');
  setTimeout(() => { console.error('GLOBAL TIMEOUT'); process.exit(2); }, 80000).unref();
  const browser = await pw.chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));

  await page.goto(base + '/admin/', { waitUntil: 'networkidle' });
  check('экран входа отображается', await page.isVisible('#login-screen'));
  await page.fill('#login-password', 'e2e-password');
  await page.click('#login-form button[type=submit]');
  await page.waitForSelector('#admin-app:not([hidden])', { timeout: 10000 });
  check('вход в админку выполнен', await page.isVisible('#admin-app'));

  // Настройки: каждое поле
  await page.click('.admin-nav a[data-section="settings"]');
  await page.waitForTimeout(200);
  const settings = {
    brandName: 'БРЕНД-БРАУЗЕР', brandMark: 'BB', email: 'browser@test.ru', phone: '+7 (911) 222-33-44',
    address: 'г. Браузер, ул. Тестовая, 9', hours: 'Пн–Вс 10–22', description: 'Описание через браузер',
    copyright: '© {year} {brand} — браузер', linkOzon: 'https://ozon.ru/seller/browser', linkWb: 'https://wildberries.ru/seller/browser',
    linkYm: 'https://market.yandex.ru/seller/browser', linkVk: 'https://vk.com/browser', linkTg: 'https://t.me/browser', linkWa: 'https://wa.me/79995550000',
    mapLat: '55.7558', mapLng: '37.6173', mapZoom: '13'
  };
  for (const [name, value] of Object.entries(settings)) await page.fill('#settings-form [name="' + name + '"]', value);
  check('кнопка сохранения появилась после правок', await page.isVisible('#save-bar'));
  await page.click('#save-btn');
  await page.waitForFunction(() => document.getElementById('save-bar').hidden === true, { timeout: 10000 });
  check('уведомление об успехе показано', /сохранены/i.test(await page.textContent('#admin-toast')));

  // Перезагрузка админки — значения из БД
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('.admin-nav a[data-section="settings"]');
  await page.waitForTimeout(300);
  check('после перезагрузки поле бренда из БД', (await page.inputValue('#settings-form [name="brandName"]')) === 'БРЕНД-БРАУЗЕР');
  check('после перезагрузки телефон из БД', (await page.inputValue('#settings-form [name="phone"]')) === '+7 (911) 222-33-44');

  // Продукт через модалку
  await page.click('.admin-nav a[data-section="products"]');
  await page.click('#admin-products [data-action="new-product"]');
  await page.waitForSelector('#product-modal.is-open');
  await page.fill('#product-form [name="name"]', 'Браузерный продукт');
  await page.selectOption('#product-form [name="lineId"]', 'dairy');
  await page.fill('#product-form [name="weight"]', '777 г');
  await page.fill('#product-form [name="price"]', '777 ₽');
  await page.fill('#product-form [name="desc"]', 'Описание браузерного продукта');
  await page.fill('#product-form [name="features"]', 'Браузер, Тест');
  await page.selectOption('#product-form [name="recipeId"]', 'r1');
  await page.fill('#product-form [name="image"]', 'assets/img/product-placeholder.svg');
  await page.check('#product-form [name="isNew"]');
  await page.check('#product-form [name="featured"]');
  await page.click('#product-form button[type=submit]');
  await page.waitForFunction(() => !document.getElementById('product-modal').classList.contains('is-open'), { timeout: 10000 });
  await page.waitForFunction(() => document.getElementById('save-bar').hidden === true, { timeout: 15000 });
  const apiAfterProduct = await (await fetch(base + '/api/content')).json();
  const newProduct = apiAfterProduct.content.productsLines.find(l => l.id === 'dairy').products.find(p => (p.name || '').startsWith('Браузерный продукт'));
  check('продукт из браузерной формы сохранён в БД', !!newProduct, JSON.stringify(apiAfterProduct.content.productsLines[0].products.map(p => p.name)));

  // Рецепт
  await page.click('.admin-nav a[data-section="recipes"]');
  await page.click('#admin-recipes [data-action="new-recipe"]');
  await page.waitForSelector('#recipe-modal.is-open');
  check('модалка рецепта открыта без ошибки image', await page.inputValue('#recipe-form [name="title"]') === '');
  await page.fill('#recipe-form [name="title"]', 'Браузерный рецепт');
  await page.fill('#recipe-form [name="time"]', '45 мин');
  await page.selectOption('#recipe-form [name="difficulty"]', 'Средне');
  await page.fill('#recipe-form [name="desc"]', 'Описание браузерного рецепта');
  await page.fill('#recipe-form [name="products"]', 'Йогурт, Хлеб');
  await page.fill('#recipe-form [name="story"]', 'История браузерного рецепта');
  await page.fill('#recipe-form [name="ingredients"]', 'Ингредиент 1, Ингредиент 2');
  await page.fill('#recipe-form [name="image"]', 'assets/img/recipe-placeholder.svg');
  await page.click('#recipe-form button[type=submit]');
  await page.waitForTimeout(1000);
  const apiAfterRecipe = await (await fetch(base + '/api/content')).json();
  check('рецепт из браузерной формы сохранён', apiAfterRecipe.content.recipes.some(r => r.title === 'Браузерный рецепт' && r.time === '45 мин' && r.ingredients.length === 2));

  // Публичный сайт видит изменения
  const site = await ctx.newPage();
  site.on('pageerror', e => pageErrors.push(e.message));
  await site.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await site.waitForTimeout(700);
  check('сайт: логотип из админки', (await site.textContent('.logo')).includes('БРЕНД-БРАУЗЕР'));
  check('сайт: телефон из админки', (await site.textContent('.footer-contacts')).includes('+7 (911) 222-33-44'));
  check('сайт: адрес из админки', (await site.textContent('.footer-contacts')).includes('г. Браузер, ул. Тестовая, 9'));
  check('сайт: ссылка OZON из админки', (await site.getAttribute('.store-link >> nth=0', 'href')) === 'https://ozon.ru/seller/browser');
  check('сайт: соцсеть VK из админки', (await site.getAttribute('.social-link[aria-label="VK"]', 'href')) === 'https://vk.com/browser');
  check('сайт: новый продукт в популярных', (await site.textContent('#product-grid')).includes('Браузерный продукт'));
  check('сайт: бейдж «Новинка» у нового продукта', (await site.locator('#product-grid .product-card:has-text("Браузерный продукт") .product-tag').count()) === 1);
  const productRow = await firstRowMetrics(site, '#product-grid', '.product-card', '.product-body', '.product-btn');
  check('товарные карточки одного ряда выровнены',
    isFirstRowAligned(productRow), JSON.stringify(productRow));
  const recipeRow = await firstRowMetrics(site, '#recipe-grid', '.recipe-card', '.recipe-body', '.recipe-footer');
  check('карточки рецептов одного ряда выровнены',
    isFirstRowAligned(recipeRow), JSON.stringify(recipeRow));
  const newsRow = await firstRowMetrics(site, '#news-grid', '.news-card', '.news-body', '.news-more');
  check('карточки новостей одного ряда выровнены',
    isFirstRowAligned(newsRow), JSON.stringify(newsRow));
  const aboutRow = await firstRowMetrics(site, '.about-grid', '.about-card', null);
  check('информационные карточки одного ряда выровнены',
    isFirstRowAligned(aboutRow), JSON.stringify(aboutRow));
  await site.setViewportSize({ width: 390, height: 844 });
  await site.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await site.waitForSelector('#product-grid .product-card');
  const mobileProductRow = await firstRowMetrics(site, '#product-grid', '.product-card', '.product-body', '.product-btn');
  check('карточки первого ряда на телефоне заканчиваются на одной высоте',
    mobileProductRow.length === 2 && isFirstRowAligned(mobileProductRow),
    JSON.stringify(mobileProductRow));
  const mobileAboutRow = await firstRowMetrics(site, '.about-grid', '.about-card', null);
  check('информационные карточки одного ряда на телефоне выровнены',
    isFirstRowAligned(mobileAboutRow), JSON.stringify(mobileAboutRow));
  check('сайт: новый рецепт в списке', (await site.textContent('#recipe-grid')).includes('Браузерный рецепт'));
  await site.setViewportSize({ width: 1440, height: 1000 });

  await site.goto(base + '/contacts.html', { waitUntil: 'domcontentloaded' });
  await site.waitForTimeout(500);
  check('контакты: все данные из админки', (await site.textContent('.contacts-info')).includes('+7 (911) 222-33-44') && (await site.textContent('.contacts-info')).includes('browser@test.ru') && (await site.textContent('.contacts-info')).includes('Пн–Вс 10–22'));

  await site.goto(base + '/product-detail.html?id=' + encodeURIComponent(newProduct.id), { waitUntil: 'domcontentloaded' });
  await site.waitForTimeout(500);
  check('карточка продукта: название и цена из БД', (await site.textContent('#detail-inner h2')).trim() === 'Браузерный продукт' && (await site.textContent('#detail-inner .price')).trim() === '777 ₽');

  await site.goto(base + '/products.html', { waitUntil: 'domcontentloaded' });
  await site.waitForTimeout(500);
  check('каталог: фильтры из линеек БД', (await site.locator('.filter-btn').count()) === 4);
  const lineRow = await firstRowMetrics(site, '#lines-grid', '.line-card', '.line-body', '.line-open');
  check('карточки линеек одного ряда выровнены', isFirstRowAligned(lineRow), JSON.stringify(lineRow));

  await site.goto(base + '/about.html', { waitUntil: 'domcontentloaded' });
  await site.waitForSelector('#quality-grid .quality-card');
  const qualityRow = await firstRowMetrics(site, '#quality-grid', '.quality-card', null);
  const advantageRow = await firstRowMetrics(site, '#adv-grid', '.adv-card', null);
  check('карточки стандартов одного ряда выровнены', isFirstRowAligned(qualityRow), JSON.stringify(qualityRow));
  check('карточки преимуществ одного ряда выровнены', isFirstRowAligned(advantageRow), JSON.stringify(advantageRow));

  // Ошибка валидации видна в админке
  await page.click('.admin-nav a[data-section="products"]');
  await page.click('#admin-products [data-action="new-product"]');
  await page.waitForSelector('#product-modal.is-open');
  await page.fill('#product-form [name="name"]', '');
  await page.click('#product-form button[type=submit]');
  await page.waitForTimeout(400);
  check('ошибка валидации показана в тосте', /название/i.test(await page.textContent('#admin-toast')) && (await page.getAttribute('#admin-toast', 'class')).includes('error'));
  await page.click('#product-modal .modal-close');

  // Загрузка изображения через браузер
  const tmpImg = path.join(tempDir, 'upload.png');
  fs.writeFileSync(tmpImg, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  await page.click('.admin-nav a[data-section="settings"]');
  await page.setInputFiles('#hero-form input[type=file]', tmpImg);
  await page.waitForTimeout(1200);
  const heroImage = await page.inputValue('#hero-form [name="image"]');
  check('изображение загружено через админку и URL подставлен', /^assets\/uploads\/.+\.png$/.test(heroImage), heroImage);
  await page.click('#save-btn');
  await page.waitForFunction(() => document.getElementById('save-bar').hidden === true, { timeout: 10000 });
  const apiAfterImage = await (await fetch(base + '/api/content')).json();
  check('URL изображения сохранён в БД', apiAfterImage.content.hero.image === heroImage);
  const imageRes = await fetch(base + '/' + heroImage);
  check('загруженное изображение доступно по URL', imageRes.status === 200);

  check('нет JS-ошибок на публичном сайте', pageErrors.length === 0, pageErrors.join(' | '));
  console.log('\n=== Итог E2E: ' + (failures ? failures + ' ошибок' : 'все проверки пройдены') + ' ===');
})().catch(err => { console.error('ОШИБКА:', err.message); failures++; }).finally(async () => {
  server.kill();
  try { fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {}
  setTimeout(() => process.exit(failures ? 1 : 0), 200);
});
