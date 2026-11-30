/* =========================================
   FOOD BRAND — DATA SOURCE
   Единственный источник данных — API сервера (SQLite).
   localStorage больше не является хранилищем контента:
   сайт и админка читают одну и ту же запись из БД.
   ========================================= */
(function () {
  const API_URL = '/api/content';

  let cache = null;
  let pending = null;
  let lastError = null;

  function normalizeLegacy(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.schemaVersion === 2) return raw;
    // Поддержка старого site-data.json (schemaVersion 1) для аварийного режима.
    const recipeDetails = raw.recipeDetails || {};
    return {
      schemaVersion: 2,
      brand: raw.brand || {},
      links: raw.links || {},
      map: { lat: 55.745, lng: 37.5875, zoom: 15 },
      pages: [],
      hero: {},
      stats: [],
      about: { cards: [] },
      sections: {},
      productsLines: (raw.productsLines || []).map(line => ({
        ...line,
        filterLabel: line.title || '',
        published: true,
        products: (line.products || []).map(p => ({ ...p, featured: true, isNew: false, published: true }))
      })),
      recipes: (raw.recipes || []).map(r => {
        const d = recipeDetails[r.id] || {};
        return { ...r, story: d.story || '', video: d.video || '', ingredients: d.ingredients || [], published: true };
      }),
      news: (raw.news || []).map(n => ({ ...n, fullText: '', published: true })),
      history: {},
      timeline: raw.timeline || [],
      qualitySection: {},
      quality: raw.quality || [],
      advantagesSection: {},
      advantages: raw.advantages || []
    };
  }

  async function fetchFresh() {
    const res = await fetch(API_URL + '?t=' + Date.now(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'same-origin'
    });
    if (!res.ok) throw new Error('API вернул ' + res.status);
    const payload = await res.json();
    if (!payload || !payload.content) throw new Error('Пустой ответ API');
    return { content: payload.content, revision: payload.revision, updatedAt: payload.updatedAt, source: 'api' };
  }

  async function fetchFallback() {
    try {
      const res = await fetch('js/site-data.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('fallback ' + res.status);
      const raw = await res.json();
      return { content: normalizeLegacy(raw), revision: 0, updatedAt: null, source: 'json' };
    } catch (err) {
      return { content: null, revision: 0, updatedAt: null, source: 'none', error: err };
    }
  }

  function syncLegacySnapshot() {
    // Держим window.APP_DATA в актуальном состоянии для синхронных обращений.
    if (cache && cache.content) window.__BRAND_CONTENT__ = cache.content;
  }

  const store = {
    get content() { return cache ? cache.content : null; },
    get data() { return cache ? cache.content : null; },
    get revision() { return cache ? cache.revision : 0; },
    get source() { return cache ? cache.source : 'none'; },
    get error() { return lastError; },

    async load({ force = false } = {}) {
      if (cache && !force) return cache;
      if (pending) return pending;
      pending = (async () => {
        try {
          const result = await fetchFresh();
          cache = result;
          lastError = null;
          syncLegacySnapshot();
        } catch (err) {
          lastError = err;
          if (cache) return cache; // не затираем последние данные при временном сбое
          const fallback = await fetchFallback();
          cache = fallback;
          syncLegacySnapshot();
          if (fallback.source === 'json') {
            console.warn('[data] API недоступен, показан резервный js/site-data.json:', err.message);
          }
        }
        return cache;
      })();
      try {
        return await pending;
      } finally {
        pending = null;
      }
    },

    /** Принудительное обновление данных без перезагрузки страницы. */
    async refresh() {
      const result = await this.load({ force: true });
      syncLegacySnapshot();
      return result;
    },

    subscribe(callback) {
      window.addEventListener('brand:content-updated', () => callback(this.data, this.revision));
    }
  };

  window.BrandStore = store;
  // Совместимость с прежним именем; значения актуальны после BrandStore.load().
  window.APP_DATA = {
    get brand() { return (cache && cache.content && cache.content.brand) || {}; },
    get links() { return (cache && cache.content && cache.content.links) || {}; },
    get productsLines() { return (cache && cache.content && cache.content.productsLines) || []; },
    get recipes() { return (cache && cache.content && cache.content.recipes) || []; },
    get news() { return (cache && cache.content && cache.content.news) || []; },
    get timeline() { return (cache && cache.content && cache.content.timeline) || []; },
    get quality() { return (cache && cache.content && cache.content.quality) || []; },
    get advantages() { return (cache && cache.content && cache.content.advantages) || []; }
  };
  // Обновление контента в других вкладках/окнах мгновенно.
  window.addEventListener('storage', (event) => {
    if (event.key === 'brand_site_data') {
      // старый ключ localStorage больше не источник истины — просто сбрасываем кэш
      cache = null;
      window.BrandStore.refresh().then(() => window.dispatchEvent(new CustomEvent('brand:content-updated')));
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && cache && cache.source === 'api') {
      window.BrandStore.refresh().then(() => window.dispatchEvent(new CustomEvent('brand:content-updated')));
    }
  });
})();
