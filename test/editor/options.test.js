// Editör ayarlarının hatırlanması. Sahte depolama, modül yüklenmeden önce kurulur (api import anında okunur).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const stored = {};
globalThis.chrome = { storage: { local: { get: async (k) => ({ [k]: stored[k] }), set: async (o) => Object.assign(stored, o) } } };
const { LOCAL } = await import('../../src/shared/contract.js');
const { opts, loadPrefs, savePrefs } = await import('../../src/editor/annotate/options.js');

test('renk, kalem çeşidi hatırlanır; saydamlık HATIRLANMAZ (her açılış %100 — soluk kalem şikâyeti)', async () => {
  stored[LOCAL.annPrefs] = { color: '#22c55e', pstyle: 'neon', alpha: '0.4', tool: 'pen' };
  assert.equal(await loadPrefs(), 'pen');
  assert.equal(opts.color, '#22c55e');
  assert.equal(opts.pstyle, 'neon');
  assert.equal(opts.alpha, '1');
  opts.alpha = '0.4'; savePrefs('pen'); await Promise.resolve();
  assert.equal('alpha' in stored[LOCAL.annPrefs], false, 'kaydedilen ayarlarda saydamlık yok');
  assert.equal(stored[LOCAL.annPrefs].color, '#22c55e');
});
