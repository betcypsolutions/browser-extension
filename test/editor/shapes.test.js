import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hits, shapeAt, moveShape, handles, dragHandle, constrain, bounds, defaultControl, drawShape, FONTS } from '../../src/editor/annotate/shapes.js';

const rect = (o = {}) => ({ type: 'rect', x: 100, y: 100, w: 200, h: 100, lw: 4, ...o });

test('içi boş kutu kenarından, dolu kutu içinden yakalanır', () => {
  assert.equal(hits(null, rect(), { x: 101, y: 150 }, 3), true, 'sol kenar');
  assert.equal(hits(null, rect(), { x: 200, y: 150 }, 3), false, 'boş içi alttakini bıraksın');
  assert.equal(hits(null, rect({ fill: 'soft' }), { x: 200, y: 150 }, 3), true);
  assert.equal(hits(null, { type: 'redact', x: 0, y: 0, w: 50, h: 50 }, { x: 25, y: 25 }, 0), true, 'gizleme dolu sayılır');
  assert.equal(hits(null, { type: 'spot', x: 0, y: 0, w: 50, h: 50 }, { x: 25, y: 25 }, 0), true, 'spot içinden tutulur');
  assert.equal(hits(null, { type: 'zoom', x: 0, y: 0, w: 50, h: 50, lw: 2 }, { x: 25, y: 25 }, 0), true, 'büyüteç içinden tutulur');
  assert.equal(hits(null, { type: 'zoom', x: 0, y: 0, w: 50, h: 50, lw: 2 }, { x: 2, y: 2 }, 0), false, 'büyüteç daire: köşe dışarıda');
});

test('daire kenarı, çizgi ve kalem yakalama', () => {
  const el = { type: 'ellipse', x: 0, y: 0, w: 200, h: 100, lw: 2 };
  assert.equal(hits(null, el, { x: 100, y: 1 }, 3), true);
  assert.equal(hits(null, el, { x: 100, y: 50 }, 3), false);
  const ar = { type: 'arrow', x1: 0, y1: 0, x2: 100, y2: 100, lw: 4 };
  assert.equal(hits(null, ar, { x: 52, y: 48 }, 3), true);
  assert.equal(hits(null, ar, { x: 80, y: 20 }, 3), false);
  const pen = { type: 'pen', lw: 2, points: [{ x: 0, y: 0 }, { x: 50, y: 0 }] };
  assert.equal(hits(null, pen, { x: 25, y: 2 }, 2), true);
});

test('üstteki şekil önce seçilir', () => {
  const a = rect({ fill: 'solid' }), b = rect({ fill: 'solid', x: 150 });
  assert.equal(shapeAt(null, [a, b], { x: 200, y: 150 }, 2), b);
});

test('taşıma: çizgi kontrol noktasıyla birlikte, kalem tüm noktalarıyla', () => {
  const ar = { type: 'arrow', head: 'curve', x1: 0, y1: 0, x2: 10, y2: 0, cx: 5, cy: 5 };
  moveShape(ar, 3, 4);
  assert.deepEqual([ar.x1, ar.y1, ar.x2, ar.cx, ar.cy], [3, 4, 13, 8, 9]);
  const pen = { type: 'pen', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] };
  moveShape(pen, 1, 1);
  assert.deepEqual(pen.points, [{ x: 2, y: 2 }, { x: 3, y: 3 }]);
});

test('köşeden boyutlandırma: karşı köşe sabit, ters çekince kutu ters dönmez; Shift kare', () => {
  const s = rect(); const orig = structuredClone(s);
  dragHandle(s, 'se', { x: 400, y: 250 }, orig, false);
  assert.deepEqual([s.x, s.y, s.w, s.h], [100, 100, 300, 150]);
  dragHandle(s, 'se', { x: 50, y: 50 }, orig, false); // karşı köşenin ötesine
  assert.deepEqual([s.x, s.y, s.w, s.h], [50, 50, 50, 50]);
  dragHandle(s, 'se', { x: 400, y: 200 }, orig, true);
  assert.equal(s.w, s.h, 'Shift: kare');
});

test('çizgi ucu sürükleme ve eğri ok tutamacı', () => {
  const ar = { type: 'arrow', head: 'end', x1: 0, y1: 0, x2: 100, y2: 0 };
  assert.equal(handles(ar).length, 2);
  dragHandle(ar, 'p2', { x: 50, y: 60 }, structuredClone(ar), false);
  assert.deepEqual([ar.x2, ar.y2], [50, 60]);
  const cv = { ...ar, head: 'curve', ...defaultControl(ar) };
  assert.equal(handles(cv).length, 3, 'eğri okta kontrol noktası da var');
});

