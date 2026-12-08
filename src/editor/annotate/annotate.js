// İşaretleme sahnesi: araç seçimi, fare ile çizme/taşıma, kısayollar.
// Şekillerin çizimi/yakalanması shapes.js'te, geri al/ileri al history.js'te.
import { $, gotoStage } from '../ui.js';
import { drawShape, hitMovable, hitRedact, rectFrom } from './shapes.js';
import { createHistory } from './history.js';
import { openTextInput } from './text-input.js';

const annCanvas = $('annCanvas');
const annCtx = annCanvas.getContext('2d');
const history = createHistory();
let annBase = null;     // base Image
let annShapes = [];     // çizilen şekiller
let annCurrent = null;  // o an sürüklenen şekil
let annTool = 'pen';
let annColor = '#ef4444';
let annLineW = 4;        // görsel boyutuna göre temel kalınlık
let annWidthMult = 2;    // 1 ince · 2 orta · 3.5 kalın
let annDrag = null;      // sürüklenen yerleşik şekil { shape, dx, dy }
let onChange = null;     // şekiller değişince: otomatik gizleme etiketi şekillerden TÜRETİLİR

/** Şekil listesi her değiştiğinde (ekle · kaldır · geri/ileri al) çağrılır; alır: otomatik maskeler. */
export function onShapesChange(fn) { onChange = fn; }
function changed() { if (onChange) onChange(annShapes.filter((s) => s.auto)); }

// Tek harfli araç kısayolları. Harfler editor.html'deki ipuçlarında (<kbd>) da yazılı;
// biri değişirse öbürü de değişmeli.
const TOOL_KEYS = {
  p: 'pen', h: 'highlight', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text', n: 'step', b: 'redact',
};

function lwNow() { return Math.max(2, Math.round(annLineW * (annWidthMult / 2))); }

/**
 * Sıradaki adım numarası — ŞEKİLLERDEN TÜRETİLİR.
 * Ayrı bir sayaç tutulmuyor: sayaç geri almada azalmıyordu ve numaralar
 * atlıyordu (1·2·3 → geri al → 4). Türetilebilen bilgi saklanmaz.
 */
function nextStepNo() {
  return annShapes.filter((s) => s.type === 'step').length + 1;
}

/** Otomatik bulunan gizlemeleri kaldır (tek adım — Ctrl+Z geri getirir). */
export function clearAutoMasks() {
  if (!annShapes.some((x) => x.auto)) return;
  annShapes = annShapes.filter((x) => !x.auto);
  pushHistory();
  redrawAnn();
}

/**
 * Görseli yükle, tarihi sıfırla, sahneye geç.
 * masks: otomatik bulunan hassas alanlar ({x,y,w,h} görsel pikseli). TEK adım olarak
 * eklenir: Ctrl+Z hepsini birden açar; tek bir yanlış alarm Gizle aracıyla tıklanıp kaldırılır.
 */
export function openAnnotate(dataUrl, masks) {
  const img = new Image();
  img.onload = () => {
    annBase = img;
    annCanvas.width = img.naturalWidth;
    annCanvas.height = img.naturalHeight;
    annShapes = (masks || []).map((m) => ({ type: 'redact', auto: true, kind: m.kind, x: m.x, y: m.y, w: m.w, h: m.h }));
    annCurrent = null; annDrag = null;
    history.reset(annShapes);
    changed();
    annLineW = Math.max(3, Math.round(img.naturalWidth / 300));
    redrawAnn();
    gotoStage('ann');
  };
  img.src = dataUrl;
}

/** İşaretlenmiş görsel (ekranda görünen hâli). */
export function annotatedDataUrl() {
  return annCanvas.toDataURL('image/png');
}

function redrawAnn() {
  annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
  if (annBase) annCtx.drawImage(annBase, 0, 0, annCanvas.width, annCanvas.height);
  for (const s of annShapes) drawShape(annCtx, s);
  if (annCurrent) drawShape(annCtx, annCurrent);
}

function annPos(e) {
  const r = annCanvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (annCanvas.width / r.width),
    y: (e.clientY - r.top) * (annCanvas.height / r.height),
  };
}

/** Değişikliği geçmişe yaz (ekleme · silme · taşıma hepsi aynı yoldan). */
function pushHistory() { history.push(annShapes); changed(); }
function applyHistory(list) { if (!list) return; annShapes = list; redrawAnn(); changed(); }
function commitShape(s) { annShapes.push(s); pushHistory(); redrawAnn(); }
function annUndo() { applyHistory(history.undo()); }
function annRedo() { applyHistory(history.redo()); }

