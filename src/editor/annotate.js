// İşaretleme + bulanıklaştırma sahnesi: araçlar, çizim, taşıma, metin girişi,
// geri al / ileri al ve bu sahnenin klavye kısayolları.
import { $, gotoStage } from './ui.js';

const annCanvas = $('annCanvas');
const annCtx = annCanvas.getContext('2d');
let annBase = null;     // base Image
let annShapes = [];     // çizilen şekiller (undo için tutulur)
let annCurrent = null;  // o an sürüklenen şekil
let annTool = 'pen';
let annColor = '#ef4444';
let annLineW = 4;        // görsel boyutuna göre temel kalınlık
let annWidthMult = 2;    // 1 ince · 2 orta · 3.5 kalın
let annHistory = [[]];   // geri/ileri al — her adımın anlık görüntüsü
let annHistIdx = 0;      // tarihte bulunduğumuz nokta
let annDrag = null;      // sürüklenen yerleşik şekil { shape, dx, dy }

// Tek harfli araç kısayolları. Harfler editor.html'deki title'larda da yazılı;
// biri değişirse öbürü de değişmeli.
const TOOL_KEYS = {
  p: 'pen', h: 'highlight', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text', n: 'step', b: 'blur',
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

/**
 * Verilen noktadaki taşınabilir şekil (üstteki önce). Yalnız NOKTASAL şekiller
 * taşınır: yazı ve numara. Kalem/ok/kutu gibi sürüklenerek çizilenlerin
 * taşınması ayrı bir iş (hepsinin noktalarını kaydırmak gerekir).
 */
function hitMovable(p) {
  for (let i = annShapes.length - 1; i >= 0; i--) {
    const s = annShapes[i];
    if (s.type === 'step') {
      if (Math.hypot(p.x - s.x, p.y - s.y) <= s.r) return s;
    } else if (s.type === 'text') {
      annCtx.font = '600 ' + s.size + 'px system-ui, sans-serif';
      const w = annCtx.measureText(s.text).width;
      // `textBaseline = 'top'` ile çizildiği için kutu y'den AŞAĞI doğru.
      if (p.x >= s.x && p.x <= s.x + w && p.y >= s.y && p.y <= s.y + s.size) return s;
    }
  }
  return null;
}

/** Görseli yükle, tarihi sıfırla, sahneye geç. */
export function openAnnotate(dataUrl) {
  const img = new Image();
  img.onload = () => {
    annBase = img;
    annCanvas.width = img.naturalWidth;
    annCanvas.height = img.naturalHeight;
    annShapes = []; annCurrent = null; annDrag = null;
    annHistory = [[]]; annHistIdx = 0;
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
  for (const s of annShapes) drawShape(s);
  if (annCurrent) drawShape(annCurrent);
}

function drawShape(s) {
  annCtx.save();
  if (s.type === 'blur') {
    annCtx.beginPath(); annCtx.rect(s.x, s.y, s.w, s.h); annCtx.clip();
    annCtx.filter = 'blur(' + Math.max(6, Math.round(annCanvas.width / 110)) + 'px)';
    if (annBase) annCtx.drawImage(annBase, 0, 0, annCanvas.width, annCanvas.height);
  } else if (s.type === 'rect') {
    annCtx.strokeStyle = s.color; annCtx.lineWidth = s.lw;
    annCtx.strokeRect(s.x, s.y, s.w, s.h);
  } else if (s.type === 'ellipse') {
    annCtx.strokeStyle = s.color; annCtx.lineWidth = s.lw;
    annCtx.beginPath();
    annCtx.ellipse(s.x + s.w / 2, s.y + s.h / 2, Math.max(1, s.w / 2), Math.max(1, s.h / 2), 0, 0, Math.PI * 2);
    annCtx.stroke();
  } else if (s.type === 'arrow') {
    drawArrow(s.x1, s.y1, s.x2, s.y2, s.color, s.lw);
  } else if (s.type === 'pen' || s.type === 'highlight') {
    if (s.type === 'highlight') { annCtx.globalAlpha = 0.35; annCtx.lineWidth = s.lw * 5; }
    else annCtx.lineWidth = s.lw;
    annCtx.strokeStyle = s.color; annCtx.lineCap = 'round'; annCtx.lineJoin = 'round';
    annCtx.beginPath();
    s.points.forEach((p, i) => (i ? annCtx.lineTo(p.x, p.y) : annCtx.moveTo(p.x, p.y)));
    annCtx.stroke();
  } else if (s.type === 'text') {
    annCtx.font = '600 ' + s.size + 'px system-ui, sans-serif';
    annCtx.textBaseline = 'top';
    annCtx.lineWidth = Math.max(2, s.size / 7); annCtx.strokeStyle = 'rgba(0,0,0,0.85)';
    annCtx.strokeText(s.text, s.x, s.y);
    annCtx.fillStyle = s.color; annCtx.fillText(s.text, s.x, s.y);
  } else if (s.type === 'step') {
    annCtx.beginPath(); annCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    annCtx.fillStyle = s.color; annCtx.fill();
    annCtx.lineWidth = Math.max(2, s.r / 8); annCtx.strokeStyle = '#fff'; annCtx.stroke();
    annCtx.fillStyle = '#fff'; annCtx.font = '700 ' + Math.round(s.r * 1.2) + 'px system-ui, sans-serif';
    annCtx.textAlign = 'center'; annCtx.textBaseline = 'middle';
    annCtx.fillText(String(s.n), s.x, s.y + 1);
  }
  annCtx.restore();
}

function drawArrow(x1, y1, x2, y2, color, lw) {
  const head = Math.max(10, lw * 3.2);
  const ang = Math.atan2(y2 - y1, x2 - x1);
  annCtx.strokeStyle = color; annCtx.fillStyle = color;
  annCtx.lineWidth = lw; annCtx.lineCap = 'round';
  annCtx.beginPath(); annCtx.moveTo(x1, y1); annCtx.lineTo(x2, y2); annCtx.stroke();
  annCtx.beginPath(); annCtx.moveTo(x2, y2);
  annCtx.lineTo(x2 - head * Math.cos(ang - Math.PI / 6), y2 - head * Math.sin(ang - Math.PI / 6));
  annCtx.lineTo(x2 - head * Math.cos(ang + Math.PI / 6), y2 - head * Math.sin(ang + Math.PI / 6));
  annCtx.closePath(); annCtx.fill();
}

function annPos(e) {
  const r = annCanvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (annCanvas.width / r.width),
    y: (e.clientY - r.top) * (annCanvas.height / r.height),
  };
}
function rectFrom(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

// ─────────────────────────────────────────────────────────────────────────
// GERİ AL / İLERİ AL — ANLIK GÖRÜNTÜ tabanlı, şekil yığını değil.
//
// Eski hâli `annShapes.pop()` / `annRedo.push()` idi: yığın ŞEKİL tutuyordu,
// İŞLEM değil. Sonucu, şekil EKLEMEK dışındaki hiçbir değişikliğin geri
// alınamamasıydı — bir yazıyı taşıdığında "geri al" onu eski yerine
// döndürmüyor, tamamen SİLİYORDU. Yani düzeltme yapınca kaldığın yerden
// devam edemiyordun.
//
// Anlık görüntüde her değişiklik (ekleme · taşıma · ileride düzenleme) aynı
// biçimde kaydedilir; geri al yalnızca bir adım geri gider. Şekiller birkaç
// düzine küçük nesne olduğu için kopyalamanın maliyeti yok.
// ─────────────────────────────────────────────────────────────────────────
function cloneShapes(list) {
  return list.map((s) => (s.points ? { ...s, points: s.points.map((p) => ({ ...p })) } : { ...s }));
}
/** Değişikliği tarihe yaz. İleri-al dalı varsa (geri alıp yeni iş yapıldıysa) kesilir. */
function pushHistory() {
  annHistory.length = annHistIdx + 1;
  annHistory.push(cloneShapes(annShapes));
  annHistIdx = annHistory.length - 1;
}
function applyHistory() {
  annShapes = cloneShapes(annHistory[annHistIdx]);
  redrawAnn();
}
function commitShape(s) { annShapes.push(s); pushHistory(); redrawAnn(); }
function annUndo() { if (annHistIdx <= 0) return; annHistIdx -= 1; applyHistory(); }
function annRedo() { if (annHistIdx >= annHistory.length - 1) return; annHistIdx += 1; applyHistory(); }

function onPointerDown(e) {
  if (e.button !== 0) return;
  const p = annPos(e);

  // TAŞIMA — yerleşik bir yazının/numaranın ÜSTÜNE basıldıysa yenisini
  // eklemek yerine onu sürükle. Yazı bir kez konunca yeri değiştirilemiyordu;
  // yanlış yere konan yazı için tek çare geri alıp baştan yazmaktı.
  // Ayrı bir "taşı" aracı eklenmedi: üstüne basmak yeterince açık bir niyet,
  // boş alana basmak eskisi gibi yeni şekil ekliyor.
  if (annTool === 'text' || annTool === 'step') {
    const hit = hitMovable(p);
    if (hit) {
      e.preventDefault();
      annDrag = { shape: hit, dx: p.x - hit.x, dy: p.y - hit.y };
      annCanvas.setPointerCapture(e.pointerId);
      return;
    }
  }

  if (annTool === 'text') { e.preventDefault(); openTextInput(p, e); return; }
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
  const isBox = s.type === 'rect' || s.type === 'blur' || s.type === 'ellipse';
  const tinyBox = isBox && (s.w < 4 || s.h < 4);
  const tinyArrow = s.type === 'arrow' && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 5;
  const tinyLine = (s.type === 'pen' || s.type === 'highlight') && s.points.length < 2;
  if (!tinyBox && !tinyArrow && !tinyLine) commitShape(s);
  else redrawAnn();
}

// Metin aracı: tıklanan yere üst-üste binen input koy; Enter/blur'da işle, Esc iptal.
function openTextInput(p, e) {
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.placeholder = 'Metin yaz, Enter…';
  inp.style.cssText = 'position:fixed;z-index:90;font:600 16px system-ui;padding:4px 8px;border:1px solid #2563eb;border-radius:6px;background:#1a1d24;color:#fff;min-width:160px;outline:none;box-shadow:0 4px 16px rgba(0,0,0,.5);';
  // Ekrandan taşmasın
  inp.style.left = Math.max(8, Math.min(e.clientX, window.innerWidth - 180)) + 'px';
  inp.style.top = Math.max(8, Math.min(e.clientY, window.innerHeight - 44)) + 'px';
  document.body.appendChild(inp);
  let done = false;
  const commit = () => {
    if (done) return; done = true;
    const text = inp.value.trim();
    inp.remove();
    if (text) {
      const size = Math.max(14, Math.round(annLineW * 4 * (annWidthMult / 2)));
      commitShape({ type: 'text', x: p.x, y: p.y, text, color: annColor, size });
    }
  };
  inp.addEventListener('keydown', (ev) => {
    ev.stopPropagation();   // global Esc/kısayollar input'a karışmasın
    if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); done = true; inp.remove(); }
  });
  // ÖNEMLİ: focus + blur dinleyicisini bir tick ertele. Aksi halde input'u
  // oluşturan tıklamanın hemen ardından gelen blur, input'u anında kapatıyordu
  // ("T tıklıyorum, kutu çıkmıyor / işlevi yok"). Erteleme ile kutu açık kalır.
  setTimeout(() => {
    inp.focus();
    inp.select();
    inp.addEventListener('blur', commit);
  }, 60);
}

function selectTool(tool) {
  annTool = tool;
  document.querySelectorAll('.tool').forEach((x) => x.classList.toggle('active', x.dataset.tool === tool));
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
  document.querySelectorAll('.tool').forEach((b) => { b.onclick = () => selectTool(b.dataset.tool); });
  document.querySelectorAll('.sw').forEach((b) => {
    b.onclick = () => {
      annColor = b.dataset.color;
      document.querySelectorAll('.sw').forEach((x) => x.classList.toggle('active', x === b));
    };
  });
  document.querySelectorAll('.w').forEach((b) => {
    b.onclick = () => {
      annWidthMult = parseFloat(b.dataset.w);
      document.querySelectorAll('.w').forEach((x) => x.classList.toggle('active', x === b));
    };
  });
  $('undoBtn').onclick = annUndo;
  $('redoBtn').onclick = annRedo;

  annCanvas.addEventListener('pointerdown', onPointerDown);
  annCanvas.addEventListener('pointermove', onPointerMove);
  annCanvas.addEventListener('pointerup', finishAnn);
  annCanvas.addEventListener('pointercancel', finishAnn);
}
