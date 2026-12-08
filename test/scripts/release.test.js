// Yayın betiğinin saf parçaları: sürüm hesabı, depo çözümü, updates.json biçimi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextVersion, repoFromUpdateUrl, updatesJson } from '../../scripts/release.mjs';

test('sürüm artırma', () => {
  assert.equal(nextVersion('1.0.13'), '1.0.14');
  assert.equal(nextVersion('1.0.13', 'minor'), '1.1.0');
  assert.equal(nextVersion('1.0.13', 'major'), '2.0.0');
  assert.equal(nextVersion('1.0.13', '1.4.2'), '1.4.2');
  assert.throws(() => nextVersion('1.0.13', 'pacth'));
});

test('depo ve dal manifestteki update_url\'den çıkar', () => {
  const m = JSON.parse(readFileSync(new URL('../../src/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(repoFromUpdateUrl(m.browser_specific_settings.gecko.update_url),
    { repo: 'betcypsolutions/browser-extension', branch: 'main' });
  assert.throws(() => repoFromUpdateUrl('https://example.com/updates.json'));
});

test('updates.json biçimi kökteki dosyayla aynı (Firefox bunu okur)', () => {
  const cur = readFileSync(new URL('../../updates.json', import.meta.url), 'utf8');
  const { version, update_link } = JSON.parse(cur).addons['livechat-screenshot@cyp.world'].updates[0];
  assert.equal(updatesJson('livechat-screenshot@cyp.world', version, update_link), cur);
});
