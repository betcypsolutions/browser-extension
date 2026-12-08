import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jwtExp, isExpired, fresher } from '../../src/shared/jwt.js';
import { jwt } from '../helpers.js';

test('jwtExp / isExpired', () => {
  assert.equal(jwtExp(jwt(123)), 123);
  assert.equal(jwtExp('bozuk'), 0);
  assert.equal(isExpired(jwt(100), 1000), true);
  assert.equal(isExpired(jwt(5000), 1000), false);
  assert.equal(isExpired('bozuk', 1000), false, 'exp bilinmiyorsa geçerli sayılır');
});

test('isExpired: bitişe 10 sn kala dolmuş sayılır (istek yoldayken düşmesin)', () => {
  assert.equal(isExpired(jwt(1005), 1000), true);
  assert.equal(isExpired(jwt(1011), 1000), false);
});

test('jwtExp: base64url (- ve _) çözülür; exp sayı değilse 0', () => {
  const t = 'h.' + Buffer.from(JSON.stringify({ exp: 42, n: '>>>???' })).toString('base64url') + '.s';
  assert.match(t, /[-_]/, 'örnek gerçekten url-güvenli karakter içermeli');
  assert.equal(jwtExp(t), 42);
  assert.equal(jwtExp(jwt('42')), 0);
});

test('fresher: exp\'i geç olan; eşitse yeni; biri yoksa öteki', () => {
  const a = { token: jwt(100) }, b = { token: jwt(200) }, c = { token: jwt(100) };
  assert.equal(fresher(a, b), b);
  assert.equal(fresher(b, a), b);
  assert.equal(fresher(a, c), c);
  assert.equal(fresher(null, a), a);
  assert.equal(fresher(a, null), a);
});
