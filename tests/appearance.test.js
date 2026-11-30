import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase, readContent, writeContent } from '../server/db.js';
import { DEFAULT_CONTENT } from '../server/default-content.js';
import { validateContent } from '../server/validate.js';

test('appearance saves alongside the existing content and revision', () => {
  const appearance = {
    paper: '#faf5ee', ink: '#26231e', accent: '#a02d22',
    typography: 'sans', density: 'compact', corners: 'soft',
    heroAlign: 'right', heroFocus: 'top', pageIntro: 'center',
    catalogColumns: '4', imageFit: 'cover',
    sections: ['recipes-preview', 'products-preview', 'about', 'news', 'stats', 'where'],
    hiddenSections: ['news']
  };
  const { value, errors } = validateContent({ ...DEFAULT_CONTENT, appearance });
  assert.deepEqual(errors, []);
  const db = openDatabase(':memory:');
  try {
    writeContent(db, value, 0);
    const snapshot = readContent(db);
    assert.equal(snapshot.revision, 1);
    assert.deepEqual(snapshot.content.appearance, appearance);
    assert.equal(snapshot.content.brand.name, DEFAULT_CONTENT.brand.name);
  } finally {
    db.close();
  }
});

test('appearance rejects invalid color values, illegible colors and invalid section IDs', () => {
  const { errors } = validateContent({ ...DEFAULT_CONTENT, appearance: {
    paper: '#ffffff', ink: '#f6f6f6', accent: 'red',
    typography: 'unknown', sections: ['news', 'news', 'footer'], hiddenSections: ['admin']
  } });
  for (const path of ['appearance.ink', 'appearance.accent', 'appearance.typography', 'appearance.sections', 'appearance.hiddenSections']) {
    assert.ok(errors.some(error => error.path === path), path);
  }
});
