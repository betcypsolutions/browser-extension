// İşaretleme sahnesi: araç seçimi, fare ile çizme · seçme · taşıma · boyutlandırma, kısayollar.
// Şekillerin geometrisi/çizimi shapes.js'te, çubuk seçenekleri options.js'te,
// geri al/ileri al history.js'te.
import { $, gotoStage } from '../ui.js';
import {
  KIND, drawShape, drawSpotlight, blurPx, textFont, isLight, hits, shapeAt, rectFrom, constrain, defaultControl, bounds, moveShape, handles, dragHandle,
} from './shapes.js';
import { createHistory } from './history.js';
import { openTextInput } from './text-input.js';
import { initViewZoom, resetZoom, zoomKey } from './view-zoom.js';
import { FOR, opts, showOptions, valuesOf, initOptions, loadPrefs, savePrefs } from './options.js';

const annCanvas = $('annCanvas');
const annCtx = annCanvas.getContext('2d');
const history = createHistory();
let annBase = null;     // base Image
let annShapes = [];     // çizilen şekiller
let annCurrent = null;  // o an çizilen (henüz eklenmemiş) şekil
let annTool = 'pen';
let editing = null;      // yazısı o an kutuda düzenlenen metin şekli (tuvalde çizilmez)
let annLineW = 4;       // görsel boyutuna göre temel kalınlık
let selected = null;    // seçili şekil (annShapes içindeki nesnenin kendisi)
let drag = null;        // { mode: 'move', last } | { mode: 'resize', id, orig }
let onChange = null;    // şekiller değişince: otomatik gizleme etiketi şekillerden TÜRETİLİR

/** Şekil listesi her değiştiğinde (ekle · kaldır · geri/ileri al) çağrılır; alır: otomatik maskeler. */
export function onShapesChange(fn) { onChange = fn; }
function changed() { if (onChange) onChange(annShapes.filter((s) => s.auto)); }

// Tek harfli araç kısayolları. Harfler editor.html'deki ipuçlarında (<kbd>) da yazılı;
// biri değişirse öbürü de değişmeli.
const TOOL_KEYS = {
  v: 'select', p: 'pen', h: 'highlight', a: 'arrow', l: 'line', r: 'rect', o: 'ellipse', t: 'text', n: 'step', b: 'redact',
  s: 'spot', z: 'zoom', u: 'blur',
};
const TEXT_SCALE = { s: 0.7, m: 1, l: 1.5, xl: 2.2 };

// Boyutlar görselin genişliğine göre: 4K ekran görüntüsünde de 1 px'lik çizgi çıkmasın.
const lwFor = (wm) => Math.max(2, Math.round(annLineW * (wm / 2)));
const stepR = (wm) => Math.max(10, Math.round(annLineW * 4 * (wm / 2)));
const textSize = (ts) => Math.round(Math.max(14, annLineW * 4) * (TEXT_SCALE[ts] || 1));
/** Ekrandaki n CSS pikseli görselde kaç piksel (tutamaç/tolerans ekranda sabit boyutta kalsın). */
function px(n) { const r = annCanvas.getBoundingClientRect(); return r.width ? n * (annCanvas.width / r.width) : n; }

/**
 * Sıradaki adım numarası — ŞEKİLLERDEN TÜRETİLİR.
 * Ayrı bir sayaç tutulmuyor: sayaç geri almada azalmıyordu ve numaralar
 * atlıyordu (1·2·3 → geri al → 4). Türetilebilen bilgi saklanmaz.
 */
function nextStepNo() {
  return annShapes.filter((s) => s.type === 'step').length + 1;
}

/** Yeni şekil: o tipe uygulanan çubuk ayarlarıyla. */
function newShape(type, geom) {
  const s = { type, ...geom };
  for (const [name, list] of Object.entries(FOR)) if (list.includes(type) && name in opts) s[name] = opts[name];
  if (s.wm != null) s.lw = lwFor(s.wm);
  if (type === 'step') s.r = stepR(s.wm);
  if (type === 'text') s.size = textSize(s.tsize);
  if (type === 'arrow' && s.head === 'curve') Object.assign(s, defaultControl(s));
  return s;
}

/** Bir ayarı şekle uygula (o şekle uygulanıyorsa). Uygulandıysa true. */
function applyOpt(s, name, v) {
  if (!FOR[name] || !FOR[name].includes(s.type)) return false;
  s[name] = v;
  if (name === 'wm') { if (s.type === 'step') s.r = stepR(v); else s.lw = lwFor(v); }
  if (name === 'tsize') s.size = textSize(v);
  if (name === 'head' && v === 'curve' && s.cx == null) Object.assign(s, defaultControl(s));
  return true;
}