function onPointerDown(e) {
  if (e.button !== 0) return;
  const p = annPos(e);

  // TAŞIMA — yerleşik bir yazının/numaranın ÜSTÜNE basıldıysa yenisini
  // eklemek yerine onu sürükle. Yazı bir kez konunca yeri değiştirilemiyordu;
  // yanlış yere konan yazı için tek çare geri alıp baştan yazmaktı.
  // Ayrı bir "taşı" aracı eklenmedi: üstüne basmak yeterince açık bir niyet,
  // boş alana basmak eskisi gibi yeni şekil ekliyor.
  if (annTool === 'text' || annTool === 'step') {
    const hit = hitMovable(annCtx, annShapes, p);
    if (hit) {
      e.preventDefault();
      annDrag = { shape: hit, dx: p.x - hit.x, dy: p.y - hit.y };
      annCanvas.setPointerCapture(e.pointerId);
      return;
    }
  }

  if (annTool === 'text') {
    e.preventDefault();
    openTextInput(e, (text) => {
      const size = Math.max(14, Math.round(annLineW * 4 * (annWidthMult / 2)));
      commitShape({ type: 'text', x: p.x, y: p.y, text, color: annColor, size });
    });
    return;
  }
  if (annTool === 'step') {
    // Numara ŞEKİLLERDEN TÜRETİLİR, ayrı bir sayaçta tutulmaz.
    // Eskiden `annStepN += 1` vardı ve `annUndo` onu azaltmıyordu: 1·2·3 koyup
    // geri alınca sıradaki numara 3 değil 4 oluyordu, numaralar atlıyordu.
    // Sayaç zaten türetilebilir bir bilgiydi; saklandığı için şekil listesiyle
    // ayrışabiliyordu.
    commitShape({ type: 'step', x: p.x, y: p.y, n: nextStepNo(), color: annColor, r: Math.max(12, annLineW * 4) });
    return;
  }
  annCanvas.setPointerCapture(e.pointerId);
  const lw = lwNow();
  if (annTool === 'pen' || annTool === 'highlight') annCurrent = { type: annTool, color: annColor, lw, points: [p] };
  else annCurrent = { type: annTool, color: annColor, lw, _a: p, x1: p.x, y1: p.y, x2: p.x, y2: p.y, x: p.x, y: p.y, w: 0, h: 0 };
  redrawAnn();
}

function onPointerMove(e) {
  // Taşıma çizimden ÖNCE: sürüklenen yerleşik şekil varsa onu konumlandır.
  if (annDrag) {
    const q = annPos(e);
    annDrag.shape.x = q.x - annDrag.dx;
    annDrag.shape.y = q.y - annDrag.dy;
    redrawAnn();
    return;
  }
  if (!annCurrent) return;
  const p = annPos(e);
  if (annCurrent.type === 'pen' || annCurrent.type === 'highlight') annCurrent.points.push(p);
  else if (annCurrent.type === 'arrow') { annCurrent.x2 = p.x; annCurrent.y2 = p.y; }
  else { const r = rectFrom(annCurrent._a, p); annCurrent.x = r.x; annCurrent.y = r.y; annCurrent.w = r.w; annCurrent.h = r.h; }
  redrawAnn();
}

function finishAnn() {
  // Taşıma bitti: şekil zaten `annShapes` içinde ve yeni konumu yazılı.
  // `commitShape` çağrılmaz (yeni şekil eklenmedi) ama tarihe YAZILIR —
  // böylece "geri al" taşımayı geri alır, şekli silmez.
  if (annDrag) { annDrag = null; pushHistory(); return; }
  if (!annCurrent) return;
  const s = annCurrent; annCurrent = null;
  const isBox = s.type === 'rect' || s.type === 'redact' || s.type === 'ellipse';
  const tinyBox = isBox && (s.w < 4 || s.h < 4);
  // Gizle aracıyla mevcut kutuya TIKLAMAK (sürüklemeden) = kaldır (yanlış alarm).
  if (s.type === 'redact' && tinyBox) {
    const i = hitRedact(annShapes, s._a);
    if (i >= 0) { annShapes.splice(i, 1); pushHistory(); }
    redrawAnn();
    return;
  }
  const tinyArrow = s.type === 'arrow' && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 5;
  const tinyLine = (s.type === 'pen' || s.type === 'highlight') && s.points.length < 2;
  if (!tinyBox && !tinyArrow && !tinyLine) commitShape(s);
  else redrawAnn();
}
// Seçili olan yalnız renkle değil aria-pressed ile de belli (ekran okuyucu).
function setPressed(el, on) { el.classList.toggle('active', on); el.setAttribute('aria-pressed', String(on)); }

function selectTool(tool) {
  annTool = tool;
  document.body.dataset.tool = tool; // araç çubuğu seçili aracın ayarlarını gösterir (css/annotate.css)
  document.querySelectorAll('.tool').forEach((x) => setPressed(x, x.dataset.tool === tool));
}

/**
 * İşaretleme sahnesinin kısayolları. İşlediyse true döner.
 * Odak kontrolü (input'ta yazarken devre dışı) çağıranda yapılır.
 */
export function handleAnnotateKey(e) {
  const mod = e.ctrlKey || e.metaKey;
  const k = (e.key || '').toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) annRedo(); else annUndo(); return true; }
  if (mod && k === 'y') { e.preventDefault(); annRedo(); return true; }
  if (!mod && !e.altKey && !e.shiftKey && TOOL_KEYS[k]) { selectTool(TOOL_KEYS[k]); return true; }
  return false;
}

export function initAnnotate() {
  document.body.dataset.tool = annTool;
  document.querySelectorAll('.tool').forEach((b) => { b.onclick = () => selectTool(b.dataset.tool); });
  document.querySelectorAll('.sw').forEach((b) => {
    b.onclick = () => {
      annColor = b.dataset.color;
      document.querySelectorAll('.sw').forEach((x) => setPressed(x, x === b));
    };
  });
  document.querySelectorAll('.w').forEach((b) => {
    b.onclick = () => {
      annWidthMult = parseFloat(b.dataset.w);
      document.querySelectorAll('.w').forEach((x) => setPressed(x, x === b));
    };
  });
  $('undoBtn').onclick = annUndo;
  $('redoBtn').onclick = annRedo;

  annCanvas.addEventListener('pointerdown', onPointerDown);
  annCanvas.addEventListener('pointermove', onPointerMove);
  annCanvas.addEventListener('pointerup', finishAnn);
  annCanvas.addEventListener('pointercancel', finishAnn);
}
