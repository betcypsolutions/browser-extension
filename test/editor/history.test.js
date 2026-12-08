import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../../src/editor/annotate/history.js';

test('geri al / ileri al: adım adım, yeni iş ileri dalını keser, kayıt kopyadır', () => {
  const h = createHistory();
  h.reset([]);
  const list = [{ type: 'step', x: 1, y: 1 }];
  h.push(list);
  list[0].x = 50; h.push(list);                      // taşıma
  assert.equal(h.undo()[0].x, 1);                    // taşıma geri alındı, şekil SİLİNMEDİ
  assert.deepEqual(h.undo(), []);
  assert.equal(h.undo(), null);                      // daha geri yok
  assert.equal(h.redo().length, 1);
  h.push([{ type: 'rect' }]);                        // yeni iş → ileri dal kesilir
  assert.equal(h.redo(), null);
  list[0].x = 999;                                   // dışarıdaki liste değişse de geçmiş bozulmaz
  assert.equal(h.undo()[0].x, 1);
});

test('otomatik gizlemeyle açılış ayrı bir adım: Ctrl+Z hepsini açar', () => {
  const h = createHistory();
  h.reset([{ type: 'redact', auto: true }]);
  assert.deepEqual(h.undo(), []);
});
