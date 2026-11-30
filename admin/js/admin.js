/* =========================================
   FOOD BRAND — ADMIN
   Сохраняет весь контент в БД через PUT /api/admin/content.
   После сохранения публичный сайт сразу читает новую ревизию из /api/content.
   ========================================= */
const APPEARANCE_DEFAULTS = {
  paper: '#f6f3eb', ink: '#23251f', accent: '#a72f21', typography: 'serif', density: 'normal',
  corners: 'square', heroAlign: 'left', heroFocus: 'center', pageIntro: 'left', catalogColumns: '3', imageFit: 'cover'
};
const APPEARANCE_BLOCKS = {
  'products-preview': 'Популярные продукты',
  about: 'О бренде',
  'recipes-preview': 'Рецепты',
  news: 'Новости',
  stats: 'Показатели',
  where: 'Где купить'
};

const admin = {
  state: {
    content: null,
    revision: null,
    updatedAt: null,
    dirty: false,
    saving: false,
    activeSection: 'dashboard',
    messages: []
  },

  /* ---------- API ---------- */
  async api(path, options = {}) {
    const opts = { credentials: 'same-origin', cache: 'no-store', ...options };
    if (opts.body && typeof opts.body !== 'string' && !(opts.body instanceof FormData)) {
      opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
      opts.body = JSON.stringify(opts.body);
    }
    const res = await fetch(path, opts);
    let payload = {};
    try { payload = await res.json(); } catch (e) { /* пустой ответ */ }
    if (!res.ok) {
      const err = new Error(payload.error || ('Ошибка запроса ' + res.status));
      err.status = res.status;
      err.details = payload.details;
      err.code = payload.code;
      throw err;
    }
    return payload;
  },

  /* ---------- утилиты ---------- */
  esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  },
  get(path, fallback = '') {
    const value = String(path).split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), this.state.content);
    return value === undefined || value === null ? fallback : value;
  },
  set(path, value) {
    const parts = String(path).split('.');
    let cur = this.state.content;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  },
  clone(value) { return JSON.parse(JSON.stringify(value)); },
  uid(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); },
  slug(value) {
    const map = { 'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'e','ж':'zh','з':'z','и':'i','й':'y','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f','х':'h','ц':'c','ч':'ch','ш':'sh','щ':'sch','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya' };
    const translit = String(value || '').toLowerCase().split('').map(ch => (map[ch] !== undefined ? map[ch] : ch)).join('');
    return translit.replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  },
  splitList(value) {
    return String(value || '').split(',').map(s => s.trim()).filter(Boolean);
  },
  checkboxValue(container, name) {
    const el = container.elements[name];
    return el ? Boolean(el.checked) : false;
  },

  /* ---------- уведомления ---------- */
  toast(message, type) {
    const el = document.getElementById('admin-toast');
    if (!el) { alert(message); return; }
    el.textContent = message;
    el.className = 'admin-toast show ' + (type || 'success');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { el.className = 'admin-toast'; }, 4500);
  },
  errorToast(err) {
    let message = err && err.message ? err.message : 'Неизвестная ошибка';
    if (err && Array.isArray(err.details) && err.details.length) {
      message += ': ' + err.details.slice(0, 3).map(d => d.path + ' — ' + d.message).join('; ');
    }
    this.toast(message, 'error');
    console.error('[admin]', err);
  },

  /* ---------- инициализация ---------- */
  async init() {
    this.bindNav();
    this.bindModals();
    this.bindForms();
    this.bindAppearance();
    this.bindUploads();
    this.bindDirtyTracking();
    this.bindGlobalButtons();

    document.getElementById('login-form').addEventListener('submit', (e) => this.login(e));
    document.getElementById('logout-btn').addEventListener('click', () => this.logout());
    document.getElementById('reload-btn').addEventListener('click', () => this.reloadFromDb());
    document.getElementById('save-btn').addEventListener('click', () => this.saveAll());
    document.getElementById('discard-btn').addEventListener('click', () => this.discard());
    document.getElementById('messages-refresh').addEventListener('click', () => this.loadMessages());

    window.addEventListener('beforeunload', (e) => {
      if (!this.state.dirty) return;
      e.preventDefault();
      e.returnValue = '';
    });

    try {
      const me = await this.api('/api/auth/me');
      if (me.authenticated) await this.startApp();
      else this.showLogin();
    } catch (err) {
      this.showLogin();
      this.toast('Сервер недоступен: ' + err.message, 'error');
    }
  },

  showLogin() {
    document.getElementById('login-screen').hidden = false;
    document.getElementById('admin-app').hidden = true;
    setTimeout(() => document.getElementById('login-password').focus(), 50);
  },

  async login(e) {
    e.preventDefault();
    const form = e.target;
    const errorEl = document.getElementById('login-error');
    const btn = form.querySelector('button[type=submit]');
    errorEl.textContent = '';
    btn.disabled = true;
    btn.textContent = 'Вход…';
    try {
      await this.api('/api/auth/login', { method: 'POST', body: { password: form.elements.password.value } });
      form.reset();
      document.getElementById('login-screen').hidden = true;
      await this.startApp();
      this.toast('Добро пожаловать');
    } catch (err) {
      errorEl.textContent = err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Войти';
    }
  },

  async logout() {
    if (this.state.dirty && !confirm('Есть несохранённые изменения. Выйти без сохранения?')) return;
    try { await this.api('/api/auth/logout', { method: 'POST' }); } catch (e) { /* всё равно выходим */ }
    this.state.dirty = false;
    location.reload();
  },

  async startApp() {
    document.getElementById('login-screen').hidden = true;
    document.getElementById('admin-app').hidden = false;
    await this.loadFromDb();
    await this.loadMessages();
    this.openSection('dashboard');
  },

  async loadFromDb() {
    this.setStatus('Загрузка данных из БД…');
    const payload = await this.api('/api/admin/content');
    this.state.content = payload.content;
    this.state.revision = payload.revision;
    this.state.updatedAt = payload.updatedAt;
    this.state.dirty = false;
    this.renderAll();
    this.setStatus('Данные из БД · ревизия ' + payload.revision + (payload.updatedAt ? ' · ' + this.formatDate(payload.updatedAt) : ''));
    this.updateSaveBar();
  },

  async reloadFromDb() {
    if (this.state.dirty && !confirm('Отменить несохранённые изменения и перезагрузить данные из БД?')) return;
    try {
      await this.loadFromDb();
      this.toast('Данные перезагружены из БД');
    } catch (err) { this.errorToast(err); }
  },

  formatDate(iso) {
    try { return new Date(iso).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }); }
    catch (e) { return iso; }
  },

  setStatus(text) {
    const el = document.getElementById('admin-status');
    if (el) el.textContent = text;
  },

  markDirty() {
    if (this.state.dirty) return;
    this.state.dirty = true;
    this.updateSaveBar();
    this.setStatus('Есть несохранённые изменения');
  },

  updateSaveBar() {
    const bar = document.getElementById('save-bar');
    if (!bar) return;
    bar.hidden = !this.state.dirty;
    const text = document.getElementById('save-bar-text');
    if (text) text.textContent = this.state.saving ? 'Сохраняем…' : 'Есть несохранённые изменения';
    const save = document.getElementById('save-btn');
    if (save) save.disabled = this.state.saving;
    const discard = document.getElementById('discard-btn');
    if (discard) discard.disabled = this.state.saving;
  },

  async discard() {
    if (!this.state.dirty) return;
    if (!confirm('Отменить все несохранённые изменения?')) return;
    await this.reloadFromDb();
  },

  async saveAll() {
    if (this.state.saving) return;
    if (!this.state.content) {
      this.errorToast(new Error('Данные админки ещё не загружены из БД'));
      return;
    }
    const settingsForm = document.getElementById('settings-form');
    if (settingsForm) {
      const missing = ['brandName', 'email', 'phone', 'address', 'hours'].filter(name => {
        const el = settingsForm.elements[name];
        return el ? !String(el.value || '').trim() : false;
      });
      if (missing.length) {
        this.toast('Заполните обязательные поля настроек: ' + missing.join(', '), 'error');
        this.openSection('settings');
        const first = settingsForm.elements[missing[0]];
        if (first) first.focus();
        return;
      }
      const email = String(settingsForm.elements.email.value || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        this.toast('Некорректный email в настройках', 'error');
        return;
      }
    }
    this.syncFormsToState();
    this.state.saving = true;
    this.updateSaveBar();
    const saveBtn = document.getElementById('save-btn');
    if (saveBtn) saveBtn.textContent = 'Сохраняем…';
    try {
      const payload = await this.api('/api/admin/content', {
        method: 'PUT',
        body: { content: this.state.content, revision: this.state.revision }
      });
      this.state.content = payload.content;
      this.state.revision = payload.revision;
      this.state.updatedAt = payload.updatedAt;
      this.state.dirty = false;
      this.renderAll();
      this.setStatus('Сохранено в БД · ревизия ' + payload.revision + ' · ' + this.formatDate(payload.updatedAt));
      this.toast('Изменения сохранены в БД — сайт обновится сразу', 'success');
    } catch (err) {
      if (err.code === 'REVISION_CONFLICT') {
        this.toast('Контент изменён в другой вкладке. Нажмите «Обновить из БД».', 'error');
      } else {
        this.errorToast(err);
      }
    } finally {
      this.state.saving = false;
      if (saveBtn) saveBtn.textContent = 'Сохранить изменения';
      this.updateSaveBar();
    }
  },

  /* ---------- навигация ---------- */
  bindNav() {
    document.querySelectorAll('.admin-nav a').forEach(a => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        this.openSection(a.dataset.section);
      });
    });
    document.querySelectorAll('[data-goto]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.openSection(btn.dataset.goto);
        this.runAction(btn.dataset.action);
      });
    });
    document.querySelectorAll('[data-action]').forEach(btn => {
      if (btn.hasAttribute('data-goto')) return;
      btn.addEventListener('click', () => this.runAction(btn.dataset.action));
    });
  },

  runAction(action) {
    if (action === 'new-product') this.openProduct(null);
    if (action === 'new-line') this.openLine(null);
    if (action === 'new-recipe') this.openRecipe(null);
    if (action === 'new-news') this.openNews(null);
    if (action === 'new-page') this.openPage(null);
  },

  openSection(section) {
    this.state.activeSection = section;
    document.querySelectorAll('.admin-panel').forEach(p => p.classList.add('hidden'));
    const el = document.getElementById('admin-' + section);
    if (el) el.classList.remove('hidden');
    document.querySelectorAll('.admin-nav a').forEach(x => x.classList.toggle('active', x.dataset.section === section));
    const map = {
      dashboard: 'Дашборд', pages: 'Страницы', products: 'Продукция', lines: 'Линейки',
      recipes: 'Рецепты', news: 'Новости', content: 'Контент блоков', appearance: 'Оформление', settings: 'Настройки', messages: 'Сообщения'
    };
    document.getElementById('admin-section-title').textContent = map[section] || 'Дашборд';
    if (section === 'messages') this.loadMessages();
    window.scrollTo({ top: 0 });
  },

  /* ---------- рендер ---------- */
  renderAll() {
    const c = this.state.content || {};
    const products = (c.productsLines || []).reduce((acc, line) => acc + (line.products || []).length, 0);
    const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    setText('stat-products', products);
    setText('stat-lines', (c.productsLines || []).length);
    setText('stat-recipes', (c.recipes || []).length);
    setText('stat-news', (c.news || []).length);
    setText('stat-pages', (c.pages || []).length);
    setText('stat-messages', this.state.messages.filter(m => !m.read).length);

    const brandName = (c.brand && c.brand.name) || 'BRAND';
    document.title = 'Админ-панель | ' + brandName;
    document.querySelectorAll('.admin-brand').forEach(el => { el.innerHTML = this.esc(brandName) + ' <span>Admin</span>'; });

    this.renderPages();
    this.renderProducts();
    this.renderLines();
    this.renderRecipes();
    this.renderNews();
    this.renderContentForms();
    this.renderSettings();
    this.renderAppearance();
    this.renderMessages();
  },

  renderPages() {
    const tbody = document.getElementById('pages-list');
    if (!tbody) return;
    const known = ['home', 'products', 'about', 'recipes', 'contacts', 'product-detail', 'recipe-detail'];
    tbody.innerHTML = (this.state.content.pages || []).slice().sort((a, b) => a.sort - b.sort).map(p => {
      const actions = '<button class="btn btn-small" data-edit-page="' + this.esc(p.id) + '">Редактировать</button>' +
        (known.includes(p.id) ? '' : '<button class="btn btn-small btn-danger" data-delete-page="' + this.esc(p.id) + '">Удалить</button>');
      return '<tr><td>' + this.esc(p.title) + '</td><td>' + this.esc(p.navLabel) + '</td><td><code>' + this.esc(p.path) + '</code></td>' +
        '<td>' + (p.inNav ? '<span class="badge">в меню</span>' : '<span class="badge badge-muted">нет</span>') + '</td>' +
        '<td><span class="badge ' + (p.status === 'published' ? '' : 'badge-muted') + '">' + (p.status === 'published' ? 'Опубликована' : 'Черновик') + '</span></td>' +
        '<td class="row-actions">' + actions + '</td></tr>';
    }).join('') || '<tr><td colspan="6">Страниц нет.</td></tr>';
    tbody.querySelectorAll('[data-edit-page]').forEach(btn => btn.addEventListener('click', () => this.openPage(btn.dataset.editPage)));
    tbody.querySelectorAll('[data-delete-page]').forEach(btn => btn.addEventListener('click', () => this.deletePage(btn.dataset.deletePage)));
  },

  renderProducts() {
    const tbody = document.getElementById('products-list');
    if (!tbody) return;
    const rows = [];
    (this.state.content.productsLines || []).forEach(line => {
      (line.products || []).forEach(p => {
        rows.push('<tr><td>' + this.esc(p.name) + '</td><td>' + this.esc(line.title) + '</td><td>' + this.esc(p.price) + '</td>' +
          '<td>' + (p.featured ? 'Да' : '—') + '</td>' +
          '<td>' + (p.published !== false ? '<span class="badge">Да</span>' : '<span class="badge badge-muted">Скрыт</span>') + '</td>' +
          '<td class="row-actions">' +
          '<button class="btn btn-small" data-edit-product="' + this.esc(line.id) + '|' + this.esc(p.id) + '">Редактировать</button>' +
          '<button class="btn btn-small btn-danger" data-delete-product="' + this.esc(line.id) + '|' + this.esc(p.id) + '">Удалить</button>' +
          '</td></tr>');
      });
    });
    tbody.innerHTML = rows.join('') || '<tr><td colspan="6">Пока нет продуктов. Нажмите «Добавить продукт».</td></tr>';
    tbody.querySelectorAll('[data-edit-product]').forEach(btn => btn.addEventListener('click', () => {
      const parts = btn.dataset.editProduct.split('|');
      this.openProduct({ lineId: parts[0], productId: parts[1] });
    }));
    tbody.querySelectorAll('[data-delete-product]').forEach(btn => btn.addEventListener('click', () => {
      const parts = btn.dataset.deleteProduct.split('|');
      this.deleteProduct(parts[0], parts[1]);
    }));
  },

  renderLines() {
    const tbody = document.getElementById('lines-list');
    if (!tbody) return;
    tbody.innerHTML = (this.state.content.productsLines || []).map(l =>
      '<tr><td>' + this.esc(l.title) + '</td><td>' + this.esc(l.filterLabel) + '</td><td>' + (l.products || []).length + '</td>' +
      '<td>' + (l.published !== false ? '<span class="badge">Да</span>' : '<span class="badge badge-muted">Скрыта</span>') + '</td>' +
      '<td class="row-actions"><button class="btn btn-small" data-edit-line="' + this.esc(l.id) + '">Редактировать</button>' +
      '<button class="btn btn-small btn-danger" data-delete-line="' + this.esc(l.id) + '">Удалить</button></td></tr>'
    ).join('') || '<tr><td colspan="5">Линеек пока нет.</td></tr>';
    tbody.querySelectorAll('[data-edit-line]').forEach(btn => btn.addEventListener('click', () => this.openLine(btn.dataset.editLine)));
    tbody.querySelectorAll('[data-delete-line]').forEach(btn => btn.addEventListener('click', () => this.deleteLine(btn.dataset.deleteLine)));
  },

  renderRecipes() {
    const tbody = document.getElementById('recipes-list');
    if (!tbody) return;
    tbody.innerHTML = (this.state.content.recipes || []).map(r =>
      '<tr><td>' + this.esc(r.title) + '</td><td>' + this.esc(r.time) + '</td><td>' + this.esc(r.difficulty) + '</td>' +
      '<td>' + (r.published !== false ? '<span class="badge">Да</span>' : '<span class="badge badge-muted">Скрыт</span>') + '</td>' +
      '<td class="row-actions"><button class="btn btn-small" data-edit-recipe="' + this.esc(r.id) + '">Редактировать</button>' +
      '<button class="btn btn-small btn-danger" data-delete-recipe="' + this.esc(r.id) + '">Удалить</button></td></tr>'
    ).join('') || '<tr><td colspan="5">Рецептов пока нет.</td></tr>';
    tbody.querySelectorAll('[data-edit-recipe]').forEach(btn => btn.addEventListener('click', () => this.openRecipe(btn.dataset.editRecipe)));
    tbody.querySelectorAll('[data-delete-recipe]').forEach(btn => btn.addEventListener('click', () => this.deleteRecipe(btn.dataset.deleteRecipe)));
  },

  renderNews() {
    const tbody = document.getElementById('news-list');
    if (!tbody) return;
    tbody.innerHTML = (this.state.content.news || []).map(n =>
      '<tr><td>' + this.esc(n.title) + '</td><td>' + this.esc(n.date) + '</td>' +
      '<td>' + (n.published !== false ? '<span class="badge">Да</span>' : '<span class="badge badge-muted">Скрыта</span>') + '</td>' +
      '<td class="row-actions"><button class="btn btn-small" data-edit-news="' + this.esc(n.id) + '">Редактировать</button>' +
      '<button class="btn btn-small btn-danger" data-delete-news="' + this.esc(n.id) + '">Удалить</button></td></tr>'
    ).join('') || '<tr><td colspan="4">Новостей пока нет.</td></tr>';
    tbody.querySelectorAll('[data-edit-news]').forEach(btn => btn.addEventListener('click', () => this.openNews(btn.dataset.editNews)));
    tbody.querySelectorAll('[data-delete-news]').forEach(btn => btn.addEventListener('click', () => this.deleteNews(btn.dataset.deleteNews)));
  },

  /* ---------- формы контента ---------- */
  fillForm(form, data) {
    if (!form) return;
    Array.from(form.elements).forEach(el => {
      if (!el.name) return;
      const path = el.dataset.bind;
      if (!path) return;
      const value = this.get(path, '');
      if (el.type === 'checkbox') el.checked = Boolean(value);
      else if (el.tagName === 'SELECT') el.value = String(value == null ? '' : value);
      else el.value = value == null ? '' : value;
    });
    form.querySelectorAll('[data-preview]').forEach(img => {
      const src = this.get(img.dataset.preview, '');
      img.setAttribute('src', src || '');
      img.style.display = src ? '' : 'none';
    });
  },

  renderContentForms() {
    this.fillContentForm('hero-form', ['kicker', 'titleBefore', 'titleHighlight', 'titleAfter', 'text', 'badgeTitle', 'badgeSubtitle',
      'primaryLabel', 'primaryHref', 'secondaryLabel', 'secondaryHref', 'image', 'imageAlt'], 'hero');
    this.fillContentForm('about-form', ['kicker', 'title', 'text', 'image', 'imageAlt'], 'about');
    this.fillContentForm('history-form', ['title', 'lead', 'image', 'imageAlt'], 'history');
    this.fillContentForm('quality-form', ['kicker', 'title', 'subtitle'], 'qualitySection');
    this.fillContentForm('advantages-form', ['kicker', 'title', 'subtitle'], 'advantagesSection');

    this.renderRepeatable('about-cards-editor', 'about.cards', [
      { key: 'icon', label: 'Иконка (эмодзи)', type: 'text' },
      { key: 'title', label: 'Заголовок', type: 'text' },
      { key: 'desc', label: 'Описание', type: 'textarea' }
    ]);
    this.renderRepeatable('stats-editor', 'stats', [
      { key: 'value', label: 'Значение', type: 'number' },
      { key: 'suffix', label: 'Суффикс (%)', type: 'text' },
      { key: 'label', label: 'Подпись', type: 'text' }
    ]);
    this.renderRepeatable('timeline-editor', 'timeline', [
      { key: 'year', label: 'Год', type: 'text' },
      { key: 'title', label: 'Заголовок', type: 'text' },
      { key: 'desc', label: 'Описание', type: 'textarea' }
    ]);
    this.renderRepeatable('quality-editor', 'quality', [
      { key: 'title', label: 'Заголовок', type: 'text' },
      { key: 'desc', label: 'Описание', type: 'textarea' }
    ]);
    this.renderRepeatable('advantages-editor', 'advantages', [
      { key: 'title', label: 'Заголовок', type: 'text' },
      { key: 'desc', label: 'Описание', type: 'textarea' }
    ]);
    this.renderSectionsEditor();
  },

  fillContentForm(formId, fields, basePath) {
    const form = document.getElementById(formId);
    if (!form) return;
    form.dataset.base = basePath;
    Array.from(form.elements).forEach(el => {
      if (!el.name) return;
      el.dataset.bind = basePath + '.' + el.name;
      const value = this.get(el.dataset.bind, '');
      el.value = value == null ? '' : value;
    });
    form.querySelectorAll('[data-preview]').forEach(img => {
      const bindName = img.dataset.preview.replace(basePath + '.', '');
      const src = this.get(basePath + '.' + bindName, '');
      img.setAttribute('src', src || '');
      img.style.display = src ? '' : 'none';
    });
  },

  renderSectionsEditor() {
    const wrap = document.getElementById('sections-editor');
    if (!wrap) return;
    const defs = [
      ['products', 'Секция «Популярные продукты»'],
      ['recipes', 'Секция «Рецепты»'],
      ['news', 'Секция «Новости»'],
      ['where', 'Секция «Где купить»']
    ];
    wrap.innerHTML = defs.map(([key, title]) => {
      const hasImage = key === 'where';
      return '<fieldset class="fieldset" data-section-key="' + key + '"><legend>' + this.esc(title) + '</legend>' +
        '<div class="form-grid">' +
        '<label class="form-group"><span>Надзаголовок</span><input type="text" name="kicker" data-bind="sections.' + key + '.kicker"></label>' +
        '<label class="form-group"><span>Заголовок</span><input type="text" name="title" data-bind="sections.' + key + '.title"></label>' +
        '</div>' +
        '<label class="form-group"><span>Подзаголовок</span><textarea rows="2" name="subtitle" data-bind="sections.' + key + '.subtitle"></textarea></label>' +
        (hasImage ? '<div class="form-group image-field"><span>Изображение</span><div class="image-row">' +
          '<input type="text" name="image" data-bind="sections.where.image">' +
          '<label class="btn btn-small btn-outline upload-btn">Загрузить<input type="file" accept="image/*" data-upload-target="sections.where.image" hidden></label></div>' +
          '<img class="image-preview" data-preview="sections.where.image" alt=""></div>' +
          '<label class="form-group"><span>Alt-текст</span><input type="text" name="imageAlt" data-bind="sections.where.imageAlt"></label>' : '') +
        '</fieldset>';
    }).join('');
    wrap.querySelectorAll('[data-bind]').forEach(el => {
      const value = this.get(el.dataset.bind, '');
      el.value = value == null ? '' : value;
    });
    wrap.querySelectorAll('[data-preview]').forEach(img => {
      const src = this.get(img.dataset.preview, '');
      img.setAttribute('src', src || '');
      img.style.display = src ? '' : 'none';
    });
    this.bindUploads();
  },

  renderRepeatable(containerId, path, fields) {
    const wrap = document.getElementById(containerId);
    if (!wrap) return;
    const items = this.get(path, []);
    wrap.dataset.path = path;
    wrap.innerHTML = (Array.isArray(items) ? items : []).map((item, index) => {
      const inputs = fields.map(f => {
        const value = item && item[f.key] != null ? item[f.key] : '';
        const control = f.type === 'textarea'
          ? '<textarea rows="2" data-field="' + f.key + '">' + this.esc(value) + '</textarea>'
          : '<input type="' + f.type + '" data-field="' + f.key + '" value="' + this.esc(value) + '">';
        return '<label class="form-group"><span>' + this.esc(f.label) + '</span>' + control + '</label>';
      }).join('');
      return '<div class="repeatable-row" data-index="' + index + '">' +
        '<div class="repeatable-head"><span>#' + (index + 1) + '</span>' +
        '<button type="button" class="btn btn-small btn-danger" data-remove-row="' + index + '">Удалить</button></div>' +
        '<div class="repeatable-grid">' + inputs + '</div></div>';
    }).join('') || '<p class="admin-muted">Пока нет элементов.</p>';

    wrap.querySelectorAll('[data-remove-row]').forEach(btn => {
      btn.addEventListener('click', () => {
        const index = Number(btn.dataset.removeRow);
        const list = this.clone(this.get(path, []));
        list.splice(index, 1);
        this.set(path, list);
        this.renderRepeatable(containerId, path, fields);
        this.markDirty();
      });
    });
    wrap.querySelectorAll('[data-field]').forEach(input => {
      input.addEventListener('input', () => {
        const row = input.closest('.repeatable-row');
        const index = Number(row.dataset.index);
        const list = this.clone(this.get(path, []));
        if (!list[index]) return;
        const key = input.dataset.field;
        list[index][key] = input.type === 'number' ? Number(input.value) : input.value;
        this.set(path, list);
        this.markDirty();
      });
    });
  },

  bindAddButtons() {
    document.querySelectorAll('[data-add]').forEach(btn => {
      btn.addEventListener('click', () => {
        const path = btn.dataset.add;
        const list = this.clone(this.get(path, []));
        const templates = {
          'about.cards': { icon: '🌿', title: 'Новое преимущество', desc: 'Описание' },
          stats: { value: 100, suffix: '', label: 'Новый показатель' },
          timeline: { year: '2026', title: 'Событие', desc: 'Описание события' },
          quality: { title: 'Новый стандарт', desc: 'Описание' },
          advantages: { title: 'Новое преимущество', desc: 'Описание' }
        };
        list.push(this.clone(templates[path] || {}));
        this.set(path, list);
        const map = {
          'about.cards': ['about-cards-editor', [{ key: 'icon', label: 'Иконка (эмодзи)', type: 'text' }, { key: 'title', label: 'Заголовок', type: 'text' }, { key: 'desc', label: 'Описание', type: 'textarea' }]],
          stats: ['stats-editor', [{ key: 'value', label: 'Значение', type: 'number' }, { key: 'suffix', label: 'Суффикс (%)', type: 'text' }, { key: 'label', label: 'Подпись', type: 'text' }]],
          timeline: ['timeline-editor', [{ key: 'year', label: 'Год', type: 'text' }, { key: 'title', label: 'Заголовок', type: 'text' }, { key: 'desc', label: 'Описание', type: 'textarea' }]],
          quality: ['quality-editor', [{ key: 'title', label: 'Заголовок', type: 'text' }, { key: 'desc', label: 'Описание', type: 'textarea' }]],
          advantages: ['advantages-editor', [{ key: 'title', label: 'Заголовок', type: 'text' }, { key: 'desc', label: 'Описание', type: 'textarea' }]]
        };
        const target = map[path];
        if (target) this.renderRepeatable(target[0], path, target[1]);
        this.markDirty();
      });
    });
  },

  renderAppearance(settings = this.get('appearance', {})) {
    const form = document.getElementById('appearance-form');
    if (!form) return;
    for (const [key, fallback] of Object.entries(APPEARANCE_DEFAULTS)) {
      if (form.elements[key]) form.elements[key].value = settings[key] || fallback;
    }
    const blockIds = Object.keys(APPEARANCE_BLOCKS);
    const order = Array.isArray(settings.sections) ? settings.sections.filter(id => blockIds.includes(id)) : [];
    const hidden = Array.isArray(settings.hiddenSections) ? settings.hiddenSections : ['stats'];
    this.renderAppearanceOrder([...new Set([...order, ...blockIds])], hidden);
    this.previewAppearance();
  },

  renderAppearanceOrder(order, hidden) {
    const list = document.getElementById('appearance-order');
    if (!list) return;
    list.innerHTML = order.map((id, index) => {
      const label = APPEARANCE_BLOCKS[id];
      const move = (delta, name, path, disabled) =>
        '<button type="button" class="appearance-move" data-move-section="' + delta +
        '" aria-label="' + name + ': ' + label + '" title="' + name + '" ' + (disabled ? 'disabled' : '') +
        '><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg></button>';
      return '<li data-block="' + id + '"><label><input type="checkbox" ' + (hidden.includes(id) ? '' : 'checked') +
        '> <span>' + label + '</span></label><div class="appearance-order-actions">' +
        move(-1, 'Выше', 'm18 15-6-6-6 6', index === 0) +
        move(1, 'Ниже', 'm6 9 6 6 6-6', index === order.length - 1) + '</div></li>';
    }).join('');
  },

  readAppearance() {
    const form = document.getElementById('appearance-form');
    if (!form) return null;
    const values = Object.fromEntries(Object.entries(APPEARANCE_DEFAULTS)
      .map(([key, fallback]) => [key, form.elements[key]?.value || fallback]));
    const rows = Array.from(form.querySelectorAll('[data-block]'));
    values.sections = rows.map(row => row.dataset.block);
    values.hiddenSections = rows.filter(row => !row.querySelector('input').checked).map(row => row.dataset.block);
    return values;
  },

  previewAppearance() {
    const sample = document.getElementById('appearance-sample');
    const values = this.readAppearance();
    if (!sample || !values) return;
    const light = (hex) => hex.slice(1).match(/../g).map(x => {
      const c = parseInt(x, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    for (const key of ['paper', 'ink', 'accent']) {
      sample.style.setProperty?.('--sample-' + key, values[key]);
      const output = document.querySelector('[data-color-value="' + key + '"]');
      if (output) output.textContent = values[key];
    }
    const bg = light(values.paper);
    const fg = light(values.ink);
    const contrast = (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
    const note = document.getElementById('appearance-contrast');
    if (note) {
      note.textContent = contrast < 4.5 ? 'Текст и фон сливаются. Выберите более контрастные цвета.' : '';
      note.hidden = contrast >= 4.5;
    }
    sample.style.setProperty?.('--sample-on-accent', light(values.accent) > 0.179 ? 'var(--sample-black)' : 'var(--sample-white)');
    sample.setAttribute('data-type', values.typography);
    sample.setAttribute('data-corners', values.corners);
    sample.setAttribute('data-align', values.heroAlign);
    sample.setAttribute('data-density', values.density);
    const name = sample.querySelector('[data-sample-brand]');
    if (name) name.textContent = this.get('brand.name', 'BRAND');
  },

  bindAppearance() {
    const form = document.getElementById('appearance-form');
    if (!form) return;
    form.addEventListener('submit', e => e.preventDefault());
    form.addEventListener('input', () => this.previewAppearance());
    form.addEventListener('change', () => this.previewAppearance());
    form.addEventListener('click', e => {
      const button = e.target.closest('[data-move-section]');
      if (!button) return;
      const values = this.readAppearance();
      const id = button.closest('[data-block]').dataset.block;
      const index = values.sections.indexOf(id);
      const target = index + Number(button.dataset.moveSection);
      if (index < 0 || target < 0 || target >= values.sections.length) return;
      [values.sections[index], values.sections[target]] = [values.sections[target], values.sections[index]];
      this.renderAppearanceOrder(values.sections, values.hiddenSections);
      const row = form.querySelector('[data-block="' + id + '"]');
      const moved = row?.querySelector('button[data-move-section="' + button.dataset.moveSection + '"]');
      const other = row?.querySelector('button:not([disabled])');
      (moved && !moved.disabled ? moved : other)?.focus();
      this.markDirty();
    });
    const reset = document.getElementById('appearance-reset');
    if (reset) reset.addEventListener('click', () => {
      this.renderAppearance({});
      this.markDirty();
    });
  },

  renderSettings() {
    const form = document.getElementById('settings-form');
    if (!form) return;
    const c = this.state.content;
    const values = {
      brandName: (c.brand || {}).name || '',
      brandMark: (c.brand || {}).logoMark || '',
      email: (c.brand || {}).email || '',
      phone: (c.brand || {}).phone || '',
      address: (c.brand || {}).address || '',
      hours: (c.brand || {}).hours || '',
      description: (c.brand || {}).description || '',
      copyright: (c.brand || {}).copyright || '',
      linkOzon: (c.links || {}).ozon || '',
      linkWb: (c.links || {}).wildberries || '',
      linkYm: (c.links || {}).yandex || '',
      linkVk: (c.links || {}).vk || '',
      linkTg: (c.links || {}).tg || '',
      linkWa: (c.links || {}).wa || '',
      mapLat: (c.map || {}).lat != null ? c.map.lat : 55.745,
      mapLng: (c.map || {}).lng != null ? c.map.lng : 37.5875,
      mapZoom: (c.map || {}).zoom != null ? c.map.zoom : 15
    };
    Object.keys(values).forEach(name => {
      const field = form.elements[name];
      if (field) field.value = values[name];
    });
  },

  renderMessages() {
    const wrap = document.getElementById('messages-list');
    if (!wrap) return;
    const messages = this.state.messages || [];
    wrap.innerHTML = messages.length ? messages.map(m =>
      '<article class="message-card ' + (m.read ? 'is-read' : '') + '">' +
      '<header><strong>' + this.esc(m.name) + '</strong> <a href="mailto:' + this.esc(m.email) + '">' + this.esc(m.email) + '</a>' +
      '<time>' + this.esc(this.formatDate(m.createdAt)) + '</time></header>' +
      '<p>' + this.esc(m.message).replace(/\n/g, '<br>') + '</p>' +
      '<div class="row-actions">' +
      '<button class="btn btn-small" data-toggle-message="' + m.id + '" data-read="' + (m.read ? '0' : '1') + '">' + (m.read ? 'Отметить непрочитанным' : 'Отметить прочитанным') + '</button>' +
      '<button class="btn btn-small btn-danger" data-delete-message="' + m.id + '">Удалить</button>' +
      '</div></article>'
    ).join('') : '<p class="admin-muted">Сообщений пока нет.</p>';
    wrap.querySelectorAll('[data-toggle-message]').forEach(btn => btn.addEventListener('click', () => this.toggleMessage(btn.dataset.toggleMessage, btn.dataset.read === '1')));
    wrap.querySelectorAll('[data-delete-message]').forEach(btn => btn.addEventListener('click', () => this.deleteMessage(btn.dataset.deleteMessage)));
  },

  async loadMessages() {
    try {
      const payload = await this.api('/api/admin/messages');
      this.state.messages = payload.messages || [];
      const badge = document.getElementById('messages-badge');
      const unread = this.state.messages.filter(m => !m.read).length;
      if (badge) { badge.textContent = unread; badge.hidden = unread === 0; }
      const stat = document.getElementById('stat-messages');
      if (stat) stat.textContent = unread;
      const na = document.querySelector('.admin-nav a[data-section="messages"]');
      if (na) na.classList.toggle('has-unread', unread > 0);
      this.renderMessages();
    } catch (err) {
      if (err.status !== 401) console.error('[admin] messages', err);
    }
  },

  async toggleMessage(id, read) {
    try {
      await this.api('/api/admin/messages/' + id, { method: 'PATCH', body: { read } });
      await this.loadMessages();
      this.toast(read ? 'Сообщение отмечено прочитанным' : 'Сообщение отмечено непрочитанным');
    } catch (err) { this.errorToast(err); }
  },

  async deleteMessage(id) {
    if (!confirm('Удалить сообщение?')) return;
    try {
      await this.api('/api/admin/messages/' + id, { method: 'DELETE' });
      await this.loadMessages();
      this.toast('Сообщение удалено');
    } catch (err) { this.errorToast(err); }
  },

  /* ---------- сбор данных из форм перед сохранением ---------- */
  syncFormsToState() {
    const readForm = (formId, basePath, fields) => {
      const form = document.getElementById(formId);
      if (!form) return;
      fields.forEach(name => {
        const el = form.elements[name];
        if (!el) return;
        this.set(basePath + '.' + name, el.value);
      });
    };
    readForm('hero-form', 'hero', ['kicker', 'titleBefore', 'titleHighlight', 'titleAfter', 'text', 'badgeTitle', 'badgeSubtitle',
      'primaryLabel', 'primaryHref', 'secondaryLabel', 'secondaryHref', 'image', 'imageAlt']);
    readForm('about-form', 'about', ['kicker', 'title', 'text', 'image', 'imageAlt']);
    readForm('history-form', 'history', ['title', 'lead', 'image', 'imageAlt']);
    readForm('quality-form', 'qualitySection', ['kicker', 'title', 'subtitle']);
    readForm('advantages-form', 'advantagesSection', ['kicker', 'title', 'subtitle']);
    document.querySelectorAll('#sections-editor [data-bind]').forEach(el => this.set(el.dataset.bind, el.value));
    this.syncSettingsForm();
    const appearance = this.readAppearance();
    if (appearance) this.state.content.appearance = appearance;
  },

  syncSettingsForm() {
    const form = document.getElementById('settings-form');
    if (!form) return;
    if (!this.state.content) {
      this.toast('Данные ещё не загружены из БД. Подождите секунду и повторите.', 'error');
      throw new Error('CONTENT_NOT_LOADED');
    }
    const val = (name) => { const el = form.elements[name]; return el ? el.value : ''; };
    const num = (name, fallback) => { const n = Number(val(name)); return Number.isFinite(n) ? n : fallback; };
    this.set('brand.name', val('brandName').trim() || 'BRAND');
    this.set('brand.logoMark', val('brandMark').trim().slice(0, 3) || 'B');
    this.set('brand.email', val('email').trim());
    this.set('brand.phone', val('phone').trim());
    this.set('brand.address', val('address').trim());
    this.set('brand.hours', val('hours').trim());
    this.set('brand.description', val('description').trim());
    this.set('brand.copyright', val('copyright').trim() || '© {year} {brand}. Все права защищены.');
    this.set('links.ozon', val('linkOzon').trim());
    this.set('links.wildberries', val('linkWb').trim());
    this.set('links.yandex', val('linkYm').trim());
    this.set('links.vk', val('linkVk').trim());
    this.set('links.tg', val('linkTg').trim());
    this.set('links.wa', val('linkWa').trim());
    this.set('map.lat', num('mapLat', 55.745));
    this.set('map.lng', num('mapLng', 37.5875));
    this.set('map.zoom', Math.round(num('mapZoom', 15)));
  },

  /* ---------- модалки ---------- */
  bindModals() {
    document.querySelectorAll('[data-close]').forEach(el => {
      el.addEventListener('click', () => this.closeModal(el.dataset.close));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') document.querySelectorAll('.modal.is-open').forEach(m => m.classList.remove('is-open'));
    });
    document.querySelectorAll('[data-modal-form]').forEach(form => {
      form.addEventListener('submit', (e) => this.handleModalSubmit(e, form));
    });
    document.querySelectorAll('.modal').forEach(modal => {
      modal.addEventListener('mousedown', (e) => {
        if (e.target === modal) this.closeModal(modal.id);
      });
    });
  },

  openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add('is-open');
    modal.style.display = 'block';
    // Фокус ставим только если пользователь ещё не начал ввод в этой модалке.
    if (!modal.dataset.focused) {
      const first = modal.querySelector('[name="name"], [name="title"], input, textarea, select');
      if (first) {
        modal.dataset.focused = '1';
        setTimeout(() => {
          if (modal.classList.contains('is-open') && document.activeElement === document.body) first.focus();
        }, 60);
      }
    }
  },

  closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.style.display = 'none';
    delete modal.dataset.focused;
  },

  fillModalForm(form, values) {
    Array.from(form.elements).forEach(el => {
      if (!el.name) return;
      if (el.type === 'checkbox') el.checked = Boolean(values[el.name]);
      else el.value = values[el.name] == null ? '' : values[el.name];
    });
    form.querySelectorAll('[data-preview]').forEach(img => {
      const value = form.elements['image'] ? form.elements['image'].value : '';
      img.setAttribute('src', value || '');
      img.style.display = value ? '' : 'none';
    });
  },

  readModalForm(form) {
    const out = {};
    Array.from(form.elements).forEach(el => {
      if (!el.name) return;
      if (el.type === 'checkbox') out[el.name] = el.checked;
      else out[el.name] = el.value;
    });
    return out;
  },

  handleModalSubmit(e, form) {
    e.preventDefault();
    const kind = form.dataset.modalForm;
    const data = this.readModalForm(form);
    if (kind === 'product') this.submitProduct(data, form);
    if (kind === 'line') this.submitLine(data, form);
    if (kind === 'recipe') this.submitRecipe(data, form);
    if (kind === 'news') this.submitNews(data, form);
    if (kind === 'page') this.submitPage(data, form);
  },

  /* ---------- продукты ---------- */
  openProduct(existing) {
    if (!this.state.content) return;
    const form = document.getElementById('product-form');
    const c = this.state.content;
    const lines = c.productsLines || [];
    const select = form.elements['lineId'];
    select.innerHTML = lines.map(l => '<option value="' + this.esc(l.id) + '">' + this.esc(l.title) + '</option>').join('');
    const recipeSelect = form.elements['recipeId'];
    recipeSelect.innerHTML = '<option value="">Нет рецепта</option>' + (c.recipes || []).map(r =>
      '<option value="' + this.esc(r.id) + '">' + this.esc(r.title) + '</option>').join('');

    if (existing && existing.productId) {
      const line = lines.find(l => l.id === existing.lineId);
      const product = line && (line.products || []).find(p => p.id === existing.productId);
      if (!product) return;
      form.dataset.originalLineId = existing.lineId;
      form.dataset.productId = existing.productId;
      this.fillModalForm(form, {
        name: product.name, lineId: existing.lineId, weight: product.weight, price: product.price,
        desc: product.desc, features: (product.features || []).join(', '), recipeId: product.recipeId || '',
        image: product.image || '', isNew: product.isNew === true, featured: product.featured !== false,
        published: product.published !== false
      });
      document.getElementById('product-modal-title').textContent = 'Редактировать продукт';
    } else {
      delete form.dataset.originalLineId;
      delete form.dataset.productId;
      this.fillModalForm(form, {
        name: '', lineId: lines[0] ? lines[0].id : '', weight: '150 г', price: '89 ₽', desc: '',
        features: '', recipeId: '', image: '', isNew: false, featured: true, published: true
      });
      document.getElementById('product-modal-title').textContent = 'Добавить продукт';
    }
    const preview = document.getElementById('modal-product-preview');
    preview.style.display = form.elements.image.value ? '' : 'none';
    this.openModal('product-modal');
  },

  submitProduct(data, form) {
    if (!data.name.trim()) { this.toast('Укажите название продукта', 'error'); return; }
    if (!data.lineId) { this.toast('Выберите линейку', 'error'); return; }
    const targetLine = (this.state.content.productsLines || []).find(l => l.id === data.lineId);
    if (!targetLine) { this.toast('Линейка не найдена', 'error'); return; }
    const pid = form.dataset.productId || this.uid('p');
    const originalLineId = form.dataset.originalLineId;
    const product = {
      id: pid,
      name: data.name.trim(),
      weight: data.weight.trim(),
      price: data.price.trim(),
      desc: data.desc.trim(),
      features: this.splitList(data.features),
      recipeId: data.recipeId || null,
      image: data.image.trim(),
      isNew: Boolean(data.isNew),
      featured: Boolean(data.featured),
      published: Boolean(data.published)
    };
    // если перенесли в другую линейку — убираем из старой
    if (originalLineId && originalLineId !== data.lineId) {
      const oldLine = (this.state.content.productsLines || []).find(l => l.id === originalLineId);
      if (oldLine) oldLine.products = (oldLine.products || []).filter(p => p.id !== pid);
    }
    targetLine.products = targetLine.products || [];
    const idx = targetLine.products.findIndex(p => p.id === pid);
    if (idx >= 0) targetLine.products[idx] = product; else targetLine.products.push(product);

    this.closeModal('product-modal');
    this.markDirty();
    this.renderAll();
    this.saveAll();
  },

  deleteProduct(lineId, productId) {
    const line = (this.state.content.productsLines || []).find(l => l.id === lineId);
    const product = line && (line.products || []).find(p => p.id === productId);
    if (!product) return;
    if (!confirm('Удалить продукт «' + product.name + '»?')) return;
    line.products = (line.products || []).filter(p => p.id !== productId);
    this.markDirty();
    this.renderAll();
    this.saveAll();
  },

  /* ---------- линейки ---------- */
  openLine(lineId) {
    const form = document.getElementById('line-form');
    const lines = this.state.content.productsLines || [];
    if (lineId) {
      const line = lines.find(l => l.id === lineId);
      if (!line) return;
      form.dataset.lineId = lineId;
      this.fillModalForm(form, {
        title: line.title, subtitle: line.subtitle || '', filterLabel: line.filterLabel || '',
        image: line.image || '', published: line.published !== false
      });
      document.getElementById('line-modal-title').textContent = 'Редактировать линейку';
    } else {
      delete form.dataset.lineId;
      this.fillModalForm(form, { title: '', subtitle: '', filterLabel: '', image: '', published: true });
      document.getElementById('line-modal-title').textContent = 'Добавить линейку';
    }
    const preview = document.getElementById('modal-line-preview');
    preview.style.display = form.elements.image.value ? '' : 'none';
    this.openModal('line-modal');
  },

  submitLine(data, form) {
    if (!data.title.trim()) { this.toast('Укажите название линейки', 'error'); return; }
    const lineId = form.dataset.lineId || this.uid('line');
    const lines = this.state.content.productsLines || (this.state.content.productsLines = []);
    let line = lines.find(l => l.id === lineId);
    if (!line) {
      line = { id: lineId, products: [] };
      lines.push(line);
    }
    line.title = data.title.trim();
    line.subtitle = String(data.subtitle || '').trim();
    line.filterLabel = String(data.filterLabel || '').trim() || line.title;
    line.image = String(data.image || '').trim();
    line.published = Boolean(data.published);
    this.closeModal('line-modal');
    this.markDirty();
    this.renderAll();
    this.saveAll();
  },

  deleteLine(lineId) {
    const line = (this.state.content.productsLines || []).find(l => l.id === lineId);
    if (!line) return;
    if (!confirm('Удалить линейку «' + line.title + '» и все её продукты?')) return;
    this.state.content.productsLines = (this.state.content.productsLines || []).filter(l => l.id !== lineId);
    this.markDirty();
    this.renderAll();
    this.saveAll();
  },

  /* ---------- рецепты ---------- */
  openRecipe(recipeId) {
    const form = document.getElementById('recipe-form');
    if (recipeId) {
      const recipe = (this.state.content.recipes || []).find(r => r.id === recipeId);
      if (!recipe) return;
      form.dataset.recipeId = recipeId;
      this.fillModalForm(form, {
        title: recipe.title, time: recipe.time, difficulty: recipe.difficulty, desc: recipe.desc,
        products: (recipe.products || []).join(', '), story: recipe.story || '', video: recipe.video || '',
        ingredients: (recipe.ingredients || []).join(', '), image: recipe.image || '', published: recipe.published !== false
      });
      document.getElementById('recipe-modal-title').textContent = 'Редактировать рецепт';
    } else {
      delete form.dataset.recipeId;
      this.fillModalForm(form, {
        title: '', time: '10 мин', difficulty: 'Лёгко', desc: '', products: '', story: '', video: '',
        ingredients: '', image: '', published: true
      });
      document.getElementById('recipe-modal-title').textContent = 'Добавить рецепт';
    }
    const preview = document.getElementById('modal-recipe-preview');
    preview.style.display = form.elements.image.value ? '' : 'none';
    this.openModal('recipe-modal');
  },

  submitRecipe(data, form) {
    if (!data.title.trim()) { this.toast('Укажите название рецепта', 'error'); return; }
    const rid = form.dataset.recipeId || this.uid('r');
    const recipe = {
      id: rid,
      title: data.title.trim(),
      time: data.time.trim(),
      difficulty: data.difficulty,
      desc: data.desc.trim(),
      products: this.splitList(data.products),
      story: data.story.trim(),
      video: data.video.trim(),
      ingredients: this.splitList(data.ingredients),
      image: data.image.trim(),
      published: Boolean(data.published)
    };
    const list = this.state.content.recipes || (this.state.content.recipes = []);
    const idx = list.findIndex(r => r.id === rid);
    if (idx >= 0) list[idx] = recipe; else list.push(recipe);
    this.closeModal('recipe-modal');
    this.markDirty();
    this.renderAll();
    this.saveAll();
  },

  deleteRecipe(recipeId) {
    const recipe = (this.state.content.recipes || []).find(r => r.id === recipeId);
    if (!recipe) return;
    if (!confirm('Удалить рецепт «' + recipe.title + '»?')) return;
    this.state.content.recipes = (this.state.content.recipes || []).filter(r => r.id !== recipeId);
    // очищаем ссылки на рецепт у продуктов, чтобы не было "битых" связей
    (this.state.content.productsLines || []).forEach(line => {
      (line.products || []).forEach(p => { if (p.recipeId === recipeId) p.recipeId = null; });
    });
    this.markDirty();
    this.renderAll();
    this.saveAll();
  },

  /* ---------- новости ---------- */
  openNews(newsId) {
    const form = document.getElementById('news-form');
    if (newsId) {
      const item = (this.state.content.news || []).find(n => n.id === newsId);
      if (!item) return;
      form.dataset.newsId = newsId;
      this.fillModalForm(form, { title: item.title, date: item.date, desc: item.desc, fullText: item.fullText || '', image: item.image || '', published: item.published !== false });
      document.getElementById('news-modal-title').textContent = 'Редактировать новость';
    } else {
      delete form.dataset.newsId;
      this.fillModalForm(form, { title: '', date: '', desc: '', fullText: '', image: '', published: true });
      document.getElementById('news-modal-title').textContent = 'Добавить новость';
    }
    const preview = document.getElementById('modal-news-preview');
    preview.style.display = form.elements.image.value ? '' : 'none';
    this.openModal('news-modal');
  },

  submitNews(data, form) {
    if (!data.title.trim()) { this.toast('Укажите заголовок новости', 'error'); return; }
    const nid = form.dataset.newsId || this.uid('n');
    const news = {
      id: nid,
      title: data.title.trim(),
      date: data.date.trim(),
      desc: data.desc.trim(),
      fullText: data.fullText.trim(),
      image: data.image.trim(),
      published: Boolean(data.published)
    };
    const list = this.state.content.news || (this.state.content.news = []);
    const idx = list.findIndex(n => n.id === nid);
    if (idx >= 0) list[idx] = news; else list.push(news);
    this.closeModal('news-modal');
    this.markDirty();
    this.renderAll();
    this.saveAll();
  },

  deleteNews(newsId) {
    const item = (this.state.content.news || []).find(n => n.id === newsId);
    if (!item) return;
    if (!confirm('Удалить новость «' + item.title + '»?')) return;
    this.state.content.news = (this.state.content.news || []).filter(n => n.id !== newsId);
    this.markDirty();
    this.renderAll();
    this.saveAll();
  },

  /* ---------- страницы ---------- */
  openPage(pageId) {
    const form = document.getElementById('page-form');
    const pages = this.state.content.pages || [];
    if (pageId) {
      const page = pages.find(p => p.id === pageId);
      if (!page) return;
      form.dataset.pageId = pageId;
      this.fillModalForm(form, {
        title: page.title, navLabel: page.navLabel, path: page.path, heading: page.heading, subtitle: page.subtitle,
        metaTitle: page.metaTitle, metaDescription: page.metaDescription, body: page.body || '',
        image: page.image || '', imageAlt: page.imageAlt || '', sort: page.sort,
        inNav: Boolean(page.inNav), published: page.status === 'published'
      });
      document.getElementById('page-modal-title').textContent = 'Изменить страницу';
      form.elements.path.disabled = ['home', 'products', 'about', 'recipes', 'contacts', 'product-detail', 'recipe-detail'].includes(page.id);
    } else {
      delete form.dataset.pageId;
      this.fillModalForm(form, {
        title: '', navLabel: '', path: '', heading: '', subtitle: '', metaTitle: '', metaDescription: '',
        body: '', image: '', imageAlt: '', sort: pages.length + 1, inNav: true, published: true
      });
      document.getElementById('page-modal-title').textContent = 'Новая страница';
      form.elements.path.disabled = false;
    }
    const preview = document.getElementById('modal-page-preview');
    preview.style.display = form.elements.image.value ? '' : 'none';
    this.openModal('page-modal');
  },

  submitPage(data, form) {
    if (!data.title.trim()) { this.toast('Укажите название страницы', 'error'); return; }
    const pageId = form.dataset.pageId;
    const pages = this.state.content.pages || (this.state.content.pages = []);
    let pagePath = data.path.trim();
    if (!pageId) {
      const slug = this.slug(data.title);
      if (!pagePath) pagePath = 'page.html?slug=' + slug;
      if (!/^[A-Za-z0-9_.-]+\.html(#[A-Za-z0-9_-]+)?$/.test(pagePath) && !/^page\.html\?slug=[A-Za-z0-9_-]{1,64}$/.test(pagePath)) {
        this.toast('Путь должен быть вида about.html, page.html?slug=promo или index.html#section', 'error');
        return;
      }
    }
    const payload = {
      id: pageId || this.uid('page'),
      path: pagePath,
      title: data.title.trim(),
      navLabel: data.navLabel.trim() || data.title.trim(),
      heading: data.heading.trim(),
      subtitle: data.subtitle.trim(),
      metaTitle: data.metaTitle.trim(),
      metaDescription: data.metaDescription.trim(),
      body: data.body.trim(),
      image: data.image.trim(),
      imageAlt: data.imageAlt.trim(),
      status: data.published ? 'published' : 'draft',
      inNav: Boolean(data.inNav),
      sort: Number(data.sort) || pages.length + 1
    };
    if (pageId) {
      const idx = pages.findIndex(p => p.id === pageId);
      if (idx >= 0) pages[idx] = payload;
    } else {
      pages.push(payload);
    }
    form.elements.path.disabled = false;
    this.closeModal('page-modal');
    this.markDirty();
    this.renderAll();
    this.saveAll();
  },

  deletePage(pageId) {
    const page = (this.state.content.pages || []).find(p => p.id === pageId);
    if (!page) return;
    if (!confirm('Удалить страницу «' + page.title + '» из меню?')) return;
    this.state.content.pages = (this.state.content.pages || []).filter(p => p.id !== pageId);
    this.markDirty();
    this.renderAll();
    this.saveAll();
  },

  /* ---------- привязка форм и черновики ---------- */
  bindForms() {
    document.querySelectorAll('.admin-form[data-form]').forEach(form => {
      form.addEventListener('input', () => this.markDirty());
      form.addEventListener('change', () => this.markDirty());
    });
    this.bindAddButtons();
  },

  bindDirtyTracking() {
    document.addEventListener('input', (e) => {
      if (e.target.closest('[data-modal-form]')) return;
      if (e.target.closest('.admin-form')) this.markDirty();
    });
  },

  bindGlobalButtons() {
    // Всё основное уже привязано в init(); здесь оставлено для будущих действий.
  },

  /* ---------- загрузка изображений ---------- */
  bindUploads() {
    document.querySelectorAll('input[type=file][data-upload-target]').forEach(input => {
      if (input.dataset.bound === '1') return;
      input.dataset.bound = '1';
      input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        if (!file) return;
        if (file.size > 4 * 1024 * 1024) { this.toast('Файл больше 4 МБ', 'error'); input.value = ''; return; }
        const target = input.dataset.uploadTarget;
        const fd = new FormData();
        fd.append('file', file);
        input.closest('.upload-btn').classList.add('is-uploading');
        try {
          const payload = await this.api('/api/admin/upload', { method: 'POST', body: fd });
          const url = payload.url;
          const form = input.closest('form');
          if (target.startsWith('modal-')) {
            const imageInput = form.elements['image'];
            if (imageInput) imageInput.value = url;
            const preview = form.querySelector('.image-preview');
            if (preview) { preview.setAttribute('src', url); preview.style.display = ''; }
          } else {
            const field = form.querySelector('[data-bind="' + target + '"]') || form.querySelector('[name="image"]');
            if (field) field.value = url;
            const preview = form.querySelector('[data-preview="' + target + '"]');
            if (preview) { preview.src = url; preview.style.display = ''; }
            if (!form.querySelector('[data-bind="' + target + '"]') && form.elements.image) form.elements.image.value = url;
          }
          this.markDirty();
          this.toast('Изображение загружено');
        } catch (err) {
          this.errorToast(err);
        } finally {
          input.closest('.upload-btn').classList.remove('is-uploading');
          input.value = '';
        }
      });
    });
    document.querySelectorAll('.image-row input[type=text]').forEach(input => {
      if (input.dataset.previewBound === '1') return;
      input.dataset.previewBound = '1';
      input.addEventListener('input', () => {
        const wrap = input.closest('.image-field');
        const preview = wrap && wrap.querySelector('.image-preview');
        if (preview) { preview.setAttribute('src', input.value); preview.style.display = input.value ? '' : 'none'; }
      });
    });
  }
};

document.addEventListener('DOMContentLoaded', () => admin.init());
