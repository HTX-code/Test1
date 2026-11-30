/* Валидация контента: единая схема для админки, API и БД. */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PAGE_PATH_RE = /^[A-Za-z0-9_.-]+\.html(#[A-Za-z0-9_-]+)?$/;
const CUSTOM_PAGE_PATH_RE = /^page\.html\?slug=[A-Za-z0-9_-]{1,64}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function safeUrl(value) {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v) return true;
  if (/[\u0000-\u001f]/.test(v)) return false;
  if (/^javascript:/i.test(v) || /^data:(?!image\/)/i.test(v)) return false;
  if (/^\/\//.test(v)) return false;
  if (/^https?:\/\//i.test(v)) {
    try { new URL(v); } catch { return false; }
    return true;
  }
  if (/^(mailto:|tel:)/i.test(v)) return true;
  // относительные пути сайта: index.html, assets/img/x.svg, ../page.html, #anchor, /path
  if (/^(\/|#|\.{1,2}\/)/.test(v)) return true;
  if (/^[A-Za-z0-9_.~-]+(?:[/?#][^\s]*)?$/.test(v)) return true;
  return false;
}

const APPEARANCE_CHOICES = {
  typography: ['serif', 'sans'],
  density: ['compact', 'normal', 'roomy'],
  corners: ['square', 'soft'],
  heroAlign: ['left', 'center', 'right'],
  heroFocus: ['top', 'center', 'bottom'],
  pageIntro: ['left', 'center'],
  catalogColumns: ['2', '3', '4'],
  imageFit: ['contain', 'cover']
};
const HOME_SECTIONS = ['products-preview', 'about', 'recipes-preview', 'news', 'stats', 'where'];

function brightness(hex) {
  const rgb = hex.slice(1).match(/../g).map(value => {
    const c = parseInt(value, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function validateAppearance(input, error) {
  if (input == null) return {};
  if (!isPlainObject(input)) {
    error('appearance', 'Оформление должно быть объектом');
    return {};
  }
  const result = {};
  for (const key of ['paper', 'ink', 'accent']) {
    if (input[key] == null) continue;
    if (typeof input[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(input[key])) {
      error('appearance.' + key, 'Выберите цвет в формате #RRGGBB');
    } else {
      result[key] = input[key].toLowerCase();
    }
  }
  const paper = brightness(result.paper || '#f6f3eb');
  const ink = brightness(result.ink || '#23251f');
  if ((Math.max(paper, ink) + 0.05) / (Math.min(paper, ink) + 0.05) < 4.5) {
    error('appearance.ink', 'Цвет текста должен заметно отличаться от фона (контраст не ниже 4,5:1)');
  }
  for (const [key, choices] of Object.entries(APPEARANCE_CHOICES)) {
    if (input[key] == null) continue;
    if (choices.includes(input[key])) result[key] = input[key];
    else error('appearance.' + key, 'Выберите один из предложенных вариантов');
  }
  for (const key of ['sections', 'hiddenSections']) {
    const list = input[key];
    if (list == null) continue;
    if (!Array.isArray(list) || list.length > HOME_SECTIONS.length ||
        new Set(list).size !== list.length || list.some(id => !HOME_SECTIONS.includes(id))) {
      error('appearance.' + key, 'Укажите существующие блоки без повторов');
    } else {
      result[key] = list.slice();
    }
  }
  return result;
}

export function validateContent(input) {
  const errors = [];
  const err = (path, message) => errors.push({ path, message });

  if (!isPlainObject(input)) {
    return { value: null, errors: [{ path: 'content', message: 'Контент должен быть объектом' }] };
  }

  const str = (v, path, { required = false, max = 500, fallback = '' } = {}) => {
    if (v == null) v = fallback;
    if (typeof v !== 'string') { err(path, 'Ожидается текст'); return fallback; }
    const s = v.trim();
    if (required && !s) err(path, 'Поле обязательно');
    if (s.length > max) err(path, 'Максимум ' + max + ' символов');
    return s;
  };
  const bool = (v, path, fallback = false) => {
    if (v == null) return fallback;
    if (typeof v !== 'boolean') { err(path, 'Ожидается да/нет'); return fallback; }
    return v;
  };
  const num = (v, path, { min = -Infinity, max = Infinity, fallback = 0 } = {}) => {
    const n = Number(v);
    if (!Number.isFinite(n)) { err(path, 'Ожидается число'); return fallback; }
    if (n < min || n > max) err(path, 'Число вне диапазона');
    return n;
  };
  const arr = (v, path, max) => {
    if (v == null) return [];
    if (!Array.isArray(v)) { err(path, 'Ожидается список'); return []; }
    if (v.length > max) err(path, 'Слишком много элементов (максимум ' + max + ')');
    return v.slice(0, max);
  };
  const id = (v, path) => {
    const s = str(v, path, { required: true, max: 64 });
    if (s && !ID_RE.test(s)) err(path, 'Только латиница, цифры, _ и -');
    return s;
  };
  const url = (v, path, { required = false, image = false } = {}) => {
    const s = str(v, path, { required, max: 500 });
    if (s && !safeUrl(s)) err(path, 'Недопустимая ссылка (разрешены http(s), относительные пути, mailto, tel)');
    if (image && s && /^https?:\/\//i.test(s) === false && !/^(assets\/|\/assets\/|\.\.\/|\.\/|data:image\/)/i.test(s)) {
      err(path, 'Путь к изображению должен вести в assets/ или быть https-ссылкой');
    }
    return s;
  };
  const stringList = (v, path, { max = 30, itemMax = 120 } = {}) => {
    const list = arr(v, path, max);
    const out = [];
    for (let i = 0; i < list.length; i++) {
      if (typeof list[i] !== 'string') { err(path + '[' + i + ']', 'Ожидается строка'); continue; }
      const s = list[i].trim();
      if (!s) continue;
      if (s.length > itemMax) err(path + '[' + i + ']', 'Максимум ' + itemMax + ' символов');
      out.push(s);
    }
    return out;
  };

  const brandIn = isPlainObject(input.brand) ? input.brand : {};
  const brand = {
    name: str(brandIn.name, 'brand.name', { required: true, max: 80, fallback: 'BRAND' }),
    logoMark: str(brandIn.logoMark, 'brand.logoMark', { max: 3, fallback: 'B' }),
    email: str(brandIn.email, 'brand.email', { max: 120, fallback: 'hello@brand.ru' }),
    phone: str(brandIn.phone, 'brand.phone', { max: 40, fallback: '+7 (495) 000-00-00' }),
    address: str(brandIn.address, 'brand.address', { max: 200, fallback: '' }),
    hours: str(brandIn.hours, 'brand.hours', { max: 120, fallback: '' }),
    description: str(brandIn.description, 'brand.description', { max: 300, fallback: '' }),
    copyright: str(brandIn.copyright, 'brand.copyright', { max: 200, fallback: '© {year} {brand}. Все права защищены.' })
  };
  if (brand.email && !EMAIL_RE.test(brand.email)) err('brand.email', 'Некорректный email');

  const linksIn = isPlainObject(input.links) ? input.links : {};
  const links = {};
  for (const key of ['ozon', 'wildberries', 'yandex', 'vk', 'tg', 'wa']) {
    links[key] = url(linksIn[key], 'links.' + key);
  }

  const mapIn = isPlainObject(input.map) ? input.map : {};
  const map = {
    lat: num(mapIn.lat, 'map.lat', { min: -90, max: 90, fallback: 55.745 }),
    lng: num(mapIn.lng, 'map.lng', { min: -180, max: 180, fallback: 37.5875 }),
    zoom: Math.round(num(mapIn.zoom, 'map.zoom', { min: 1, max: 19, fallback: 15 }))
  };

  const pagesIn = arr(input.pages, 'pages', 60);
  const pages = [];
  const pageIds = new Set();
  const pagePaths = new Set();
  for (let i = 0; i < pagesIn.length; i++) {
    const p = isPlainObject(pagesIn[i]) ? pagesIn[i] : {};
    const pid = id(p.id, 'pages[' + i + '].id');
    const pagePath = str(p.path, 'pages[' + i + '].path', { required: true, max: 200 });
    if (pagePath && !PAGE_PATH_RE.test(pagePath) && !CUSTOM_PAGE_PATH_RE.test(pagePath)) {
      err('pages[' + i + '].path', 'Недопустимый путь страницы');
    }
    if (pageIds.has(pid)) err('pages[' + i + '].id', 'Такой ID уже есть');
    if (pagePaths.has(pagePath)) err('pages[' + i + '].path', 'Такой путь уже есть');
    pageIds.add(pid);
    pagePaths.add(pagePath);
    const status = str(p.status, 'pages[' + i + '].status', { fallback: 'published', max: 20 });
    if (!['published', 'draft'].includes(status)) err('pages[' + i + '].status', 'Статус: published или draft');
    pages.push({
      id: pid,
      path: pagePath,
      title: str(p.title, 'pages[' + i + '].title', { required: true, max: 100 }),
      navLabel: str(p.navLabel, 'pages[' + i + '].navLabel', { max: 60, fallback: p.title || '' }),
      heading: str(p.heading, 'pages[' + i + '].heading', { max: 160 }),
      subtitle: str(p.subtitle, 'pages[' + i + '].subtitle', { max: 500 }),
      metaTitle: str(p.metaTitle, 'pages[' + i + '].metaTitle', { max: 200 }),
      metaDescription: str(p.metaDescription, 'pages[' + i + '].metaDescription', { max: 300 }),
      body: str(p.body, 'pages[' + i + '].body', { max: 20000 }),
      image: url(p.image, 'pages[' + i + '].image', { image: true }),
      imageAlt: str(p.imageAlt, 'pages[' + i + '].imageAlt', { max: 200 }),
      status,
      inNav: bool(p.inNav, 'pages[' + i + '].inNav', false),
      sort: Math.round(num(p.sort, 'pages[' + i + '].sort', { fallback: i + 1, min: 0, max: 9999 }))
    });
  }
  if (pages.length && !pages.some(p => p.path === 'index.html')) err('pages', 'Должна существовать главная страница index.html');

  const heroIn = isPlainObject(input.hero) ? input.hero : {};
  const hero = {
    kicker: str(heroIn.kicker, 'hero.kicker', { max: 100 }),
    titleBefore: str(heroIn.titleBefore, 'hero.titleBefore', { max: 100 }),
    titleHighlight: str(heroIn.titleHighlight, 'hero.titleHighlight', { max: 100 }),
    titleAfter: str(heroIn.titleAfter, 'hero.titleAfter', { max: 100 }),
    text: str(heroIn.text, 'hero.text', { max: 500 }),
    image: url(heroIn.image, 'hero.image', { image: true }),
    imageAlt: str(heroIn.imageAlt, 'hero.imageAlt', { max: 200 }),
    badgeTitle: str(heroIn.badgeTitle, 'hero.badgeTitle', { max: 60 }),
    badgeSubtitle: str(heroIn.badgeSubtitle, 'hero.badgeSubtitle', { max: 60 }),
    primaryLabel: str(heroIn.primaryLabel, 'hero.primaryLabel', { max: 60 }),
    primaryHref: url(heroIn.primaryHref, 'hero.primaryHref'),
    secondaryLabel: str(heroIn.secondaryLabel, 'hero.secondaryLabel', { max: 60 }),
    secondaryHref: url(heroIn.secondaryHref, 'hero.secondaryHref')
  };

  const stats = arr(input.stats, 'stats', 8).map((item, i) => {
    const s = isPlainObject(item) ? item : {};
    return {
      value: num(s.value, 'stats[' + i + '].value', { min: 0, max: 1e9, fallback: 0 }),
      suffix: str(s.suffix, 'stats[' + i + '].suffix', { max: 10 }),
      label: str(s.label, 'stats[' + i + '].label', { required: true, max: 80 })
    };
  });

  const aboutIn = isPlainObject(input.about) ? input.about : {};
  const about = {
    kicker: str(aboutIn.kicker, 'about.kicker', { max: 100 }),
    title: str(aboutIn.title, 'about.title', { max: 160 }),
    text: str(aboutIn.text, 'about.text', { max: 3000 }),
    image: url(aboutIn.image, 'about.image', { image: true }),
    imageAlt: str(aboutIn.imageAlt, 'about.imageAlt', { max: 200 }),
    cards: arr(aboutIn.cards, 'about.cards', 12).map((item, i) => {
      const c = isPlainObject(item) ? item : {};
      return {
        icon: str(c.icon, 'about.cards[' + i + '].icon', { max: 8 }),
        title: str(c.title, 'about.cards[' + i + '].title', { required: true, max: 120 }),
        desc: str(c.desc, 'about.cards[' + i + '].desc', { max: 500 })
      };
    })
  };

  const sectionsIn = isPlainObject(input.sections) ? input.sections : {};
  const section = (key) => {
    const s = isPlainObject(sectionsIn[key]) ? sectionsIn[key] : {};
    return {
      kicker: str(s.kicker, 'sections.' + key + '.kicker', { max: 100 }),
      title: str(s.title, 'sections.' + key + '.title', { max: 160 }),
      subtitle: str(s.subtitle, 'sections.' + key + '.subtitle', { max: 500 })
    };
  };
  const sections = {
    products: section('products'),
    recipes: section('recipes'),
    news: section('news'),
    where: { ...section('where'), image: url(isPlainObject(sectionsIn.where) ? sectionsIn.where.image : '', 'sections.where.image', { image: true }), imageAlt: str(isPlainObject(sectionsIn.where) ? sectionsIn.where.imageAlt : '', 'sections.where.imageAlt', { max: 200 }) }
  };

  const productIds = new Set();
  const recipeIds = new Set();
  const lines = arr(input.productsLines, 'productsLines', 40).map((item, li) => {
    const l = isPlainObject(item) ? item : {};
    const lid = id(l.id, 'productsLines[' + li + '].id');
    const products = arr(l.products, 'productsLines[' + li + '].products', 300).map((pItem, pi) => {
      const p = isPlainObject(pItem) ? pItem : {};
      const pid = id(p.id, 'productsLines[' + li + '].products[' + pi + '].id');
      if (productIds.has(pid)) err('productsLines[' + li + '].products[' + pi + '].id', 'Такой ID продукта уже есть');
      productIds.add(pid);
      return {
        id: pid,
        name: str(p.name, 'productsLines[' + li + '].products[' + pi + '].name', { required: true, max: 160 }),
        weight: str(p.weight, 'productsLines[' + li + '].products[' + pi + '].weight', { max: 40 }),
        price: str(p.price, 'productsLines[' + li + '].products[' + pi + '].price', { max: 40 }),
        desc: str(p.desc, 'productsLines[' + li + '].products[' + pi + '].desc', { max: 2000 }),
        features: stringList(p.features, 'productsLines[' + li + '].products[' + pi + '].features', { max: 20, itemMax: 60 }),
        recipeId: p.recipeId ? id(p.recipeId, 'productsLines[' + li + '].products[' + pi + '].recipeId') : null,
        image: url(p.image, 'productsLines[' + li + '].products[' + pi + '].image', { image: true }),
        isNew: bool(p.isNew, 'productsLines[' + li + '].products[' + pi + '].isNew', false),
        featured: bool(p.featured, 'productsLines[' + li + '].products[' + pi + '].featured', false),
        published: bool(p.published, 'productsLines[' + li + '].products[' + pi + '].published', true)
      };
    });
    return {
      id: lid,
      title: str(l.title, 'productsLines[' + li + '].title', { required: true, max: 160 }),
      subtitle: str(l.subtitle, 'productsLines[' + li + '].subtitle', { max: 500 }),
      filterLabel: str(l.filterLabel, 'productsLines[' + li + '].filterLabel', { max: 60 }),
      image: url(l.image, 'productsLines[' + li + '].image', { image: true }),
      published: bool(l.published, 'productsLines[' + li + '].published', true),
      products
    };
  });

  const recipes = arr(input.recipes, 'recipes', 200).map((item, i) => {
    const r = isPlainObject(item) ? item : {};
    const rid = id(r.id, 'recipes[' + i + '].id');
    if (recipeIds.has(rid)) err('recipes[' + i + '].id', 'Такой ID рецепта уже есть');
    recipeIds.add(rid);
    return {
      id: rid,
      title: str(r.title, 'recipes[' + i + '].title', { required: true, max: 200 }),
      image: url(r.image, 'recipes[' + i + '].image', { image: true }),
      time: str(r.time, 'recipes[' + i + '].time', { max: 40 }),
      difficulty: str(r.difficulty, 'recipes[' + i + '].difficulty', { max: 40 }),
      desc: str(r.desc, 'recipes[' + i + '].desc', { max: 2000 }),
      products: stringList(r.products, 'recipes[' + i + '].products', { max: 30, itemMax: 120 }),
      story: str(r.story, 'recipes[' + i + '].story', { max: 5000 }),
      video: url(r.video, 'recipes[' + i + '].video'),
      ingredients: stringList(r.ingredients, 'recipes[' + i + '].ingredients', { max: 50, itemMax: 160 }),
      published: bool(r.published, 'recipes[' + i + '].published', true)
    };
  });

  const news = arr(input.news, 'news', 200).map((item, i) => {
    const n = isPlainObject(item) ? item : {};
    return {
      id: id(n.id, 'news[' + i + '].id'),
      title: str(n.title, 'news[' + i + '].title', { required: true, max: 200 }),
      date: str(n.date, 'news[' + i + '].date', { max: 60 }),
      desc: str(n.desc, 'news[' + i + '].desc', { max: 2000 }),
      fullText: str(n.fullText, 'news[' + i + '].fullText', { max: 20000 }),
      image: url(n.image, 'news[' + i + '].image', { image: true }),
      published: bool(n.published, 'news[' + i + '].published', true)
    };
  });

  const historyIn = isPlainObject(input.history) ? input.history : {};
  const history = {
    title: str(historyIn.title, 'history.title', { max: 160 }),
    lead: str(historyIn.lead, 'history.lead', { max: 5000 }),
    image: url(historyIn.image, 'history.image', { image: true }),
    imageAlt: str(historyIn.imageAlt, 'history.imageAlt', { max: 200 })
  };

  const timeline = arr(input.timeline, 'timeline', 40).map((item, i) => {
    const t = isPlainObject(item) ? item : {};
    return {
      year: str(t.year, 'timeline[' + i + '].year', { required: true, max: 20 }),
      title: str(t.title, 'timeline[' + i + '].title', { required: true, max: 160 }),
      desc: str(t.desc, 'timeline[' + i + '].desc', { max: 1000 })
    };
  });

  const sectionPair = (key) => {
    const s = isPlainObject(input[key]) ? input[key] : {};
    return {
      kicker: str(s.kicker, key + '.kicker', { max: 100 }),
      title: str(s.title, key + '.title', { max: 160 }),
      subtitle: str(s.subtitle, key + '.subtitle', { max: 500 })
    };
  };
  const qualitySection = sectionPair('qualitySection');
  const quality = arr(input.quality, 'quality', 20).map((item, i) => {
    const q = isPlainObject(item) ? item : {};
    return {
      title: str(q.title, 'quality[' + i + '].title', { required: true, max: 160 }),
      desc: str(q.desc, 'quality[' + i + '].desc', { max: 1000 })
    };
  });
  const advantagesSection = sectionPair('advantagesSection');
  const advantages = arr(input.advantages, 'advantages', 20).map((item, i) => {
    const a = isPlainObject(item) ? item : {};
    return {
      title: str(a.title, 'advantages[' + i + '].title', { required: true, max: 160 }),
      desc: str(a.desc, 'advantages[' + i + '].desc', { max: 1000 })
    };
  });

  const value = {
    schemaVersion: 2,
    appearance: validateAppearance(input.appearance, err),
    brand, links, map, pages, hero, stats, about, sections,
    productsLines: lines, recipes, news, history, timeline,
    qualitySection, quality, advantagesSection, advantages
  };
  return { value, errors };
}
