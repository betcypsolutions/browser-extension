// İçerik scripti modül olamadığı için anahtarları KOPYALAR. Kopya kaynaktan
// ayrışırsa uzantı panelin token'ını SESSİZCE bulamaz → bu test kırılır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KEYS, MSG } from '../../src/shared/contract.js';

const relay = readFileSync(new URL('../../src/content/token-relay.js', import.meta.url), 'utf8');

test('token-relay anahtarları contract.js ile aynı', () => {
  for (const k of ['token', 'user', 'apiBase']) {
    assert.ok(relay.includes(`${k}: '${KEYS[k]}'`), `${k} kopyası "${KEYS[k]}" değil`);
  }
});

test('token-relay mesaj tipleri contract.js ile aynı', () => {
  for (const t of [MSG.TOKEN, MSG.CLEAR_AUTH]) assert.ok(relay.includes(`type: '${t}'`), t);
});

test('panelle paylaşılan adlar değişmedi (panel bu adları okur)', () => {
  assert.deepEqual({ ...KEYS }, {
    token: 'livechat:token',
    user: 'livechat.panel.user',
    apiBase: 'livechat:apiBase',
    pendingShot: 'ulak:pendingShot',
  });
});
