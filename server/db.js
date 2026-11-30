import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pages (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  title TEXT NOT NULL,
  nav_label TEXT NOT NULL,
  heading TEXT NOT NULL DEFAULT '',
  subtitle TEXT NOT NULL DEFAULT '',
  meta_title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  image_alt TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published',
  in_nav INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS stat_items (
  sort INTEGER PRIMARY KEY,
  value INTEGER NOT NULL,
  suffix TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS about_cards (
  sort INTEGER PRIMARY KEY,
  icon TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  description TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS product_lines (
  id TEXT PRIMARY KEY,
  sort INTEGER NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  filter_label TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  line_id TEXT NOT NULL REFERENCES product_lines(id) ON DELETE CASCADE,
  sort INTEGER NOT NULL,
  name TEXT NOT NULL,
  weight TEXT NOT NULL DEFAULT '',
  price TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  features TEXT NOT NULL DEFAULT '[]',
  recipe_id TEXT,
  image TEXT NOT NULL DEFAULT '',
  is_new INTEGER NOT NULL DEFAULT 0,
  featured INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_products_line ON products(line_id, sort);
CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  sort INTEGER NOT NULL,
  title TEXT NOT NULL,
  image TEXT NOT NULL DEFAULT '',
  time TEXT NOT NULL DEFAULT '',
  difficulty TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  products TEXT NOT NULL DEFAULT '[]',
  story TEXT NOT NULL DEFAULT '',
  video TEXT NOT NULL DEFAULT '',
  ingredients TEXT NOT NULL DEFAULT '[]',
  published INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY,
  sort INTEGER NOT NULL,
  title TEXT NOT NULL,
  date TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  full_text TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS timeline (
  sort INTEGER PRIMARY KEY,
  year TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS quality (
  sort INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS advantages (
  sort INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS message_consents (
  message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  document_version TEXT NOT NULL,
  document_json TEXT NOT NULL
);
`;

const SETTING_KEYS = [
  'appearance',
  'brand.name', 'brand.logoMark', 'brand.email', 'brand.phone', 'brand.address', 'brand.hours', 'brand.description', 'brand.copyright',
  'links.ozon', 'links.wildberries', 'links.yandex', 'links.vk', 'links.tg', 'links.wa',
  'map.lat', 'map.lng', 'map.zoom',
  'hero.kicker', 'hero.titleBefore', 'hero.titleHighlight', 'hero.titleAfter', 'hero.text', 'hero.image', 'hero.imageAlt',
  'hero.badgeTitle', 'hero.badgeSubtitle', 'hero.primaryLabel', 'hero.primaryHref', 'hero.secondaryLabel', 'hero.secondaryHref',
  'about.kicker', 'about.title', 'about.text', 'about.image', 'about.imageAlt',
  'sections.products.kicker', 'sections.products.title', 'sections.products.subtitle',
  'sections.recipes.kicker', 'sections.recipes.title', 'sections.recipes.subtitle',
  'sections.news.kicker', 'sections.news.title', 'sections.news.subtitle',
  'sections.where.kicker', 'sections.where.title', 'sections.where.subtitle', 'sections.where.image', 'sections.where.imageAlt',
  'history.title', 'history.lead', 'history.image', 'history.imageAlt',
  'qualitySection.kicker', 'qualitySection.title', 'qualitySection.subtitle',
  'advantagesSection.kicker', 'advantagesSection.title', 'advantagesSection.subtitle'
];

function setNested(target, dotted, value) {
  const parts = dotted.split('.');
  let cur = target;
  for (let i = 0; i < parts.length - 1; i++) {
    cur[parts[i]] = cur[parts[i]] || {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}
function getNested(source, dotted) {
  return dotted.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), source);
}

export function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

export function getMeta(db, key) {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row ? row.value : null;
}
export function setMeta(db, key, value) {
  db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
}

export function isSeeded(db) {
  return getMeta(db, 'content_revision') !== null;
}

export function readContent(db) {
  const settings = {};
  for (const row of db.prepare('SELECT key, value FROM settings').all()) {
    let parsed = row.value;
    if (row.key.startsWith('map.')) parsed = Number(row.value);
    if (row.key === 'appearance') parsed = safeJson(row.value, {}, value => value && typeof value === 'object' && !Array.isArray(value));
    setNested(settings, row.key, parsed);
  }

  const stats = db.prepare('SELECT value, suffix, label FROM stat_items ORDER BY sort').all();
  const aboutCards = db.prepare('SELECT icon, title, description FROM about_cards ORDER BY sort').all()
    .map(r => ({ icon: r.icon, title: r.title, desc: r.description }));
  const lines = db.prepare('SELECT * FROM product_lines ORDER BY sort, id').all().map(line => {
    const products = db.prepare('SELECT * FROM products WHERE line_id = ? ORDER BY sort, id').all(line.id).map(p => ({
      id: p.id,
      name: p.name,
      weight: p.weight,
      price: p.price,
      desc: p.description,
      features: safeJson(p.features, []),
      recipeId: p.recipe_id || null,
      image: p.image,
      isNew: !!p.is_new,
      featured: !!p.featured,
      published: !!p.published
    }));
    return {
      id: line.id,
      title: line.title,
      subtitle: line.subtitle,
      filterLabel: line.filter_label,
      image: line.image,
      published: !!line.published,
      products
    };
  });
  const recipes = db.prepare('SELECT * FROM recipes ORDER BY sort, id').all().map(r => ({
    id: r.id,
    title: r.title,
    image: r.image,
    time: r.time,
    difficulty: r.difficulty,
    desc: r.description,
    products: safeJson(r.products, []),
    story: r.story,
    video: r.video,
    ingredients: safeJson(r.ingredients, []),
    published: !!r.published
  }));
  const news = db.prepare('SELECT * FROM news ORDER BY sort, id').all().map(n => ({
    id: n.id,
    title: n.title,
    date: n.date,
    desc: n.description,
    fullText: n.full_text,
    image: n.image,
    published: !!n.published
  }));
  const pages = db.prepare('SELECT * FROM pages ORDER BY sort, id').all().map(p => ({
    id: p.id,
    path: p.path,
    title: p.title,
    navLabel: p.nav_label,
    heading: p.heading,
    subtitle: p.subtitle,
    metaTitle: p.meta_title,
    metaDescription: p.meta_description,
    body: p.body,
    image: p.image,
    imageAlt: p.image_alt,
    status: p.status,
    inNav: !!p.in_nav,
    sort: p.sort
  }));
  const timeline = db.prepare('SELECT year, title, description FROM timeline ORDER BY sort').all()
    .map(t => ({ year: t.year, title: t.title, desc: t.description }));
  const quality = db.prepare('SELECT title, description FROM quality ORDER BY sort').all()
    .map(q => ({ title: q.title, desc: q.description }));
  const advantages = db.prepare('SELECT title, description FROM advantages ORDER BY sort').all()
    .map(a => ({ title: a.title, desc: a.description }));

  const content = {
    schemaVersion: 2,
    appearance: settings.appearance || {},
    brand: settings.brand || {},
    links: settings.links || {},
    map: settings.map || {},
    pages,
    hero: settings.hero || {},
    stats: stats.map(s => ({ value: s.value, suffix: s.suffix, label: s.label })),
    about: { ...(settings.about || {}), cards: aboutCards },
    sections: settings.sections || {},
    productsLines: lines,
    recipes,
    news,
    history: settings.history || {},
    timeline,
    qualitySection: settings.qualitySection || {},
    quality,
    advantagesSection: settings.advantagesSection || {},
    advantages
  };
  return {
    revision: Number(getMeta(db, 'content_revision') || 0),
    updatedAt: getMeta(db, 'content_updated_at') || null,
    content
  };
}

export function writeContent(db, content, expectedRevision) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const revision = Number(getMeta(db, 'content_revision') || 0);
    if (expectedRevision != null && revision !== expectedRevision) {
      const err = new Error('Данные уже изменены в другой вкладке');
      err.code = 'REVISION_CONFLICT';
      err.revision = revision;
      throw err;
    }
    db.prepare('DELETE FROM settings').run();
    for (const key of SETTING_KEYS) {
      const value = getNested(content, key);
      let text;
      if (value == null) text = '';
      else if (typeof value === 'object') text = JSON.stringify(value);
      else text = String(value);
      db.prepare('INSERT INTO settings(key, value) VALUES(?, ?)').run(key, text);
    }

    db.prepare('DELETE FROM stat_items').run();
    content.stats.forEach((s, i) => db.prepare('INSERT INTO stat_items(sort, value, suffix, label) VALUES(?,?,?,?)').run(i, s.value, s.suffix, s.label));

    db.prepare('DELETE FROM about_cards').run();
    content.about.cards.forEach((c, i) => db.prepare('INSERT INTO about_cards(sort, icon, title, description) VALUES(?,?,?,?)').run(i, c.icon, c.title, c.desc));

    db.prepare('DELETE FROM products').run();
    db.prepare('DELETE FROM product_lines').run();
    content.productsLines.forEach((line, li) => {
      db.prepare('INSERT INTO product_lines(id, sort, title, subtitle, filter_label, image, published) VALUES(?,?,?,?,?,?,?)')
        .run(line.id, li, line.title, line.subtitle, line.filterLabel, line.image, line.published ? 1 : 0);
      line.products.forEach((p, pi) => {
        db.prepare(`INSERT INTO products(id, line_id, sort, name, weight, price, description, features, recipe_id, image, is_new, featured, published)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run(p.id, line.id, pi, p.name, p.weight, p.price, p.desc, JSON.stringify(p.features), p.recipeId || null, p.image, p.isNew ? 1 : 0, p.featured ? 1 : 0, p.published ? 1 : 0);
      });
    });

    db.prepare('DELETE FROM recipes').run();
    content.recipes.forEach((r, i) => {
      db.prepare(`INSERT INTO recipes(id, sort, title, image, time, difficulty, description, products, story, video, ingredients, published)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(r.id, i, r.title, r.image, r.time, r.difficulty, r.desc, JSON.stringify(r.products), r.story, r.video, JSON.stringify(r.ingredients), r.published ? 1 : 0);
    });

    db.prepare('DELETE FROM news').run();
    content.news.forEach((n, i) => {
      db.prepare('INSERT INTO news(id, sort, title, date, description, full_text, image, published) VALUES(?,?,?,?,?,?,?,?)')
        .run(n.id, i, n.title, n.date, n.desc, n.fullText, n.image, n.published ? 1 : 0);
    });

    db.prepare('DELETE FROM pages').run();
    content.pages.forEach((p) => {
      db.prepare(`INSERT INTO pages(id, path, title, nav_label, heading, subtitle, meta_title, meta_description, body, image, image_alt, status, in_nav, sort)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(p.id, p.path, p.title, p.navLabel, p.heading, p.subtitle, p.metaTitle, p.metaDescription, p.body || '', p.image || '', p.imageAlt || '', p.status, p.inNav ? 1 : 0, p.sort);
    });

    db.prepare('DELETE FROM timeline').run();
    content.timeline.forEach((t, i) => db.prepare('INSERT INTO timeline(sort, year, title, description) VALUES(?,?,?,?)').run(i, t.year, t.title, t.desc));

    db.prepare('DELETE FROM quality').run();
    content.quality.forEach((q, i) => db.prepare('INSERT INTO quality(sort, title, description) VALUES(?,?,?)').run(i, q.title, q.desc));

    db.prepare('DELETE FROM advantages').run();
    content.advantages.forEach((a, i) => db.prepare('INSERT INTO advantages(sort, title, description) VALUES(?,?,?)').run(i, a.title, a.desc));

    const next = revision + 1;
    const now = new Date().toISOString();
    setMeta(db, 'content_revision', next);
    setMeta(db, 'content_updated_at', now);
    db.exec('COMMIT');
    return { revision: next, updatedAt: now };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function safeJson(text, fallback, matches = Array.isArray) {
  try {
    const value = JSON.parse(text);
    return matches(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function listMessages(db, limit = 100) {
  return db.prepare('SELECT id, name, email, message, created_at AS createdAt, read FROM messages ORDER BY id DESC LIMIT ?').all(limit)
    .map(m => ({ ...m, read: !!m.read }));
}
export function addMessage(db, { name, email, message }, { operator, consent, consentVersion }) {
  const createdAt = new Date().toISOString();
  const document = JSON.stringify({ operator, text: consent });
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = db.prepare('INSERT INTO messages(name, email, message, created_at) VALUES(?,?,?,?)').run(name, email, message, createdAt);
    const id = Number(result.lastInsertRowid);
    db.prepare('INSERT INTO message_consents(message_id, document_version, document_json) VALUES(?,?,?)')
      .run(id, consentVersion, document);
    db.exec('COMMIT');
    return { id, createdAt };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
export function markMessage(db, id, read) {
  db.prepare('UPDATE messages SET read = ? WHERE id = ?').run(read ? 1 : 0, id);
  return db.prepare('SELECT id, name, email, message, created_at AS createdAt, read FROM messages WHERE id = ?').get(id);
}
export function deleteMessage(db, id) {
  db.prepare('DELETE FROM messages WHERE id = ?').run(id);
}
