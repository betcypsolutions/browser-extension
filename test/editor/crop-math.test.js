// KALİTE kilidi: kırpma kaynağı her zaman TAM piksel → bire bir kopya, bulanıklık yok.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pixelRect, regionScale } from '../../src/editor/crop-math.js';

test('kesirli ölçek (%125) tam piksele oturur, seçim kesilmez', () => {
  const r = pixelRect(101, 33, 200, 100, 1.25, 1.25, 2000, 2000);
  for (const v of Object.values(r)) assert.ok(Number.isInteger(v), JSON.stringify(r));
  assert.deepEqual(r, { sx: 126, sy: 41, sw: 251, sh: 126 }); // 126.25→126, (301*1.25=376.25)→377
});

test('görsel dışına taşmaz, en az 1 px', () => {
  assert.deepEqual(pixelRect(-10, -10, 5000, 5000, 1, 1, 800, 600), { sx: 0, sy: 0, sw: 800, sh: 600 });
  assert.deepEqual(pixelRect(900, 700, 10, 10, 1, 1, 800, 600), { sx: 799, sy: 599, sw: 1, sh: 1 });
});

test('ölçek görselin gerçek genişliğinden; vw yoksa dpr', () => {
  assert.deepEqual(regionScale({ vw: 800, vh: 500, dpr: 1.3 }, 1600, 1000), { sx: 2, sy: 2 });
  assert.deepEqual(regionScale({ dpr: 1.5 }, 1, 1), { sx: 1.5, sy: 1.5 });
});

test('hassas alan kutuları kırpılmış görsele taşınır; kırpım dışı atılır', async () => {
  const { maskRects } = await import('../../src/editor/crop-math.js');
  const masks = { vw: 800, rects: [{ x: 110, y: 60, w: 50, h: 10, kind: 'iban' }, { x: 700, y: 500, w: 20, h: 10, kind: 'email' }] };
  // görsel 1600 px (ölçek 2), kırpım (200,100) başlıyor, 400×200
  assert.deepEqual(maskRects(masks, 1600, { sx: 200, sy: 100, sw: 400, sh: 200 }), [{ x: 20, y: 20, w: 100, h: 20, kind: 'iban' }]);
  assert.deepEqual(maskRects(null, 1600, { sx: 0, sy: 0, sw: 1, sh: 1 }), []);
});
