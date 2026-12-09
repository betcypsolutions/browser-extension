// Hassas veri tespiti: gerçekleri bulur, sağlama hanesi tutmayanı BULMAZ (yanlış alarm =
// kullanıcının görmek istediği bilgi örtülür; kaçan gerçek = veri sızar).
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('../../src/content/sensitive-scan.js'); // sayfaya enjekte edilen klasik betik
const { find } = globalThis.__ulakScan;
const hits = (t) => find(t).map((h) => [h.kind, t.slice(h.start, h.end)]);

test('IBAN: geçerli bulunur (boşluklu/bitişik), ardındaki kelime yutulmaz; sağlaması tutmayan bulunmaz', () => {
  assert.deepEqual(hits('IBAN: TR33 0006 1005 1978 6457 8413 26 SAAT'), [['iban', 'TR33 0006 1005 1978 6457 8413 26']]);
  assert.deepEqual(hits('TR330006100519786457841326'), [['iban', 'TR330006100519786457841326']]);
  assert.deepEqual(hits('TR12 0006 4000 0011 2345 6789 01'), []); // mod-97 tutmuyor; öneki de denenmez
});

test('kart: Luhn + grup sınırı; IBAN içindeki rakamlar kart sayılmaz', () => {
  assert.deepEqual(hits('kart 4111 1111 1111 1111 2026'), [['card', '4111 1111 1111 1111']]);
  assert.deepEqual(hits('4111-1111-1111-1112'), []);
  assert.deepEqual(hits('0006 1005 1978 6457'), []);
});

test('TC kimlik algoritması, TR cep telefonu biçimleri, e-posta', () => {
  assert.deepEqual(hits('TC 10000000146 · 12345678901'), [['tckn', '10000000146']]);
  assert.deepEqual(hits('+90 532 123 45 67 / 05321234567 / 532 123 45 67').map((h) => h[0]), ['phone', 'phone', 'phone']);
  assert.deepEqual(hits('Mail: ahmet.y@ornek.com.tr'), [['email', 'ahmet.y@ornek.com.tr']]);
});

test('sıradan sayılar örtülmez: sipariş no, tutar, tarih, saat', () => {
  assert.deepEqual(hits('Ödeme #48213 Tutar: 1.250,00 TL saat 14:03 tarih 2026-12-08 sipariş 1234567890123'), []);
});
