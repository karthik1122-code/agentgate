import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const pub = new URL('../public/', import.meta.url);
const read = f => readFileSync(new URL(f, pub), 'utf8');

test('every file the landing page loads is there', () => {
  const html = read('index.html');
  const local = [...html.matchAll(/(?:src|href)="\/([^"#]+\.[a-z]+)"/g)].map(m => m[1]);
  const imported = ['landing.js', 'reveal.js', 'app.js'].flatMap(f => [...read(f).matchAll(/(?:from |import\()'\/([^']+)'/g)].map(m => m[1]));
  assert.ok(imported.includes('motion.js'));
  for (const f of [...local, ...imported]) assert.ok(existsSync(new URL(f, pub)), f);
});

test('every element the landing script looks up exists in the page', () => {
  const html = read('index.html');
  const ids = new Set([...read('landing.js').matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]));
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
});
