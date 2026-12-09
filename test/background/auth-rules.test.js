import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickEntry, senderOrigin } from '../../src/background/auth-rules.js';
import { jwt } from '../helpers.js';

test('pickEntry: başka sekmeden gelen ESKİ token taze olanı ezemez', () => {
  const fresh = { token: jwt(2000), tabId: 1 };
  const stale = { token: jwt(1000), tabId: 2 };
  assert.equal(pickEntry(fresh, stale), fresh);
  assert.equal(pickEntry(stale, fresh).token, fresh.token);
});

test('pickEntry: AYNI sekmede hesap değişti → yeni kazanır (exp erken olsa da)', () => {
  const old = { token: jwt(9000), tabId: 1, apiBase: 'https://a' };
  const neu = { token: jwt(1000), tabId: 1, apiBase: null };
  const r = pickEntry(old, neu);
  assert.equal(r.token, neu.token);
  assert.equal(r.apiBase, 'https://a', 'apiBase eski kayıttan taşınır');
});

test('pickEntry: ilk kayıt olduğu gibi; tabId bilinmiyorsa "aynı sekme" sayılmaz', () => {
  const neu = { token: jwt(1), tabId: null };
  assert.equal(pickEntry(undefined, neu), neu);
  const old = { token: jwt(9000), tabId: null };
  assert.equal(pickEntry(old, { token: jwt(10), tabId: null }), old);
});

test('senderOrigin: tarayıcının verdiği origin; mesajdaki değil', () => {
  assert.equal(senderOrigin({ origin: 'https://chat-panel.cypplus.com' }), 'https://chat-panel.cypplus.com');
  assert.equal(senderOrigin({ url: 'https://bo.cyp.zone/x?y=1' }), 'https://bo.cyp.zone'); // Firefox
  assert.equal(senderOrigin({ origin: 'null', url: 'nope' }), null);
});

test('senderOrigin: about:blank / srcdoc frame ve gönderici yok → güvenilmez (null ya da "null")', () => {
  assert.equal(senderOrigin(null), null);
  assert.equal(senderOrigin({}), null);
  assert.equal(senderOrigin({ url: 'about:blank' }), 'null');
  assert.equal(senderOrigin({ url: 'about:srcdoc' }), 'null');
});