// ---------- seçim ----------

/**
 * Seçimi değiştirmenin TEK yolu. Seçim düşerken süren sürükleme de düşer: yoksa sürüklerken
 * Ctrl+Z / Delete / Esc sonrası fare hareketi null şekli taşımaya çalışıp hata veriyordu
 * (yan oturum incelemesi, 8 Ara 2026).
 */
function setSelected(s) {
  if (s !== selected) drag = null;
  selected = s;
}

function select(s) {
  setSelected(s);
  syncOptions();
  redrawAnn();
}

function syncOptions() {
  const kind = selected ? selected.type : annTool;
  showOptions(kind, selected ? valuesOf(selected) : opts);
}

function handleAt(p) {
  if (!selected) return null;
  const r = px(7);
  return handleSpots(selected).find((h) => Math.abs(p.x - h.x) <= r && Math.abs(p.y - h.y) <= r) || null;
}

function deleteSelected() {
  if (!selected) return;
  annShapes = annShapes.filter((s) => s !== selected);
  setSelected(null);
  pushHistory(); syncOptions(); redrawAnn();
}

function duplicateSelected() {
  if (!selected) return;
  const c = structuredClone(selected);
  delete c.auto;
  if (c.type === 'step') c.n = nextStepNo();
  moveShape(c, px(16), px(16));
  annShapes.push(c);
  pushHistory();
  select(c);
}

function nudge(dx, dy) {
  if (!selected) return;
  delete selected.auto;
  moveShape(selected, dx, dy);
  pushHistory(); redrawAnn();
}

// ---------- çizim ----------

/** Otomatik bulunan gizlemeleri kaldır (tek adım — Ctrl+Z geri getirir). */
export function clearAutoMasks() {
  if (!annShapes.some((x) => x.auto)) return;
  annShapes = annShapes.filter((x) => !x.auto);
  if (selected && selected.auto) setSelected(null);
  pushHistory();
  syncOptions();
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
    // Aynı boyda yeni görsel: türetilmiş önbellekler (gizlenmiş kaynak + bulanık kopyası) BİRLİKTE sıfırlanır —
    // yeniden hesaplanan anahtar eski metnin aynısı olabilir, anahtar görselin kimliğini taşımaz.
    srcKey = ''; blurKey = '';
    annCanvas.width = img.naturalWidth;
    annCanvas.height = img.naturalHeight;
    annShapes = (masks || []).map((m) => ({ type: 'redact', auto: true, kind: m.kind, x: m.x, y: m.y, w: m.w, h: m.h }));
    annCurrent = null; setSelected(null);
    history.reset(annShapes);
    changed();
    annLineW = Math.max(3, Math.round(img.naturalWidth / 300));
    redrawAnn();
    gotoStage('ann');
    resetZoom();
  };
  img.src = dataUrl;
}

/** İşaretlenmiş görsel — seçim çerçevesi OLMADAN (çıktıya tutamaç girmesin). */
export function annotatedDataUrl() {
  redrawAnn(false);
  const url = annCanvas.toDataURL('image/png');
  redrawAnn();
  return url;
}

function redrawAnn(withUi = true) {
  annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
  if (annBase) annCtx.drawImage(annBase, 0, 0, annCanvas.width, annCanvas.height);
  const all = annCurrent ? [...annShapes, annCurrent] : annShapes;
  const src = all.some((s) => ['spot', 'zoom', 'blur'].includes(s.type)) ? redactedSource(all) : null;
  const spots = all.filter((s) => s.type === 'spot');
  drawSpotlight(annCtx, spots, src, spots[0]?.sstyle === 'blur' ? blurredSource(src) : null); // işaretlemeler kararmasın: önce
  for (const s of all) if (s !== editing) drawShape(annCtx, s, src);
  if (withUi && selected) drawSelection(selected);
}

/** Spot dışı için gizlenmiş kaynağın bulanık kopyası; yalnız kaynak (gizlemeler/boyut) değişince yeniden üretilir. */
let blurCanvas = null, blurKey = '';
function blurredSource(src) {
  const px = blurPx(src.width, 'l'), key = srcKey + '|' + px;
  if (!blurCanvas) blurCanvas = document.createElement('canvas');
  if (key !== blurKey) {
    blurCanvas.width = src.width; blurCanvas.height = src.height;
    const g = blurCanvas.getContext('2d');
    g.filter = 'blur(' + px + 'px)'; g.drawImage(src, 0, 0);
    blurKey = key;
  }
  return blurCanvas;
}

