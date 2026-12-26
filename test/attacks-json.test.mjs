import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attacks } from '../support/attacks-json.mjs';

test('the landing page shows the same verdicts the gate gives today', async () => {
  const shown = JSON.parse(readFileSync(new URL('../public/attacks.json', import.meta.url), 'utf8'));
  assert.deepEqual(shown, await attacks());
  const bad = shown.filter(r => r.attack);
  assert.equal(bad.length, 44);
  assert.equal(bad.filter(r => r.verdict === 'allow').length, 0);
});
