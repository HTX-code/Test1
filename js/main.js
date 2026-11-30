/* =========================================
   FOOD BRAND — APP LOGIC
   Источник данных: /api/content (SQLite через backend).
   Все секции рендерятся из одного снимка контента.
   ========================================= */
const HOME_SECTION_ORDER = ['products-preview', 'about', 'recipes-preview', 'news', 'stats', 'where'];
const STARTER_MEDIA = {
  'assets/img/hero-pack.svg': ['editorial-bread.jpg', 'Хлеб на столе пекаря'],
  'assets/img/about-img.svg': ['editorial-table.jpg', 'Блюдо со свежими ингредиентами'],
  'assets/img/history-img.svg': ['editorial-bread.jpg', 'Свежий хлеб'],
  'assets/img/line-bakery.svg': ['editorial-bread.jpg', 'Хлеб с семенами'],
  'assets/img/line-dairy.svg': ['editorial-yogurt.jpg', 'Молочный десерт с ягодами'],
  'assets/img/line-snacks.svg': ['editorial-mix.jpg', 'Орехи и сухофрукты'],
  'assets/img/product-p1.svg': ['editorial-yogurt.jpg', 'Пример подачи йогурта с ягодами'],
  'assets/img/product-p2.svg': ['editorial-kefir.jpg', 'Кисломолочный напиток в стеклянной банке'],
  'assets/img/product-p3.svg': ['editorial-curd.jpg', 'Творог в миске'],
  'assets/img/product-p4.svg': ['editorial-bread.jpg', 'Цельнозерновой хлеб'],
  'assets/img/product-p5.svg': ['editorial-toast.jpg', 'Ломтики хлеба'],
  'assets/img/product-p6.svg': ['editorial-croissant.jpg', 'Круассаны'],
  'assets/img/product-p7.svg': ['editorial-mix.jpg', 'Орехи и сухофрукты'],
  'assets/img/product-p8.svg': ['editorial-kale.jpg', 'Листья кейла'],
  'assets/img/product-p9.svg': ['editorial-bar.jpg', 'Батончик из гранолы'],
  'assets/img/recipe-r1.svg': ['editorial-yogurt.jpg', 'Молочный десерт с ягодами'],
  'assets/img/recipe-r2.svg': ['editorial-toast.jpg', 'Ломтики цельнозернового хлеба'],
  'assets/img/recipe-r3.svg': ['editorial-mix.jpg', 'Орехи и сухофрукты'],
  'assets/img/news-n1.svg': ['editorial-mix.jpg', 'Орехи и сухофрукты'],
  'assets/img/news-n2.svg': ['editorial-kefir.jpg', 'Молочный напиток'],
  'assets/img/news-n3.svg': ['editorial-bread.jpg', 'Цельнозерновой хлеб'],
  'assets/img/where-img.svg': ['editorial-table.jpg', 'Блюдо на обеденном столе']
};