/**
 * Görsel + BÜTÜN gizleme kutuları (dizideki sırası ne olursa olsun). Büyüteç/spot bundan okur:
 * gizlenen veri hiçbir yoldan büyütülüp ya da yeniden çizilip çıktıya giremez (KONTRATLAR E9).
 * Tek tuval yeniden kullanılır; yalnız gizleme listesi değişince yeniden çizilir.
 */
let srcCanvas = null, srcKey = '';
function redactedSource(all) {
  const redacts = all.filter((s) => s.type === 'redact');
  const key = annCanvas.width + 'x' + annCanvas.height + JSON.stringify(redacts.map((r) => [r.x, r.y, r.w, r.h]));
  if (!srcCanvas) srcCanvas = document.createElement('canvas');
  if (key !== srcKey || srcCanvas.width !== annCanvas.width) {
    srcCanvas.width = annCanvas.width; srcCanvas.height = annCanvas.height;
    const g = srcCanvas.getContext('2d');
    g.drawImage(annBase, 0, 0, annCanvas.width, annCanvas.height);
    for (const r of redacts) drawShape(g, r);
    srcKey = key;
  }
  return srcCanvas;
}

/** Çerçeve şeklin çizgisinin hemen DIŞINDA: ince şeklin rengini örtmesin (seçiliyken renk değişince görünsün). */
const frameGap = (s) => (KIND[s.type] === 'box' ? (s.lw || 0) / 2 : 0) + px(2);

/** Tutamaçların EKRANDAKİ yeri (çizim + yakalama aynı yeri kullanır): köşeler çerçeveye oturur. */
function handleSpots(s) {
  const e = frameGap(s);
  const D = { nw: [-1, -1], ne: [1, -1], sw: [-1, 1], se: [1, 1] };
  return handles(s, annCtx).map((h) => (D[h.id] ? { ...h, x: h.x + D[h.id][0] * e, y: h.y + D[h.id][1] * e } : h));
}

/** Seçim çerçevesi + tutamaçlar. Ekranda sabit boyutta görünsün diye px() ile ölçeklenir. */
function drawSelection(s) {
  // Çerçeve DÜZ ve ince, şeklin çizgisinin hemen DIŞINDA (frameGap); tutamaçlar onun köşelerinde.
  // Eskiden 5 px dışarıda ve kesikti: kesik çizgili kutuyla iki kesik çizgi üst üste biniyor,
  // tutamaçlar çerçeveye oturmuyordu (kullanıcı ekran görüntüsü, 8 Ara 2026). Tam sınıra koymak da
  // denendi: ince kutunun rengini örtüyordu (seçiliyken renk değişimi görünmüyordu, e2e yakaladı).
  // Ok/çizgide çerçeve yok: uç tutamaçları yeter.
  annCtx.save();
  annCtx.strokeStyle = '#4de3ff';
  annCtx.lineWidth = px(1.5);
  if (KIND[s.type] !== 'line') {
    const b = bounds(annCtx, s), e = frameGap(s);
    annCtx.strokeRect(b.x - e, b.y - e, b.w + e * 2, b.h + e * 2);
  }
  const r = px(5);
  for (const h of handleSpots(s)) {
    annCtx.beginPath();
    if (h.id === 'c') annCtx.arc(h.x, h.y, r, 0, Math.PI * 2);
    else annCtx.rect(h.x - r, h.y - r, r * 2, r * 2);
    annCtx.fillStyle = '#fff'; annCtx.fill();
    annCtx.lineWidth = px(1.5); annCtx.stroke();
  }
  annCtx.restore();
}

function annPos(e) {
  const r = annCanvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (annCanvas.width / r.width),
    y: (e.clientY - r.top) * (annCanvas.height / r.height),
  };
}

/** Değişikliği geçmişe yaz (ekleme · silme · taşıma · ayar hepsi aynı yoldan). */
function pushHistory() { history.push(annShapes); changed(); }
function applyHistory(list) {
  if (!list) return;
  annShapes = list;
  setSelected(null); // eski seçim artık listede olmayan bir kopyayı gösterirdi
  syncOptions(); redrawAnn(); changed();
}
/** Yeni şekli ekle ve SEÇ: hemen taşınabilsin/boyutlansın/rengi değişsin (kalem hariç: her çizgide çerçeve gürültü). */
function commitShape(s) {
  annShapes.push(s); pushHistory();
  if (KIND[s.type] === 'path') redrawAnn(); else select(s);
}
function annUndo() { applyHistory(history.undo()); }
function annRedo() { applyHistory(history.redo()); }

