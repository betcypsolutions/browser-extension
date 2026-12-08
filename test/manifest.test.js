// Tek manifest iki tarayıcıya hizmet eder; gösterdiği her dosya src/ içinde olmalı.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const src = new URL('../src/', import.meta.url);
const m = JSON.parse(readFileSync(new URL('manifest.json', src), 'utf8'));
const exists = (p) => existsSync(new URL(p, src));

test('manifest dosya yolları mevcut', () => {
  const paths = [
    m.background.service_worker, ...m.background.scripts, m.options_ui.page,
    ...m.content_scripts.flatMap((c) => c.js),
    ...Object.values(m.icons), ...Object.values(m.action.default_icon),
  ];
  for (const p of paths) assert.ok(exists(p), p + ' yok');
});

test('arka plan: Chrome (service_worker) + Firefox (scripts) aynı modül', () => {
  assert.equal(m.background.type, 'module');
  assert.deepEqual(m.background.scripts, [m.background.service_worker]);
});

test('Firefox kimliği ve güncelleme adresi DEĞİŞMEZ (kurulu uzantılar güncellemeyi buradan alır)', () => {
  const g = m.browser_specific_settings.gecko;
  assert.equal(g.id, 'livechat-screenshot@cyp.world');
  assert.equal(g.update_url, 'https://raw.githubusercontent.com/betcypsolutions/browser-extension/main/updates.json');
  // collector.js world:"MAIN" → Firefox 128+
  assert.ok(parseFloat(g.strict_min_version) >= 128);
});