test('Shift kilidi: 45° katları ve kare', () => {
  const q = constrain('line', { x: 0, y: 0 }, { x: 100, y: 8 });
  assert.ok(Math.abs(q.y) < 1e-9 && Math.abs(q.x - Math.hypot(100, 8)) < 1e-9);
  assert.deepEqual(constrain('box', { x: 0, y: 0 }, { x: -30, y: 10 }), { x: -30, y: 30 });
});

test('sınır kutusu: numara yarıçaptan, çizgi uçlarından', () => {
  assert.deepEqual(bounds(null, { type: 'step', x: 50, y: 50, r: 10 }), { x: 40, y: 40, w: 20, h: 20 });
  assert.deepEqual(bounds(null, { type: 'line', x1: 10, y1: 30, x2: 0, y2: 0 }), { x: 0, y: 0, w: 10, h: 30 });
});

const fakeCtx = { save() {}, restore() {}, measureText: (t) => ({ width: t.length * 10 }), font: '' };

test('metin köşeden ölçeklenir: karşı köşe sabit, yazı boyu oranla büyür', () => {
  const t = { type: 'text', x: 100, y: 100, size: 20, text: 'abcde', tstyle: 'outline' };
  const [nw, , , se] = handles(t, fakeCtx);
  assert.deepEqual([nw.x, nw.y], [100, 100]);
  const s = structuredClone(t);
  dragHandle(s, 'se', { x: se.x + (se.x - nw.x), y: se.y }, t, false, fakeCtx); // genişliği 2 katına çek
  assert.equal(s.size, 40, 'yazı boyu 2 kat');
  assert.deepEqual([s.x, s.y], [100, 100], 'sol üst sabit');
});

test('kalem çizgisi köşeden ölçeklenir', () => {
  const pen = { type: 'pen', points: [{ x: 0, y: 0 }, { x: 10, y: 20 }] };
  const s = structuredClone(pen);
  dragHandle(s, 'se', { x: 20, y: 40 }, pen, false, fakeCtx);
  assert.deepEqual(s.points, [{ x: 0, y: 0 }, { x: 20, y: 40 }]);
});

// Çizimi kaydeden sahte tuval: hangi kalınlıklar ve saydamlıkla çizildiğini görmek için.
function recCtx() {
  const log = { widths: [], alphas: [], fills: 0 };
  const st = [];
  const ctx = {
    globalAlpha: 1, lineWidth: 1, canvas: { width: 600, height: 400 },
    save() { st.push(ctx.globalAlpha); }, restore() { ctx.globalAlpha = st.pop(); },
    stroke() { log.widths.push(ctx.lineWidth); log.alphas.push(ctx.globalAlpha); },
    fill() { log.fills++; log.alphas.push(ctx.globalAlpha); },
    fillRect() { log.alphas.push(ctx.globalAlpha); },
  };
  for (const m of ['strokeRect', 'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'rect', 'roundRect', 'ellipse', 'setLineDash', 'clip', 'drawImage', 'translate', 'rotate', 'closePath', 'arc']) ctx[m] = () => {};
  return { ctx, log };
}
const wave = (n, step) => Array.from({ length: n }, (_, i) => ({ x: i * step, y: (i % 2) * 3 }));

test('kalem çeşitleri: fırça hızlı çizilen yerde incelir, keçeli kalındır, hepsi çizilir', () => {
  const pen = (pstyle, points) => { const { ctx, log } = recCtx(); drawShape(ctx, { type: 'pen', color: '#f00', lw: 4, pstyle, points }); return log; };
  const slow = pen('brush', wave(30, 2)), fast = pen('brush', wave(30, 40));
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(avg(slow.widths) > avg(fast.widths) * 1.5, `yavaş ${avg(slow.widths)} > hızlı ${avg(fast.widths)}`);
  assert.ok(pen('marker', wave(5, 10)).widths[0] > 4, 'keçeli düz kalemden kalın');
  for (const st of ['solid', 'neon', 'dotted', undefined]) assert.ok(pen(st, wave(5, 10)).widths.length > 0, String(st));
});

test('saydamlık şekle uygulanır; gizleme HER ZAMAN opak (saydam gizleme sırrı gösterirdi)', () => {
  const box = { x: 0, y: 0, w: 50, h: 50, lw: 2, color: '#f00', alpha: '0.4' };
  let r = recCtx(); drawShape(r.ctx, { ...box, type: 'rect', fill: 'solid' });
  assert.ok(r.log.alphas.every((a) => a <= 0.4 + 1e-9), JSON.stringify(r.log.alphas));
  r = recCtx(); drawShape(r.ctx, { ...box, type: 'redact' });
  assert.ok(r.log.alphas.length && r.log.alphas.every((a) => a === 1), JSON.stringify(r.log.alphas));
});

test('bulanıklaştır kutusu içinden yakalanır; her yazı tipinin çubukta adı var', () => {
  assert.equal(hits(null, { type: 'blur', x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 50 }, 4), true);
  for (const [k, f] of Object.entries(FONTS)) assert.ok(f.label && f.family && f.w, k);
});
