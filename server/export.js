/* Выгрузка актуального контента из SQLite в js/site-data.json.
   Файл используется только как офлайн-резерв, если API недоступен
   (например, при статическом превью). Источник истины — БД. */
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase, readContent } from './db.js';
import { DB_PATH, ROOT } from './seed.js';

const db = openDatabase(DB_PATH);
const { content, revision, updatedAt } = readContent(db);
const target = path.join(ROOT, 'js', 'site-data.json');
fs.writeFileSync(target, JSON.stringify({ ...content, _meta: { revision, updatedAt, exportedAt: new Date().toISOString() } }, null, 2) + '\n', 'utf8');
db.close();
console.log('Экспортировано в ' + target + ' (ревизия ' + revision + ')');