/** Yerleşik şekli sürüklemeye başla (seçim aracı · metin/numara aracında kendi tipi). */
function startMove(e, s, p) {
  e.preventDefault();
  const again = s === selected; // seçili şekle yeniden tık (sürüklemeden) → alttakine geç
  select(s);
  drag = { mode: 'move', last: p, at: p, again, moved: false };
  annCanvas.setPointerCapture(e.pointerId);
}

function onPointerDown(e) {
  if (e.button !== 0) return;
  const p = annPos(e);
  const tol = px(6);

  // Seçili şeklin TUTAMACI her araçta boyutlandırır (yeni çizdiğini hemen büyüt/küçült).
  // GÖVDESİ yalnız Seç aracında (ve metin/numarada) taşır: çizim aracında yeni şekil, az önce
  // çizilenin içinden başlayabilmeli (ör. dolu kutunun içinden ok). Seç aracında seçili şekil,
  // üstünde başka şekil olsa da önceliklidir — iç içe şekillerde seçtiğin kaçmasın.
  if (selected) {
    const h = handleAt(p);
    if (h) {
      e.preventDefault();
      // Tutulan nokta ile gerçek köşe arasındaki fark korunur: köşe imlece SIÇRAMAZ.
      const real = handles(selected, annCtx).find((x) => x.id === h.id);
      drag = { mode: 'resize', id: h.id, off: { x: p.x - real.x, y: p.y - real.y }, orig: structuredClone(selected), moved: false };
      annCanvas.setPointerCapture(e.pointerId);
      return;
    }
    const bodyMoves = annTool === 'select' || KIND[selected.type] === 'point';
    if (bodyMoves && hits(annCtx, selected, p, tol)) { startMove(e, selected, p); return; }
  }
  if (annTool === 'select') {
    const hit = shapeAt(annCtx, annShapes, p, tol);
    if (hit) startMove(e, hit, p); else select(null);
    return;
  }

  // TAŞIMA kısayolu: metin/numara aracında kendi tipinin ÜSTÜNE basmak onu sürükler
  // (yanlış yere konan yazı için geri al-baştan yaz gerekmesin). Boş alana basmak yenisini ekler.
  if (annTool === 'text' || annTool === 'step') {
    const hit = shapeAt(annCtx, annShapes, p, tol, (s) => s.type === annTool);
    if (hit) { startMove(e, hit, p); return; }
  }
  if (selected) select(null);

  if (annTool === 'text') {
    e.preventDefault();
    const s = newShape('text', { x: p.x, y: p.y, text: '' });
    openTextInput(textLook(s), (text) => commitShape({ ...s, text }));
    return;
  }
  if (annTool === 'step') {
    // Numara ŞEKİLLERDEN TÜRETİLİR, ayrı bir sayaçta tutulmaz (geri almada atlamasın).
    commitShape(newShape('step', { x: p.x, y: p.y, n: nextStepNo() }));
    return;
  }
  annCanvas.setPointerCapture(e.pointerId);
  if (KIND[annTool] === 'path') annCurrent = newShape(annTool, { points: [p] });
  else annCurrent = { ...newShape(annTool, { x1: p.x, y1: p.y, x2: p.x, y2: p.y, x: p.x, y: p.y, w: 0, h: 0 }), _a: p };
  redrawAnn();
}

function onPointerMove(e) {
  const p = annPos(e);
  if (drag && !selected) drag = null; // emniyet: sahipsiz sürükleme
  if (drag) {
    if (drag.mode === 'move') { moveShape(selected, p.x - drag.last.x, p.y - drag.last.y); drag.last = p; }
    else dragHandle(selected, drag.id, { x: p.x - drag.off.x, y: p.y - drag.off.y }, drag.orig, e.shiftKey, annCtx);
    drag.moved = true;
    redrawAnn();
    return;
  }
  if (!annCurrent) { updateCursor(p); return; }
  const k = KIND[annCurrent.type];
  const q = e.shiftKey && k !== 'path' ? constrain(k, annCurrent._a, p) : p;
  if (k === 'path') annCurrent.points.push(p);
  else if (k === 'line') {
    annCurrent.x2 = q.x; annCurrent.y2 = q.y;
    if (annCurrent.head === 'curve') Object.assign(annCurrent, defaultControl(annCurrent));
  } else Object.assign(annCurrent, rectFrom(annCurrent._a, q));
  redrawAnn();
}