const app = {
  state: { content: null, revision: 0 },

  async init() {
    try {
      const snapshot = await window.BrandStore.load();
      this.state.content = (snapshot && snapshot.content) || {};
      this.state.revision = (snapshot && snapshot.revision) || 0;
    } catch (err) {
      console.error('[app] Не удалось загрузить данные:', err);
      this.state.content = {};
    }
    this.renderAll();
    this.initReveal();
    this.initCounters();
    this.initMobileMenu();
    this.initHeaderScroll();
    this.initContactForm();
    void this.loadPrivacyState();
    this.initProductFilters();
    this.initHeaderLinks();
    this.subscribeUpdates();
    this.watchContentVersion();
  },

  content() { return this.state.content || {}; },

  /* ---------- утилиты ---------- */
  esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  },
  safeHref(value, fallback = '#') {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return fallback;
    if (/^[a-z0-9][a-z0-9-]*\.html(?:[?#][^\s]*)?$/i.test(raw)) return raw;
    if (/^(https?:\/\/|mailto:|tel:|\/|#|\.{1,2}\/)/i.test(raw) && !/^javascript:/i.test(raw)) return raw;
    return fallback;
  },
  safeImage(value, fallback = 'assets/img/product-placeholder.svg') {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return fallback;
    if (/^(?:\/?assets\/|\.{1,2}\/assets\/|data:image\/)/i.test(raw) && !/[\u0000-\u001f\\]/.test(raw)) return raw;
    return fallback;
  },
  media(value, fallback, alt = '') {
    const src = this.safeImage(value, fallback);
    const starter = STARTER_MEDIA[String(src || '').replace(/^\//, '')];
    return starter ? { src: 'assets/img/' + starter[0], alt: starter[1], illustrative: true } : { src, alt };
  },
  fmt(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n.toLocaleString('ru-RU') : String(value == null ? '' : value);
  },
  brand(key) {
    const b = this.content().brand || {};
    return b[key] || '';
  },
  link(key) {
    return this.safeHref((this.content().links || {})[key], '#');
  },
  getLines() { return (this.content().productsLines || []).filter(l => l.published !== false); },
  getRecipesList() { return (this.content().recipes || []).filter(r => r.published !== false); },
  getNewsList() { return (this.content().news || []).filter(n => n.published !== false); },
  getPages() { return this.content().pages || []; },
  page(id) { return this.getPages().find(p => p.id === id) || null; },
  findProduct(id) {
    for (const line of this.getLines()) {
      const p = (line.products || []).find(x => x.id === id && x.published !== false);
      if (p) return { ...p, line };
    }
    return null;
  },
  featuredProducts(limitPerLine = 2, max = 6) {
    const featured = [];
    const rest = [];
    this.getLines().forEach(line => {
      const products = (line.products || []).filter(p => p.published !== false);
      products.forEach((p, i) => {
        const card = { ...p, line };
        if (p.featured === true || (p.featured === undefined && i < limitPerLine)) featured.push(card);
        else rest.push(card);
      });
    });
    return [...featured, ...rest].slice(0, max);
  },
  brandText() {
    const b = this.content().brand || {};
    const year = String(new Date().getFullYear());
    const tpl = b.copyright || '© {year} {brand}. Все права защищены.';
    return tpl.replace(/\{year\}/g, year).replace(/\{brand\}/g, b.name || 'BRAND');
  },

  /* ---------- обновление без перезагрузки ---------- */
  subscribeUpdates() {
    window.addEventListener('brand:content-updated', async () => {
      const snapshot = await window.BrandStore.load();
      this.state.content = (snapshot && snapshot.content) || {};
      this.state.revision = (snapshot && snapshot.revision) || 0;
      this.renderAll();
      this.initReveal();
      this.initCounters();
    });
  },
  watchContentVersion() {
    let last = this.state.revision;
    let timer = null;
    const check = async () => {
      if (document.visibilityState !== 'visible' || timer) return;
      timer = setTimeout(async () => {
        timer = null;
        try {
          const res = await fetch('/api/content?meta=1&t=' + Date.now(), { cache: 'no-store' });
          if (!res.ok) return;
          const payload = await res.json();
          if (Number(payload.revision) > last) {
            last = Number(payload.revision);
            const snapshot = await window.BrandStore.refresh();
            this.state.content = snapshot.content;
            this.state.revision = snapshot.revision;
            this.renderAll();
          }
        } catch { /* сеть недоступна — не мешаем пользователю */ }
      }, 800);
    };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    setInterval(check, 60_000);
  },

  renderAll() {
    this.applyAppearance();
    this.renderBrand();
    this.renderNavigation();
    this.renderPageMeta();
    this.renderHome();
    this.renderProductsPage();
    this.renderRecipesPage();
    this.renderAboutPage();
    this.renderProductDetailPage();
    this.renderRecipeDetailPage();
    this.renderPopularSection();
    this.renderContacts();
    this.renderSocialLinks();
    this.renderCustomPage();
  },

  applyAppearance() {
    const settings = this.content().appearance || {};
    const root = document.documentElement;
    if (root) {
      const palette = { paper: '--paper', ink: '--ink', accent: '--accent' };
      for (const [key, property] of Object.entries(palette)) {
        const value = settings[key];
        if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) root.style.setProperty?.(property, value);
        else root.style.removeProperty?.(property);
      }
      const accent = settings.accent;
      if (typeof accent === 'string' && /^#[0-9a-f]{6}$/i.test(accent)) {
        const [r, g, b] = accent.slice(1).match(/../g).map(hex => {
          const c = parseInt(hex, 16) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        const luminance = r * 0.2126 + g * 0.7152 + b * 0.0722;
        root.style.setProperty?.('--on-accent', luminance > 0.179 ? 'var(--pure-black)' : 'var(--white)');
      } else root.style.removeProperty?.('--on-accent');
      const attributes = {
        typography: 'data-type', density: 'data-density', corners: 'data-corners',
        heroAlign: 'data-hero-align', heroFocus: 'data-hero-focus', pageIntro: 'data-page-intro',
        catalogColumns: 'data-columns', imageFit: 'data-fit'
      };
      for (const [key, attribute] of Object.entries(attributes)) {
        if (typeof settings[key] === 'string') root.setAttribute(attribute, settings[key]);
        else root.removeAttribute(attribute);
      }
    }
    const hidden = Array.isArray(settings.hiddenSections) ? settings.hiddenSections : ['stats'];
    const home = document.getElementById('home-sections');
    if (home) {
      const requested = Array.isArray(settings.sections) ? settings.sections : [];
      const order = [...new Set([...requested.filter(id => HOME_SECTION_ORDER.includes(id)), ...HOME_SECTION_ORDER])];
      const sections = order.map(id => document.getElementById(id)).filter(Boolean);
      sections.forEach(section => { section.hidden = hidden.includes(section.id); });
      const current = Array.from(home.children).filter(node => node.nodeType === 1);
      if (sections.some((section, i) => current[i] !== section)) sections.forEach(section => home.appendChild(section));
    }
    document.querySelectorAll('.footer a[href="index.html#where"]').forEach(link => { link.hidden = hidden.includes('where'); });
  },

  /* ---------- бренд, меню, мета ---------- */
  brandToken(text) {
    const name = this.brand('name') || 'BRAND';
    return String(text == null ? '' : text).replace(/\{brand\}/g, name).replace(/\bBRAND\b/g, name);
  },
  renderBrand() {
    const b = this.content().brand || {};
    const name = b.name || 'BRAND';
    const mark = b.logoMark || (name.charAt(0) || 'B');
    document.querySelectorAll('.logo').forEach(logo => {
      const markEl = logo.querySelector('.logo-mark');
      if (markEl) markEl.textContent = mark;
      const nameEl = logo.querySelector('[data-brand-name]');
      if (nameEl) nameEl.textContent = name;
      else {
        Array.from(logo.childNodes).forEach(node => {
          if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) node.textContent = name;
        });
      }
    });
    document.querySelectorAll('.admin-brand').forEach(el => {
      el.innerHTML = this.esc(name) + ' <span>Admin</span>';
    });
    document.querySelectorAll('.footer-bottom .container').forEach(el => {
      el.textContent = this.brandText();
    });
    document.querySelectorAll('.footer-brand > p').forEach(el => {
      if (b.description) el.textContent = b.description;
    });
    document.querySelectorAll('[data-brand-description]').forEach(el => { el.textContent = b.description || ''; });
    document.querySelectorAll('img[data-brand-alt]').forEach(img => {
      img.alt = this.brandToken(img.getAttribute('data-brand-alt'));
    });
  },

  renderNavigation() {
    const hidden = this.content().appearance?.hiddenSections || [];
    const pages = this.getPages()
      .filter(p => p.inNav && p.status === 'published' && p.path && !(p.id === 'where' && hidden.includes('where')))
      .sort((a, b) => a.sort - b.sort);
    if (!pages.length) return;
    const current = (window.location.pathname.split('/').pop() || 'index.html');
    const isActive = (p) => {
      if (p.id === 'home') return current === '' || current === 'index.html';
      if (p.id === 'where') return false;
      if (p.id === 'products') return current === 'products.html' || current === 'product-detail.html';
      if (p.id === 'recipes') return current === 'recipes.html' || current === 'recipe-detail.html';
      return p.path.split('#')[0] === current;
    };
    const navHtml = pages.map(p => {
      const href = this.safeHref(p.path, 'index.html');
      const active = isActive(p) ? ' class="active" aria-current="page"' : '';
      return `<a href="${this.esc(href)}"${active}>${this.esc(p.navLabel || p.title)}</a>`;
    }).join('');
    document.querySelectorAll('.header .nav').forEach(nav => { nav.innerHTML = navHtml; });
    const mobile = document.getElementById('mobile-menu');
    if (mobile) mobile.innerHTML = navHtml;
    this.initHeaderLinks();
  },

  renderPageMeta() {
    const current = (window.location.pathname.split('/').pop() || 'index.html');
    const page = this.getPages().find(p => p.path && p.path.split('#')[0] === current && p.id !== 'product-detail' && p.id !== 'recipe-detail');
    if (!page) return;
    if (page.metaTitle) document.title = this.brandToken(page.metaTitle);
    const desc = document.querySelector('meta[name="description"]');
    if (desc && page.metaDescription) desc.setAttribute('content', page.metaDescription);
    const heroTitle = document.querySelector('.page-hero .page-title');
    if (heroTitle && page.heading) heroTitle.textContent = page.heading;
    const heroSub = document.querySelector('.page-hero .page-sub');
    if (heroSub && page.subtitle) heroSub.textContent = page.subtitle;
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle && page.metaTitle) ogTitle.setAttribute('content', page.metaTitle);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc && page.metaDescription) ogDesc.setAttribute('content', page.metaDescription);
    const jsonLd = document.querySelector('script[type="application/ld+json"]');
    if (jsonLd) {
      try {
        const data = JSON.parse(jsonLd.textContent);
        if (data && data['@type'] === 'Organization') {
          data.name = this.brand('name') || data.name;
          jsonLd.textContent = JSON.stringify(data, null, 2);
        }
      } catch { /* оставляем исходный JSON-LD */ }
    }
  },

  /* ---------- карточки ---------- */
  productCardHtml(p, i) {
    const hasRecipe = Boolean(p.recipeId);
    const line = p.line || this.getLines().find(l => (l.products || []).some(x => x.id === p.id));
    const image = this.media(p.image || (line ? 'assets/img/product-' + p.id + '.svg' : ''), undefined, p.name);
    return `<article class="product-card reveal reveal-delay-${(i % 3) + 1}" data-id="${this.esc(p.id)}">
      <div class="product-media">
        <img src="${this.esc(image.src)}" alt="${this.esc(image.alt)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='assets/img/product-placeholder.svg'">
        ${p.isNew ? '<span class="product-tag">Новинка</span>' : ''}
      </div>
      <div class="product-body">
        <div class="product-meta"><span>${this.esc(p.weight)}</span><span class="price">${this.esc(p.price)}</span></div>
        <h3>${this.esc(p.name)}</h3>
        <p class="product-desc">${this.esc(p.desc)}</p>
        ${image.illustrative ? '<small class="media-note">Фото для иллюстрации</small>' : ''}
        <div class="product-features">
          ${(p.features || []).map(f => `<span class="feature-tag">${this.esc(f)}</span>`).join('')}
        </div>
        <a href="product-detail.html?id=${encodeURIComponent(p.id)}" class="product-btn">${hasRecipe ? 'Рецепт и подробнее →' : 'Подробнее →'}</a>
      </div>
    </article>`;
  },

  recipeCardHtml(r, i) {
    const image = this.media(r.image, 'assets/img/recipe-placeholder.svg', r.title);
    return `<article class="recipe-card reveal reveal-delay-${(i % 3) + 1}">
      <div class="recipe-media">
        <img src="${this.esc(image.src)}" alt="${this.esc(image.alt)}" loading="lazy" onerror="this.onerror=null;this.src='assets/img/recipe-placeholder.svg'">
        <span class="recipe-time">${this.esc(r.time)}</span>
      </div>
      <div class="recipe-body">
        <div class="recipe-meta"><span>${this.esc(r.time)}</span><span>${this.esc(r.difficulty)}</span></div>
        <h3>${this.esc(r.title)}</h3>
        <p>${this.esc(r.desc)}</p>
        <div class="recipe-footer">
          <span class="recipe-products">Продукты: ${this.esc((r.products || []).join(', '))}</span>
          <a href="recipe-detail.html?id=${encodeURIComponent(r.id)}" class="recipe-link">Рецепт →</a>
        </div>
      </div>
    </article>`;
  },

  newsCardHtml(n, i) {
    const image = this.media(n.image, 'assets/img/news-placeholder.svg', n.title);
    return `<article class="news-card reveal reveal-delay-${(i % 3) + 1}" data-news-id="${this.esc(n.id)}">
      <div class="news-media">
        <img src="${this.esc(image.src)}" alt="${this.esc(image.alt)}" loading="lazy" onerror="this.onerror=null;this.src='assets/img/news-placeholder.svg'">
        <span class="news-date">${this.esc(n.date)}</span>
      </div>
      <div class="news-body">
        <h3>${this.esc(n.title)}</h3>
        <p>${this.esc(n.desc)}</p>
        <a href="#news-${encodeURIComponent(n.id)}" class="news-more" data-news-open="${this.esc(n.id)}">Читать дальше <span>→</span></a>
      </div>
    </article>`;
  },

  /* ---------- Главная ---------- */
  renderHome() {
    const productGrid = document.getElementById('product-grid');
    if (!productGrid) return;
    const recipeGrid = document.getElementById('recipe-grid');
    const newsGrid = document.getElementById('news-grid');
    const c = this.content();

    const products = this.featuredProducts(2, 6);
    productGrid.innerHTML = products.length
      ? products.map((p, i) => this.productCardHtml(p, i)).join('')
      : '<p class="empty">В каталоге пока нет опубликованных продуктов.</p>';

    if (recipeGrid) {
      const recipes = this.getRecipesList();
      recipeGrid.innerHTML = recipes.length
        ? recipes.map((r, i) => this.recipeCardHtml(r, i)).join('')
        : '<p class="empty">Рецепты скоро появятся.</p>';
    }
    if (newsGrid) {
      const news = this.getNewsList();
      newsGrid.innerHTML = news.length
        ? news.map((n, i) => this.newsCardHtml(n, i)).join('')
        : '<p class="empty">Новостей пока нет.</p>';
      this.bindNewsLinks();
    }

    // Hero
    const hero = c.hero || {};
    const heroSection = document.querySelector('.hero');
    if (heroSection) {
      const starter = (!hero.titleBefore && !hero.titleHighlight && !hero.titleAfter) ||
        (String(hero.titleBefore).trim() === 'Вкус, в который' && hero.titleHighlight === 'верится' && !hero.titleAfter);
      const kicker = heroSection.querySelector('.kicker');
      if (kicker) {
        kicker.textContent = hero.kicker || '';
        kicker.hidden = !hero.kicker || hero.kicker === 'Натуральные продукты питания';
      }
      const title = heroSection.querySelector('.hero-title');
      if (title) {
        const before = this.esc(hero.titleBefore || '');
        const after = this.esc(hero.titleAfter || '');
        title.innerHTML = starter ? 'Продукты<br>на каждый день' : before + (before ? ' ' : '') + '<span class="highlight">' + this.esc(hero.titleHighlight || '') + '</span>' + (after ? ' ' + after : '');
      }
      const p = heroSection.querySelector('.hero-content > p');
      if (p) p.textContent = !hero.text || hero.text.trim() === 'Натуральный состав, ответственное производство и забота на каждом этапе — от поля до вашего стола.'
        ? 'Молочные продукты, хлеб и закуски.' : hero.text;
      const actions = heroSection.querySelectorAll('.hero-actions a');
      if (actions[0]) { actions[0].textContent = hero.primaryLabel || 'Каталог продукции'; actions[0].setAttribute('href', this.safeHref(hero.primaryHref, 'products.html')); }
      if (actions[1]) { actions[1].textContent = hero.secondaryLabel || 'О бренде'; actions[1].setAttribute('href', this.safeHref(hero.secondaryHref, 'about.html')); }
      const img = heroSection.querySelector('.hero-pack');
      if (img) {
        const image = this.media(hero.image, 'assets/img/hero-pack.svg', hero.imageAlt);
        img.setAttribute('src', image.src);
        img.setAttribute('alt', image.alt);
      }
      const badge = heroSection.querySelector('.hero-badge');
      if (badge) {
        badge.hidden = !hero.badgeTitle || (hero.badgeTitle === '100% натурально' && hero.badgeSubtitle === 'без консервантов');
        badge.textContent = [hero.badgeTitle, hero.badgeSubtitle].filter(Boolean).join('. ');
      }
    }

    // Stats
    const statGrid = document.querySelector('.stat-grid');
    if (statGrid && (c.stats || []).length) {
      statGrid.innerHTML = (c.stats || []).map((s, i) => `
        <div class="stat-item reveal reveal-delay-${(i % 3) + 1}">
          <span class="stat-num" data-target="${Number(s.value) || 0}" data-suffix="${this.esc(s.suffix || '')}">0</span>
          <span class="stat-label">${this.esc(s.label)}</span>
        </div>`).join('');
    }

    // About
    const about = c.about || {};
    const aboutSection = document.getElementById('about');
    if (aboutSection) {
      const kicker = aboutSection.querySelector('.kicker');
      if (kicker) {
        kicker.textContent = about.kicker || '';
        kicker.hidden = !about.kicker || about.kicker === kicker.dataset.defaultNote;
      }
      const h2 = aboutSection.querySelector('h2');
      if (h2) h2.textContent = about.title || '';
      const text = aboutSection.querySelector('.about-content > p');
      if (text) text.textContent = about.text || '';
      const grid = aboutSection.querySelector('.about-grid');
      if (grid) {
        grid.innerHTML = (about.cards || []).map((card, i) => `
          <div class="about-card reveal reveal-delay-${(i % 3) + 1}">
            <div class="about-icon" aria-hidden="true">${this.esc(card.icon)}</div>
            <div><h3>${this.esc(card.title)}</h3><p>${this.esc(card.desc)}</p></div>
          </div>`).join('');
      }
      const img = aboutSection.querySelector('.about-img');
      if (img) {
        const image = this.media(about.image, 'assets/img/about-img.svg', about.imageAlt);
        img.setAttribute('src', image.src);
        img.setAttribute('alt', image.alt);
      }
    }

    // Section headings
    this.renderSectionHead('#products-preview', (c.sections || {}).products);
    this.renderSectionHead('#recipes-preview', (c.sections || {}).recipes);
    this.renderSectionHead('#news', (c.sections || {}).news);
    this.renderSectionHead('#where', (c.sections || {}).where, true);

    // Where-to-buy
    const whereSection = document.getElementById('where');
    if (whereSection) {
      const section = (c.sections || {}).where || {};
      const whereImg = whereSection.querySelector('.where-img');
      if (whereImg) {
        const image = this.media(section.image, 'assets/img/where-img.svg', section.imageAlt);
        whereImg.setAttribute('src', image.src);
        whereImg.setAttribute('alt', image.alt);
      }
      this.renderStoreLinks(whereSection);
    }
    this.renderSocialLinks();
  },

  renderSectionHead(selector, section, isWhere = false) {
    if (!section) return;
    const root = document.querySelector(selector);
    if (!root) return;
    const kicker = root.querySelector('.kicker');
    if (kicker) {
      kicker.textContent = section.kicker || '';
      kicker.hidden = !section.kicker || section.kicker === kicker.dataset.defaultNote;
    }
    const h2 = root.querySelector('h2');
    if (h2 && section.title) h2.textContent = section.title;
    if (!isWhere) {
      const p = root.querySelector('.section-head > p');
      if (p && section.subtitle) p.textContent = section.subtitle;
    } else {
      const p = root.querySelector('.where-content > p');
      if (p && section.subtitle) {
        p.textContent = section.subtitle === 'Наши продукты доступны в крупных розничных сетях и на e-comm площадках.'
          ? 'Наши продукты доступны в крупных розничных сетях и на торговых площадках.' : section.subtitle;
      }
    }
  },

  renderStoreLinks(root = document) {
    const links = this.content().links || {};
    root.querySelectorAll('.store-link').forEach(a => {
      const text = a.textContent.toLowerCase();
      let url = null;
      if (text.includes('ozon')) url = links.ozon;
      else if (text.includes('wildberries')) url = links.wildberries;
      else if (text.includes('яндекс')) url = links.yandex;
      if (url) {
        a.setAttribute('href', this.safeHref(url, '#'));
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener');
      }
    });
  },

  renderSocialLinks() {
    const links = this.content().links || {};
    const map = { VK: 'vk', Telegram: 'tg', WhatsApp: 'wa' };
    document.querySelectorAll('a.social-link').forEach(a => {
      const label = a.getAttribute('aria-label');
      if (map[label]) {
        a.setAttribute('href', this.safeHref(links[map[label]], '#'));
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener');
      }
    });
  },

  bindNewsLinks() {
    document.querySelectorAll('[data-news-open]').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const id = link.getAttribute('data-news-open');
        const item = this.getNewsList().find(n => n.id === id);
        if (!item) return;
        this.openNewsModal(item);
      });
    });
  },

  openNewsModal(n) {
    let modal = document.getElementById('news-reader');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'news-reader';
      modal.className = 'news-reader';
      modal.innerHTML = `<div class="news-reader__overlay" data-close></div>
        <div class="news-reader__dialog" role="dialog" aria-modal="true" aria-labelledby="news-reader-title">
          <button type="button" class="news-reader__close" aria-label="Закрыть" data-close>×</button>
          <img class="news-reader__image" alt="">
          <span class="news-reader__date"></span>
          <h2 id="news-reader-title"></h2>
          <p class="news-reader__text"></p>
          <div class="news-reader__full"></div>
        </div>`;
      document.body.appendChild(modal);
      modal.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) modal.classList.remove('open');
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') modal.classList.remove('open');
      });
    }
    const image = this.media(n.image, 'assets/img/news-placeholder.svg', n.title || '');
    modal.querySelector('.news-reader__image').setAttribute('src', image.src);
    modal.querySelector('.news-reader__image').setAttribute('alt', image.alt);
    modal.querySelector('.news-reader__date').textContent = n.date || '';
    modal.querySelector('#news-reader-title').textContent = n.title || '';
    modal.querySelector('.news-reader__text').textContent = n.desc || '';
    const full = modal.querySelector('.news-reader__full');
    full.innerHTML = n.fullText ? String(n.fullText).split(/\n{2,}/).map(p => '<p>' + this.esc(p) + '</p>').join('') : '';
    modal.classList.add('open');
  },

  /* ---------- Продукция ---------- */
  renderProductsPage() {
    const grid = document.getElementById('lines-grid');
    if (!grid) return;
    const lines = this.getLines();
    grid.innerHTML = lines.length
      ? lines.map((l, i) => this.lineCardHtml(l, i)).join('')
      : '<p class="empty">Каталог пока пуст.</p>';
    this.renderFilters();
  },

  renderFilters() {
    const wrap = document.querySelector('.filter-btns');
    if (!wrap) return;
    const lines = this.getLines();
    wrap.innerHTML = '<button class="filter-btn active" data-cat="all">Все</button>' +
      lines.map(l => `<button class="filter-btn" data-cat="${this.esc(l.id)}">${this.esc(l.filterLabel || l.title)}</button>`).join('');
    this.initProductFilters();
  },

  lineCardHtml(l, i) {
    const image = this.media(l.image, 'assets/img/line-placeholder.svg', l.title);
    return `<article class="line-card reveal reveal-delay-${(i % 3) + 1}" data-id="${this.esc(l.id)}">
      <div class="line-media">
        <img src="${this.esc(image.src)}" alt="${this.esc(image.alt)}" loading="lazy" onerror="this.onerror=null;this.src='assets/img/line-placeholder.svg'">
      </div>
      <div class="line-body">
        <h3>${this.esc(l.title)}</h3>
        <p>${this.esc(l.subtitle)}</p>
        <div class="line-products">
          ${(l.products || []).filter(p => p.published !== false).map(p => `<span class="line-chip">${this.esc(p.name)}</span>`).join('')}
        </div>
        <a href="product-detail.html?line=${encodeURIComponent(l.id)}" class="line-open">Открыть линейку <span>→</span></a>
      </div>
    </article>`;
  },

  /* ---------- Популярное ---------- */
  renderPopularSection() {
    const grid = document.getElementById('popular-grid');
    if (!grid) return;
    const currentId = new URLSearchParams(window.location.search).get('id');
    const products = this.featuredProducts(3, 30).filter(p => p.id !== currentId).slice(0, 6);
    grid.innerHTML = products.length
      ? products.map((p, i) => this.productCardHtml(p, i)).join('')
      : '<p class="empty">Ещё продукты скоро появятся.</p>';
  },

  /* ---------- Детальная страница продукта ---------- */
  renderProductDetailPage() {
    const inner = document.getElementById('detail-inner');
    if (!inner) return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const lineId = params.get('line');

    if (id) {
      const product = this.findProduct(id);
      if (!product) { inner.innerHTML = '<p class="empty">Продукт не найден.</p>'; return; }
      const recipe = product.recipeId ? (this.content().recipes || []).find(r => r.id === product.recipeId && r.published !== false) : null;
      const page = this.page('product-detail');
      if (page && page.metaTitle) document.title = page.metaTitle.replace('BRAND', this.brand('name') || 'BRAND') + ' — ' + product.name;
      const image = this.media(product.image, 'assets/img/product-' + product.id + '.svg', product.name);
      inner.innerHTML = `
        <div class="product-detail-wrap">
          <div class="product-detail-media">
            <img src="${this.esc(image.src)}" alt="${this.esc(image.alt)}" onerror="this.onerror=null;this.src='assets/img/product-placeholder.svg'">
            ${image.illustrative ? '<small class="media-note">Фото для иллюстрации</small>' : ''}
          </div>
          <div class="product-detail-info">
            <span class="kicker">${this.esc(product.line ? product.line.title : '')}</span>
            <h2>${this.esc(product.name)}</h2>
            <div class="product-meta"><span>${this.esc(product.weight)}</span><span class="price">${this.esc(product.price)}</span></div>
            <p>${this.esc(product.desc)}</p>
            <div class="product-detail-features">
              ${(product.features || []).map(f => `<span class="feature-tag-big">${this.esc(f)}</span>`).join('')}
            </div>
            <a href="${this.esc(this.link('ozon'))}" class="buy-link" target="_blank" rel="noopener">Купить на OZON</a>
            <a href="${this.esc(this.link('wildberries'))}" class="buy-link" target="_blank" rel="noopener">Купить на Wildberries</a>
            <a href="${this.esc(this.link('yandex'))}" class="buy-link" target="_blank" rel="noopener">Купить на Яндекс Маркете</a>
          </div>
        </div>
        ${recipe ? `
        <div class="recipe-block">
          <h2>Рецепт: ${this.esc(recipe.title)}</h2>
          <div class="recipe-story">
            <h3>История рецепта</h3>
            <p>${this.esc(recipe.story)}</p>
          </div>
          ${this.videoHref(recipe.video) ? `<div class="recipe-video">
            <h3>Видео: где и как готовят</h3>
            <a class="text-link" href="${this.esc(this.videoHref(recipe.video))}" target="_blank" rel="noopener noreferrer">Открыть видео на внешнем сайте</a>
          </div>` : ''}
          <div class="recipe-ingredients">
            <h3>Ингредиенты</h3>
            <ul>${(recipe.ingredients || []).map(ing => `<li>${this.esc(ing)}</li>`).join('')}</ul>
          </div>
          <a href="recipe-detail.html?id=${encodeURIComponent(recipe.id)}" class="recipe-link">Открыть рецепт →</a>
        </div>` : ''}
      `;
      return;
    }

    if (lineId) {
      const l = this.getLines().find(line => line.id === lineId);
      if (!l) { inner.innerHTML = '<p class="empty">Линейка не найдена.</p>'; return; }
      document.title = l.title + ' — ' + (this.brand('name') || 'BRAND');
      const headTitle = document.querySelector('.page-hero .page-title');
      if (headTitle) headTitle.textContent = l.title;
      const headSub = document.querySelector('.page-hero .page-sub');
      if (headSub) headSub.textContent = l.subtitle || '';
      inner.innerHTML = `
        <div class="line-detail">
          <div class="products-grid">
            ${(l.products || []).filter(p => p.published !== false).map((p, i) => this.productCardHtml({ ...p, line: l }, i)).join('')}
          </div>
        </div>`;
      return;
    }

    inner.innerHTML = '<p class="empty">Укажите продукт или линейку.</p>';
  },

  /* ---------- Детальная страница рецепта ---------- */
  renderRecipeDetailPage() {
    const inner = document.getElementById('recipe-detail-inner');
    if (!inner) return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const recipe = this.getRecipesList().find(r => r.id === id);
    if (!recipe) { inner.innerHTML = '<p class="empty">Рецепт не найден.</p>'; return; }
    document.title = recipe.title + ' — ' + (this.brand('name') || 'BRAND');
    const image = this.media(recipe.image, 'assets/img/recipe-placeholder.svg', recipe.title);
    inner.innerHTML = `
      <div class="recipe-detail-wrap">
        <div class="recipe-detail-media">
          <img src="${this.esc(image.src)}" alt="${this.esc(image.alt)}" onerror="this.onerror=null;this.src='assets/img/recipe-placeholder.svg'">
          <div class="recipe-meta-chip">
            <span>${this.esc(recipe.time)}</span>
            <span>${this.esc(recipe.difficulty)}</span>
          </div>
        </div>
        <div class="recipe-detail-info">
          <h2>${this.esc(recipe.title)}</h2>
          <p class="recipe-desc">${this.esc(recipe.desc)}</p>
          <div class="recipe-products-chip">Продукты: ${this.esc((recipe.products || []).join(', '))}</div>
          ${recipe.story ? `<div class="recipe-story"><h3>История рецепта</h3><p>${this.esc(recipe.story)}</p></div>` : ''}
          ${this.videoHref(recipe.video) ? `<div class="recipe-video">
            <h3>Видео: где и как готовят</h3>
            <a class="text-link" href="${this.esc(this.videoHref(recipe.video))}" target="_blank" rel="noopener noreferrer">Открыть видео на внешнем сайте</a>
          </div>` : ''}
          ${(recipe.ingredients || []).length ? `<div class="recipe-ingredients"><h3>Ингредиенты</h3><ul>${(recipe.ingredients || []).map(ing => `<li>${this.esc(ing)}</li>`).join('')}</ul></div>` : ''}
        </div>
      </div>`;
  },

  /* ---------- Рецепты ---------- */
  renderRecipesPage() {
    const grid = document.getElementById('recipe-grid');
    if (!grid) return;
    const recipes = this.getRecipesList();
    grid.innerHTML = recipes.length
      ? recipes.map((r, i) => this.recipeCardHtml(r, i)).join('')
      : '<p class="empty">Рецепты скоро появятся.</p>';
    this.renderSectionHead('.recipes-preview', this.content().sections ? this.content().sections.recipes : null);
  },

  /* ---------- О бренде ---------- */
  renderAboutPage() {
    const timeline = document.getElementById('timeline');
    if (!timeline) return;
    const c = this.content();
    const history = c.history || {};
    const historyTitle = document.querySelector('.history-content h2');
    if (historyTitle && history.title) historyTitle.textContent = history.title;
    const lead = document.querySelector('.history-content .lead');
    if (lead && history.lead) lead.textContent = history.lead;
    const historyImg = document.querySelector('.history-img');
    if (historyImg) {
      const image = this.media(history.image, 'assets/img/history-img.svg', history.imageAlt);
      historyImg.setAttribute('src', image.src);
      historyImg.setAttribute('alt', image.alt);
    }

    timeline.innerHTML = (c.timeline || []).map((t, i) => `
      <div class="timeline-item reveal reveal-delay-${(i % 3) + 1}">
        <span class="timeline-year">${this.esc(t.year)}</span>
        <div><h4>${this.esc(t.title)}</h4><p>${this.esc(t.desc)}</p></div>
      </div>`).join('');

    const qualityGrid = document.getElementById('quality-grid');
    if (qualityGrid) {
      qualityGrid.innerHTML = (c.quality || []).map((q, i) => `
        <div class="quality-card reveal reveal-delay-${(i % 3) + 1}">
          <div class="quality-icon">${['●','★','✦'][i % 3] || '●'}</div>
          <h4>${this.esc(q.title)}</h4><p>${this.esc(q.desc)}</p>
        </div>`).join('');
    }
    const advGrid = document.getElementById('adv-grid');
    if (advGrid) {
      advGrid.innerHTML = (c.advantages || []).map((a, i) => `
        <div class="adv-card reveal reveal-delay-${(i % 3) + 1}">
          <h4>${this.esc(a.title)}</h4><p>${this.esc(a.desc)}</p>
        </div>`).join('');
    }
    this.renderSectionHead('.quality', c.qualitySection);
    this.renderSectionHead('.advantages', c.advantagesSection);
  },

  /* ---------- Контакты ---------- */
  videoHref(value) {
    if (!value) return '';
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password) return '';
      if (['www.youtube.com', 'www.youtube-nocookie.com'].includes(url.hostname) && /^\/embed\/[A-Za-z0-9_-]+$/.test(url.pathname)) {
        return 'https://www.youtube.com/watch?v=' + url.pathname.slice(7);
      }
      return url.href;
    } catch {
      return '';
    }
  },

  renderContacts() {
    const b = this.content().brand || {};
    const map = this.content().map || {};
    const phone = b.phone || '';
    const email = b.email || '';

    document.querySelectorAll('a[href^="tel:"], .contact-value a[href^="tel"]').forEach(a => {
      a.textContent = phone || a.textContent;
      if (phone) a.setAttribute('href', 'tel:' + phone.replace(/[^\d+]/g, ''));
    });
    document.querySelectorAll('a[href^="mailto:"], .contact-value a[href^="mailto"]').forEach(a => {
      a.textContent = email || a.textContent;
      if (email) a.setAttribute('href', 'mailto:' + email);
    });
    document.querySelectorAll('[data-footer-address]').forEach(p => { p.textContent = b.address || ''; });
    document.querySelectorAll('.contact-item').forEach(item => {
      const label = item.querySelector('.contact-label');
      const value = item.querySelector('.contact-value');
      if (!label || !value) return;
      const text = label.textContent.trim().toLowerCase();
      if (text === 'адрес офиса') value.textContent = b.address || value.textContent;
      if (text === 'режим работы') value.textContent = b.hours || value.textContent;
      if (text === 'телефон') value.innerHTML = phone ? '<a href="tel:' + this.esc(phone.replace(/[^\d+]/g, '')) + '">' + this.esc(phone) + '</a>' : value.innerHTML;
      if (text === 'электронная почта') value.innerHTML = email ? '<a href="mailto:' + this.esc(email) + '">' + this.esc(email) + '</a>' : value.innerHTML;
    });

    const mapWrap = document.getElementById('contact-map');
    if (mapWrap) {
      const lat = Number(map.lat) || 55.745;
      const lng = Number(map.lng) || 37.5875;
      const zoom = Math.max(1, Math.min(19, Number(map.zoom) || 15));
      const point = lat.toFixed(4) + ',' + lng.toFixed(4);
      const url = 'https://www.openstreetmap.org/?mlat=' + lat.toFixed(4) + '&mlon=' + lng.toFixed(4)
        + '#map=' + zoom + '/' + point.replace(',', '/');
      mapWrap.innerHTML = '<a class="text-link" href="' + this.esc(url) +
        '" target="_blank" rel="noopener noreferrer">Открыть на внешней карте</a>';
    }
    this.renderSocialLinks();
  },

  /* ---------- Пользовательские страницы из админки ---------- */
  renderCustomPage() {
    const body = document.getElementById('custom-page-body');
    if (!body) return;
    const current = window.location.pathname.split('/').pop() || 'index.html';
    const slug = new URLSearchParams(window.location.search).get('slug');
    const page = this.getPages().find(p => {
      if (current === 'page.html') return p.path === 'page.html?slug=' + slug;
      return p.path === current && !['index.html', 'products.html', 'about.html', 'recipes.html', 'contacts.html', 'product-detail.html', 'recipe-detail.html'].includes(current);
    });
    if (!page) {
      body.innerHTML = '<p class="empty">Страница не найдена.</p>';
      return;
    }
    if (page.status !== 'published') {
      body.innerHTML = '<p class="empty">Страница пока не опубликована.</p>';
      return;
    }
    if (page.metaTitle) document.title = page.metaTitle;
    const desc = document.querySelector('meta[name="description"]');
    if (desc && page.metaDescription) desc.setAttribute('content', page.metaDescription);
    const heroTitle = document.querySelector('.page-hero .page-title');
    if (heroTitle) heroTitle.textContent = page.heading || page.title;
    const heroSub = document.querySelector('.page-hero .page-sub');
    if (heroSub) heroSub.textContent = page.subtitle || '';
    const paragraphs = String(page.body || '').split(/\n{2,}/).map(chunk => chunk.trim()).filter(Boolean);
    const image = this.safeImage(page.image, '');
    body.innerHTML = (image ? '<img class="custom-page-image" src="' + this.esc(image) +
      '" alt="' + this.esc(page.imageAlt || page.title) + '">' : '') +
      paragraphs.map(p => '<p>' + this.esc(p) + '</p>').join('');
  },

  /* ---------- Reveal ---------- */
  initReveal() {
    const elements = document.querySelectorAll('.reveal:not(.revealed)');
    if (!elements.length) return;
    if (!('IntersectionObserver' in window)) {
      elements.forEach(el => el.classList.add('revealed'));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    elements.forEach(el => observer.observe(el));
  },

  /* ---------- Counters ---------- */
  initCounters() {
    const nums = document.querySelectorAll('.stat-num:not([data-animated])');
    if (!nums.length) return;
    const animate = (el) => {
      if (el.dataset.animated) return;
      el.dataset.animated = '1';
      const target = Number(el.getAttribute('data-target')) || 0;
      const suffix = el.getAttribute('data-suffix') || '';
      const duration = 1100;
      const start = performance.now();
      const tick = (now) => {
        const progress = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.round(target * eased).toLocaleString('ru-RU') + suffix;
        if (progress < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    if (!('IntersectionObserver' in window)) {
      nums.forEach(el => { el.textContent = this.fmt(el.getAttribute('data-target')) + (el.getAttribute('data-suffix') || ''); });
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) { animate(entry.target); observer.unobserve(entry.target); }
      });
    }, { threshold: 0.4 });
    nums.forEach(n => observer.observe(n));
  },

  /* ---------- Mobile menu ---------- */
  initMobileMenu() {
    const toggle = document.querySelector('.nav-toggle');
    const menu = document.getElementById('mobile-menu');
    if (!toggle || !menu || toggle.dataset.bound) return;
    toggle.dataset.bound = '1';
    toggle.setAttribute('aria-controls', 'mobile-menu');
    const setOpen = open => {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
      menu.classList.toggle('open', open);
    };
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      setOpen(!open);
    });
    menu.addEventListener('click', (e) => {
      if (e.target.closest('a')) setOpen(false);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
        toggle.focus();
      }
    });
  },

  /* ---------- Header scroll ---------- */
  initHeaderScroll() {
    const header = document.getElementById('header');
    if (!header || header.dataset.bound) return;
    header.dataset.bound = '1';
    const update = () => header.classList.toggle('scrolled', window.scrollY > 20);
    window.addEventListener('scroll', update, { passive: true });
    update();
  },

  /* ---------- Hero 3D: параллакс упаковки за курсором и скроллом ---------- */
  initHero3D() {
    const stage = document.getElementById('hero-stage');
    const pack = document.getElementById('pack-3d');
    if (!stage || !pack || stage.dataset.bound) return;
    stage.dataset.bound = '1';
    if (typeof window.matchMedia !== 'function' || typeof window.requestAnimationFrame !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia('(hover: none)').matches) return;

    const BASE_RY = -13, BASE_RX = 5;
    let tx = BASE_RY, ty = BASE_RX, cx = BASE_RY, cy = BASE_RX;
    let raf = 0, visible = true;

    const tick = () => {
      cx += (tx - cx) * 0.09;
      cy += (ty - cy) * 0.09;
      pack.style.setProperty('--ry', cx.toFixed(2) + 'deg');
      pack.style.setProperty('--rx', cy.toFixed(2) + 'deg');
      const moving = Math.abs(tx - cx) > 0.04 || Math.abs(ty - cy) > 0.04;
      raf = (moving && visible) ? window.requestAnimationFrame(tick) : 0;
    };
    const kick = () => { if (!raf && visible) raf = window.requestAnimationFrame(tick); };

    stage.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      tx = BASE_RY + px * 24;
      ty = BASE_RX - py * 18;
      kick();
    }, { passive: true });
    stage.addEventListener('pointerleave', () => { tx = BASE_RY; ty = BASE_RX; kick(); });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        if (visible) kick();
      }).observe(stage);
    }
  },

  /* ---------- Header anchors ---------- */
  initHeaderLinks() {
    document.querySelectorAll('.nav a[href^="#"], .mobile-menu a[href^="#"]').forEach(a => {
      if (a.dataset.bound) return;
      a.dataset.bound = '1';
      a.addEventListener('click', (e) => {
        const path = window.location.pathname;
        const onHome = path.endsWith('/') || path.endsWith('index.html') || path === '';
        if (onHome) return;
        e.preventDefault();
        window.location.href = 'index.html' + a.getAttribute('href');
      });
    });
  },

  async loadPrivacyState() {
    try {
      const result = await fetch('/api/privacy', { cache: 'no-store' });
      if (!result.ok) return;
      const state = await result.json();
      if (state.operator) {
        const operator = state.operator;
        const registration = operator.registrationNumber
          ? (operator.type === 'entrepreneur' ? 'ОГРНИП ' : 'ОГРН ') + operator.registrationNumber : '';
        const details = [operator.name, 'ИНН ' + operator.inn, registration, operator.address, operator.email].filter(Boolean);
        document.querySelectorAll('[data-privacy-operator]').forEach(node => {
          node.textContent = details.join(', ');
          node.hidden = false;
        });
      }
      const form = document.getElementById('contact-form');
      if (!form || state.contactEnabled !== true || typeof state.consentVersion !== 'string' ||
          !/^[a-f0-9]{64}$/.test(state.consentVersion)) return;
      form.dataset.consentVersion = state.consentVersion;
      const checkbox = form.querySelector('[name="consent"]');
      if (checkbox) checkbox.checked = false;
      const unavailable = document.getElementById('contact-unavailable');
      if (unavailable) unavailable.hidden = true;
      form.hidden = false;
    } catch {
      // При недоступном сервере форма остаётся закрытой.
    }
  },

  /* ---------- Contact form ---------- */
  initContactForm() {
    const form = document.getElementById('contact-form');
    if (!form || form.dataset.bound) return;
    form.dataset.bound = '1';
    const msg = form.querySelector('.form-msg');
    const showMessage = (text, isError) => {
      if (!msg) return;
      msg.textContent = text;
      msg.style.display = 'block';
      msg.style.color = isError ? '#b91c1c' : '';
      clearTimeout(msg._timer);
      msg._timer = setTimeout(() => { msg.style.display = 'none'; }, 6000);
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (form.hidden || !form.dataset.consentVersion) return;
      const checkbox = form.querySelector('[name="consent"]');
      if (!checkbox?.checked) return;
      const btn = form.querySelector('button[type="submit"]');
      if (btn.disabled) return;
      const original = btn.textContent;
      const fd = new FormData(form);
      const payload = {
        name: String(fd.get('name') || '').trim(),
        email: String(fd.get('email') || '').trim(),
        message: String(fd.get('message') || '').trim(),
        consent: true,
        consentVersion: form.dataset.consentVersion
      };
      btn.textContent = 'Отправляется...';
      btn.disabled = true;
      try {
        const res = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) checkbox.checked = false;
        if (!res.ok) throw new Error(data.error || 'Не удалось отправить сообщение');
        form.reset();
        showMessage('Сообщение отправлено! Мы с вами свяжемся.', false);
      } catch (err) {
        showMessage('Ошибка: ' + err.message, true);
      } finally {
        btn.textContent = original;
        btn.disabled = false;
      }
    });
  },

  /* ---------- Поиск и фильтры ---------- */
  initProductFilters() {
    const input = document.getElementById('product-search');
    const filters = document.querySelectorAll('.filter-btn');
    const grid = document.getElementById('lines-grid');
    if (!grid) return;

    const apply = () => {
      const q = (input ? input.value : '').toLowerCase().trim();
      const active = document.querySelector('.filter-btn.active');
      const cat = active ? active.dataset.cat : 'all';
      grid.querySelectorAll('.line-card').forEach(item => {
        const text = item.textContent.toLowerCase();
        const matchCat = cat === 'all' || item.dataset.id === cat;
        const matchText = !q || text.includes(q);
        item.style.display = (matchCat && matchText) ? '' : 'none';
      });
    };
    if (input && !input.dataset.bound) {
      input.dataset.bound = '1';
      input.addEventListener('input', apply);
    }
    filters.forEach(b => {
      if (b.dataset.bound) return;
      b.dataset.bound = '1';
      b.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        apply();
      });
    });
    apply();
  },
};

document.addEventListener('DOMContentLoaded', () => {
  app.init().catch(err => console.error('[app] init failed', err));
});
