// Kırpma. Bölge sayfada seçildiyse otomatik (cropRegion); seçilemeyen
// sayfalarda elle kırpma sahnesi (cropManual + sürükleme etkileşimi).
import { $ } from './ui.js';
import { pixelRect, regionScale } from './crop-math.js';

const shotEl = $('shot');
const wrapEl = $('cropWrap');
const selEl = $('selection');
const dimEl = $('dim');

let sel = null;   // ekran pikseli cinsinden seçim {x,y,w,h}; null = tüm görüntü

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function cropToDataUrl({ sx, sy, sw, sh }) {
  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false; // bire bir kopya; ölçekleme yok
  ctx.drawImage(shotEl, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvas.toDataURL('image/png');
}

// Kırpma işlevleri {dataUrl, rect} döner: rect (görseldeki kırpım) hassas alan
// kutularını kırpılmış görsele taşımak için gerekir.

/** Görselin tamamı (yeniden kodlamadan). */
export function cropNone() {
  return { dataUrl: shotEl.src, rect: { sx: 0, sy: 0, sw: shotEl.naturalWidth, sh: shotEl.naturalHeight } };
}

/** Sayfada seçilmiş bölge (CSS pikseli). */
export function cropRegion(region) {
  const W = shotEl.naturalWidth, H = shotEl.naturalHeight;
  const k = regionScale(region, W, H);
  const rect = pixelRect(region.x, region.y, region.w, region.h, k.sx, k.sy, W, H);
  return { dataUrl: cropToDataUrl(rect), rect };
}

/** Elle seçilen alan. Seçim yok / çok küçükse tüm görüntü. */
export function cropManual() {
  const W = shotEl.naturalWidth, H = shotEl.naturalHeight;
  if (!sel || sel.w <= 6 || sel.h <= 6) return cropNone();
  const rect = pixelRect(sel.x, sel.y, sel.w, sel.h, W / shotEl.clientWidth, H / shotEl.clientHeight, W, H);
  return { dataUrl: cropToDataUrl(rect), rect };
}

function drawSel() {
  if (!sel || sel.w < 1 || sel.h < 1) { selEl.style.display = 'none'; dimEl.style.display = 'none'; return; }
  dimEl.style.display = 'block';
  selEl.style.display = 'block';
  selEl.style.left = sel.x + 'px'; selEl.style.top = sel.y + 'px';
  selEl.style.width = sel.w + 'px'; selEl.style.height = sel.h + 'px';
}

// ---------- elle kırpma etkileşimi (fallback) ----------
export function initCrop() {
  let dragging = false, startX = 0, startY = 0;
  wrapEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const r = shotEl.getBoundingClientRect();
    dragging = true;
    startX = clamp(e.clientX - r.left, 0, r.width);
    startY = clamp(e.clientY - r.top, 0, r.height);
    sel = { x: startX, y: startY, w: 0, h: 0 };
    drawSel();
    wrapEl.setPointerCapture(e.pointerId);
  });
  wrapEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const r = shotEl.getBoundingClientRect();
    const cx = clamp(e.clientX - r.left, 0, r.width);
    const cy = clamp(e.clientY - r.top, 0, r.height);
    sel = { x: Math.min(startX, cx), y: Math.min(startY, cy), w: Math.abs(cx - startX), h: Math.abs(cy - startY) };
    drawSel();
  });
  wrapEl.addEventListener('pointerup', () => { dragging = false; });
}