const RESIZE_CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' };
/** İmleç ne olacağını söylesin: tutamaç → boyutlandır, şekil → taşı. */
function updateCursor(p) {
  let c = 'crosshair';
  const h = handleAt(p);
  if (h) c = RESIZE_CURSOR[h.id] || 'grab';
  else if (selected && (annTool === 'select' || KIND[selected.type] === 'point') && hits(annCtx, selected, p, px(6))) c = 'move';
  else if (annTool === 'select') {
    c = shapeAt(annCtx, annShapes, p, px(6)) ? 'move' : 'default';
  } else if ((annTool === 'text' || annTool === 'step') && shapeAt(annCtx, annShapes, p, px(6), (s) => s.type === annTool)) {
    c = 'move';
  }
  annCanvas.style.cursor = c;
}

function finishAnn() {
  // Taşıma/boyutlandırma bitti: şekil zaten listede, yeni hâli yazılı. Geçmişe YAZILIR —
  // "geri al" taşımayı geri alır, şekli silmez.
  if (drag) {
    const { moved, again, at } = drag; drag = null;
    if (!moved) { if (again) selectBelow(at); return; }
    // Taşınan/boyutlanan otomatik maske artık kullanıcının kutusu: "N alan gizlendi" etiketi
    // yalnız DOKUNULMAMIŞ otomatik kutuları saysın (kutu artık o veriyi örtmüyor olabilir).
    delete selected.auto;
    // Sıfıra indirilmiş kutu görünmez ama sayılırdı → sil. Tek noktaya çökmüş kalem de.
    const b = bounds(annCtx, selected);
    const collapsed = KIND[selected.type] === 'box' ? (selected.w < 2 || selected.h < 2)
      : KIND[selected.type] === 'path' && b.w < 2 && b.h < 2;
    if (collapsed) {
      annShapes = annShapes.filter((x) => x !== selected);
      setSelected(null);
      syncOptions();
    }
    pushHistory(); redrawAnn();
    return;
  }
  if (!annCurrent) return;
  const s = annCurrent; annCurrent = null;
  delete s._a;
  const k = KIND[s.type];
  const tinyBox = k === 'box' && (s.w < 4 || s.h < 4);
  // Gizle aracıyla mevcut kutuya TIKLAMAK (sürüklemeden) = kaldır (yanlış alarm).
  if (s.type === 'redact' && tinyBox) {
    const hit = shapeAt(annCtx, annShapes, { x: s.x, y: s.y }, 0, (x) => x.type === 'redact');
    if (hit) { annShapes = annShapes.filter((x) => x !== hit); pushHistory(); }
    redrawAnn();
    return;
  }
  const tinyLine = k === 'line' && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 5;
  const tinyPath = k === 'path' && s.points.length < 2;
  if (!tinyBox && !tinyLine && !tinyPath) commitShape(s);
  else redrawAnn();
}

/**
 * Seçili şekle sürüklemeden yeniden tıklamak: aynı noktadaki BİR ALTTAKİ şekli seçer
 * (en alttan sonra yine en üste döner). Üst üste binen şekillerde istenen bulunur.
 */
function selectBelow(p) {
  const under = annShapes.filter((s) => hits(annCtx, s, p, px(6))).reverse(); // üstten alta
  if (under.length < 2) return;
  select(under[(under.indexOf(selected) + 1) % under.length]);
}

/** Seçili şekli en öne / en arkaya al. */
function reorder(front) {
  annShapes = annShapes.filter((s) => s !== selected);
  if (front) annShapes.push(selected); else annShapes.unshift(selected);
  pushHistory(); redrawAnn();
}

/** Çift tık: metni yerinde düzenle. Boşaltılırsa silinir. */
function onDoubleClick(e) {
  // Yalnız seç/metin aracında: başka araçta çift tığın iki tıkı önce şekil ekliyordu (ör. iki numara).
  if (annTool !== 'select' && annTool !== 'text') return;
  const s = shapeAt(annCtx, annShapes, annPos(e), px(4), (x) => x.type === 'text');
  if (!s) return;
  select(s);
  editing = s; redrawAnn(); // düzenlenen yazı altta çift görünmesin
  openTextInput(textLook(s), (text) => {
    if (text) s.text = text; else { annShapes = annShapes.filter((x) => x !== s); setSelected(null); }
    pushHistory(); syncOptions(); redrawAnn();
  }, s.text, () => { editing = null; redrawAnn(); });
}

