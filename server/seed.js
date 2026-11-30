import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONTENT } from './default-content.js';
import { openDatabase, isSeeded, writeContent, getMeta } from './db.js';
import { validateContent } from './validate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DB_PATH = process.env.DB_PATH || path.join(ROOT, 'data', 'site.db');

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Переносит контент старого формата (js/site-data.json, schemaVersion 1)
 * в новую схему, не теряя отредактированные данные.
 */
export function migrateLegacy(raw) {
  const base = clone(DEFAULT_CONTENT);
  if (!raw || typeof raw !== 'object') return base;

  if (raw.brand) base.brand = { ...base.brand, ...raw.brand };
  if (raw.links) base.links = { ...base.links, ...raw.links };

  if (Array.isArray(raw.productsLines) && raw.productsLines.length) {
    base.productsLines = raw.productsLines.map((line, li) => ({
      id: line.id || 'line-' + (li + 1),
      title: line.title || 'Линейка',
      subtitle: line.subtitle || '',
      filterLabel: line.title || 'Линейка',
      image: line.image || 'assets/img/line-placeholder.svg',
      published: line.published !== false,
      products: (line.products || []).map((p, pi) => ({
        id: p.id || 'p-' + Date.now() + '-' + pi,
        name: p.name || 'Продукт',
        weight: p.weight || '',
        price: p.price || '',
        desc: p.desc || '',
        features: Array.isArray(p.features) ? p.features : [],
        recipeId: p.recipeId || null,
        image: p.image || 'assets/img/product-' + (p.id || '') + '.svg',
        isNew: p.isNew === true,
        featured: p.featured !== undefined ? p.featured === true : pi < 2,
        published: p.published !== false
      }))
    }));
  }

  if (Array.isArray(raw.recipes) && raw.recipes.length) {
    base.recipes = raw.recipes.map((r, i) => {
      const detail = (raw.recipeDetails || {})[r.id] || {};
      return {
        id: r.id || 'r-' + (i + 1),
        title: r.title || 'Рецепт',
        image: r.image || 'assets/img/recipe-placeholder.svg',
        time: r.time || '',
        difficulty: r.difficulty || '',
        desc: r.desc || '',
        products: Array.isArray(r.products) ? r.products : [],
        story: detail.story || r.story || '',
        video: detail.video || r.video || '',
        ingredients: Array.isArray(detail.ingredients) ? detail.ingredients : (Array.isArray(r.ingredients) ? r.ingredients : []),
        published: r.published !== false
      };
    });
  }

  if (Array.isArray(raw.news) && raw.news.length) {
    base.news = raw.news.map((n, i) => ({
      id: n.id || 'n-' + (i + 1),
      title: n.title || 'Новость',
      date: n.date || '',
      desc: n.desc || '',
      fullText: n.fullText || '',
      image: n.image || 'assets/img/news-' + (n.id || '') + '.svg',
      published: n.published !== false
    }));
  }

  if (Array.isArray(raw.timeline) && raw.timeline.length) {
    base.timeline = raw.timeline.map(t => ({ year: String(t.year || ''), title: t.title || '', desc: t.desc || '' }));
  }
  if (Array.isArray(raw.quality) && raw.quality.length) {
    base.quality = raw.quality.map(q => ({ title: q.title || '', desc: q.desc || '' }));
  }
  if (Array.isArray(raw.advantages) && raw.advantages.length) {
    base.advantages = raw.advantages.map(a => ({ title: a.title || '', desc: a.desc || '' }));
  }
  return base;
}

export function loadSeedContent() {
  const legacyPath = path.join(ROOT, 'js', 'site-data.json');
  if (fs.existsSync(legacyPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(legacyPath, 'utf8'));
      if (raw && raw.schemaVersion !== 2) return migrateLegacy(raw);
      if (raw && raw.schemaVersion === 2) return raw;
    } catch (err) {
      console.warn('[seed] Не удалось прочитать js/site-data.json:', err.message);
    }
  }
  return clone(DEFAULT_CONTENT);
}

export function seedDatabase(db, { force = false } = {}) {
  if (isSeeded(db) && !force) {
    return { seeded: false, revision: Number(getMeta(db, 'content_revision') || 0) };
  }
  const candidate = loadSeedContent();
  const { value, errors } = validateContent(candidate);
  if (errors.length) {
    throw new Error('Контент для инициализации не прошёл валидацию: ' + errors.slice(0, 5).map(e => e.path + ' — ' + e.message).join('; '));
  }
  if (force) {
    db.exec('DELETE FROM settings; DELETE FROM stat_items; DELETE FROM about_cards; DELETE FROM products; DELETE FROM product_lines; DELETE FROM recipes; DELETE FROM news; DELETE FROM pages; DELETE FROM timeline; DELETE FROM quality; DELETE FROM advantages; DELETE FROM meta WHERE key LIKE \'content_%\';');
  }
  const result = writeContent(db, value, null);
  return { seeded: true, revision: result.revision };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const force = process.argv.includes('--force');
  const db = openDatabase(DB_PATH);
  const result = seedDatabase(db, { force });
  console.log(result.seeded ? 'База данных инициализирована, ревизия ' + result.revision : 'База уже содержит данные (ревизия ' + result.revision + '). Используйте --force для сброса.');
  db.close();
}
