// İndirilen / gönderilen dosyanın adı — her işletim sisteminde geçerli ve okunur olmalı.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, fileNameFor } from '../../src/editor/output.js';

test('slugify: Türkçe harfler ASCII\'ye, büyük/küçük korunur', () => {
  assert.equal(slugify('Ödeme #48213 — BetPanel'), 'Odeme-48213-BetPanel');
  assert.equal(slugify('Şirket İçi Çağrı: ğüş'), 'Sirket-Ici-Cagri-gus');
  assert.equal(slugify('ıİ'), 'iI', 'noktasız ı / noktalı İ');
});

test('slugify: diğer aksanlar düşer; dosya sistemine yasak karakter kalmaz', () => {
  assert.equal(slugify('Café résumé'), 'Cafe-resume');
  assert.match(slugify('a/b\\c:d*e?f"g<h>i|j'), /^[A-Za-z0-9-]+$/);
  assert.equal(slugify('../../etc/passwd'), 'etc-passwd', 'yol gezintisi kalmaz');
});

test('slugify: boş / null / yalnız işaret → ""; uçlarda tire yok', () => {
  assert.equal(slugify(''), '');
  assert.equal(slugify(null), '');
  assert.equal(slugify(undefined), '');
  assert.equal(slugify('  — !! —  '), '');
  assert.equal(slugify('--a--'), 'a');
});

test('slugify: en fazla 60 karakter, kesilen yerde sondaki tire atılır', () => {
  assert.equal(slugify('x'.repeat(100)).length, 60);
  const s = slugify('a'.repeat(59) + ' bbbb');
  assert.ok(s.length <= 60 && !s.endsWith('-'), s);
});

test('fileNameFor: YEREL saatle damga; başlık yoksa ulak-ekran', () => {
  const d = new Date(2026, 11, 8, 14, 3, 7); // yerel saat: UTC'ye çevrilmemeli
  assert.equal(fileNameFor('', d), 'ulak-ekran_2026-12-08_14-03-07.png');
  assert.equal(fileNameFor('Ödeme #48213', d), 'Odeme-48213_2026-12-08_14-03-07.png');
  assert.equal(fileNameFor(null, new Date(2027, 0, 2, 3, 4, 5)), 'ulak-ekran_2027-01-02_03-04-05.png');
});