/** Yazı kutusunun görünüşü: şeklin kendisi, ekran ölçeğinde (yakınlaştırma dahil), tuvaldeki yerinde. */
function textLook(s) {
  const r = annCanvas.getBoundingClientRect(), k = r.width / annCanvas.width;
  const size = s.size * k;
  const label = s.tstyle === 'label';
  return {
    left: r.left + s.x * k, top: r.top + s.y * k, lineHeight: Math.round(size * 1.15),
    font: textFont({ ...s, size }),
    color: label ? (isLight(s.color) ? '#111' : '#fff') : s.color,
    bg: label ? s.color : null,
  };
}

function selectTool(tool) {
  annTool = tool;
  if (tool !== 'select') setSelected(null); // Seç'e geçince az önce çizilen seçili kalsın
  document.body.dataset.tool = tool;
  document.querySelectorAll('.tool').forEach((x) => { const on = x.dataset.tool === tool; x.classList.toggle('active', on); x.setAttribute('aria-pressed', String(on)); });
  annCanvas.style.cursor = tool === 'select' ? 'default' : 'crosshair';
  syncOptions();
  redrawAnn();
  savePrefs(annTool);
}

/** Önizleme (renk seçicide sürüklerken): geçmiş ve kayıt YOK — bırakınca pickOption bir kez yazar. */
function previewOption(name, v) {
  opts[name] = v;
  if (selected) applyOpt(selected, name, v);
  syncOptions(); redrawAnn();
}

/** Çubuktan bir ayar seçildi: seçili şekil varsa ona da uygulanır, yeni şekiller için hatırlanır. */
function pickOption(name, v) {
  opts[name] = v;
  if (selected && applyOpt(selected, name, v)) { pushHistory(); redrawAnn(); }
  syncOptions();
  savePrefs(annTool);
}

/**
 * İşaretleme sahnesinin kısayolları. İşlediyse true döner.
 * Odak kontrolü (input'ta yazarken devre dışı) çağıranda yapılır.
 */
export function handleAnnotateKey(e) {
  const mod = e.ctrlKey || e.metaKey;
  const k = (e.key || '').toLowerCase();
  if (zoomKey(e)) return true;
  if (selected && !mod && (e.key === ']' || e.key === '[')) { e.preventDefault(); reorder(e.key === ']'); return true; }
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) annRedo(); else annUndo(); return true; }
  if (mod && k === 'y') { e.preventDefault(); annRedo(); return true; }
  if (mod && k === 'd' && selected) { e.preventDefault(); duplicateSelected(); return true; }
  if (selected && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); deleteSelected(); return true; }
  if (selected && e.key === 'Escape') { e.preventDefault(); select(null); return true; }
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (selected && ARROWS[e.key]) {
    e.preventDefault();
    const step = Math.max(1, Math.round(px(e.shiftKey ? 10 : 1))); // ekran pikseli kadar
    nudge(ARROWS[e.key][0] * step, ARROWS[e.key][1] * step);
    return true;
  }
  if (!mod && !e.altKey && !e.shiftKey && TOOL_KEYS[k]) { selectTool(TOOL_KEYS[k]); return true; }
  return false;
}

export async function initAnnotate() {
  document.querySelectorAll('.tool').forEach((b) => { b.onclick = () => selectTool(b.dataset.tool); });
  initOptions(pickOption, previewOption);
  $('undoBtn').onclick = annUndo;
  $('redoBtn').onclick = annRedo;

  annCanvas.addEventListener('pointerdown', onPointerDown);
  annCanvas.addEventListener('pointermove', onPointerMove);
  annCanvas.addEventListener('pointerup', finishAnn);
  annCanvas.addEventListener('pointercancel', finishAnn);
  annCanvas.addEventListener('dblclick', onDoubleClick);
  initViewZoom();
  // Gömülü yazı tipleri ilk kullanımda yüklenir; yüklenmeden çizilen yazı yedek yazı tipiyle kalırdı.
  document.fonts.addEventListener('loadingdone', () => redrawAnn());

  const saved = await loadPrefs();
  selectTool(saved && document.querySelector(`.tool[data-tool="${saved}"]`) ? saved : annTool);
}
