// readFrameAuth sayfaya enjekte edilir: sahte frame (helpers.fakePage) içinde koşturulur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFrameAuth } from '../../src/background/auth.js';
import { KEYS } from '../../src/shared/contract.js';
import { jwt, fakePage } from '../helpers.js';

const PANEL = 'https://chat-panel.cypplus.com';
const ALLOWED = [PANEL];

test('izinsiz origin: hiçbir şey okunmaz (sahte token\'lı saldırgan sayfa)', () => {
  fakePage('https://evil.example', { local: { [KEYS.token]: jwt(9e9) } });
  assert.equal(readFrameAuth(KEYS, ALLOWED), null);
});

test('standalone (localStorage) ve gömülü (sessionStorage) yan yana: exp\'i geç olan seçilir', () => {
  const old = jwt(1000), fresh = jwt(2000);
  fakePage(PANEL, { local: { [KEYS.token]: old }, session: { [KEYS.token]: fresh } });
  assert.equal(readFrameAuth(KEYS, ALLOWED).token, fresh);
  fakePage(PANEL, { local: { [KEYS.token]: fresh }, session: { [KEYS.token]: old } });
  assert.equal(readFrameAuth(KEYS, ALLOWED).token, fresh);
});

test('yalnız sessionStorage (gömülü sohbet) + kullanıcı + apiBase (session önce)', () => {
  const t = jwt(2000);
  fakePage(PANEL, {
    local: { [KEYS.apiBase]: 'https://local.api' },
    session: { [KEYS.token]: t, [KEYS.user]: JSON.stringify({ id: 5 }), [KEYS.apiBase]: 'https://session.api' },
  });
  assert.deepEqual(readFrameAuth(KEYS, ALLOWED), { token: t, user: { id: 5 }, apiBase: 'https://session.api', origin: PANEL });
});

test('çıkış yapılmış frame: token null döner (önbellekten silinsin diye origin yine bildirilir)', () => {
  fakePage(PANEL);
  assert.deepEqual(readFrameAuth(KEYS, ALLOWED), { token: null, user: null, apiBase: null, origin: PANEL });
});

test('bozuk kullanıcı JSON\'u ve erişimi engellenmiş depolama fırlatmaz', () => {
  fakePage(PANEL, { local: { [KEYS.token]: jwt(1), [KEYS.user]: '{bozuk' } });
  assert.equal(readFrameAuth(KEYS, ALLOWED).user, null);
  fakePage(PANEL, { blocked: true });
  assert.equal(readFrameAuth(KEYS, ALLOWED).token, null);
});
