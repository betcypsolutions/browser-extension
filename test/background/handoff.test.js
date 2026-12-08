// writePendingInFrame sayfaya enjekte edilir: "Sohbette onayla" görselini panelin
// sohbet kutusuna bırakır. Sahte frame (helpers.fakePage) içinde koşturulur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writePendingInFrame } from '../../src/background/handoff.js';
import { KEYS, PENDING_EVENT } from '../../src/shared/contract.js';
import { jwt, fakePage } from '../helpers.js';

const PANEL = 'https://chat-panel.cypplus.com';
const ALLOWED = [PANEL];
const TOKEN = jwt(2000);
const VAL = JSON.stringify({ dataUrl: 'data:image/png;base64,AAAA', channelId: 7 });
const write = (expToken = TOKEN, expUid = '5') => writePendingInFrame(KEYS, PENDING_EVENT, VAL, ALLOWED, expToken, expUid);
const signedIn = (extra = {}) => ({ local: { [KEYS.token]: TOKEN, [KEYS.user]: JSON.stringify({ id: 5 }) }, ...extra });

test('doğru hesabın frame\'i: iki depoya yazılır + panel olayı atılır', () => {
  const p = fakePage(PANEL, signedIn());
  assert.equal(write(), true);
  assert.equal(p.ls.getItem(KEYS.pendingShot), VAL);
  assert.equal(p.ss.getItem(KEYS.pendingShot), VAL);
  assert.deepEqual(p.events, [PENDING_EVENT]);
});

test('izinsiz origin: aynı token + aynı kullanıcı id\'si olsa bile YAZILMAZ (görsel çalınamaz)', () => {
  const p = fakePage('https://evil.example', signedIn());
  assert.equal(write(), false);
  assert.equal(p.ls.getItem(KEYS.pendingShot), null);
  assert.deepEqual(p.events, []);
});

test('başka hesap (farklı token VE farklı id): yazılmaz — channelId o hesapta yok', () => {
  const p = fakePage(PANEL, { local: { [KEYS.token]: jwt(3000), [KEYS.user]: JSON.stringify({ id: 6 }) } });
  assert.equal(write(), false);
  assert.deepEqual(p.events, []);
});

test('aynı hesap, farklı token (local/session ayrı oturum): kullanıcı id\'si eşleşir', () => {
  fakePage(PANEL, { session: { [KEYS.token]: jwt(5000), [KEYS.user]: JSON.stringify({ id: 5 }) } });
  assert.equal(write(), true);
});

test('token eşleşir, kullanıcı bilgisi yok: yine yazılır', () => {
  fakePage(PANEL, { local: { [KEYS.token]: TOKEN } });
  assert.equal(write(TOKEN, null), true);
});

test('girişsiz frame: yazılmaz', () => {
  assert.equal((fakePage(PANEL), write()), false);
});

test('KOTA: görsel iki depoya da sığmazsa TOO_BIG döner ve olay ATILMAZ (sessiz kayıp yok)', () => {
  const p = fakePage(PANEL, signedIn({ quota: VAL.length - 1 }));
  assert.equal(write(), 'TOO_BIG');
  assert.deepEqual(p.events, []);
});

test('KOTA: yalnız biri sığarsa teslim edilmiş sayılır', () => {
  const p = fakePage(PANEL, signedIn());
  p.ls.quota = 0;
  assert.equal(write(), true);
  assert.equal(p.ss.getItem(KEYS.pendingShot), VAL);
  assert.deepEqual(p.events, [PENDING_EVENT]);
});
