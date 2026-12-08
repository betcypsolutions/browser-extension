// Şekiller: her tipin nasıl ÇİZİLDİĞİ ve nereye tıklanınca YAKALANDIĞI burada.
// Yeni bir şekil tipi = buraya çizim + yakalama; araç/fare kodu (annotate.js) değişmez.

/** Gizleme kutusunun zemini (desen üstüne çizilir). Testler bu rengi arar. */
export const REDACT_FILL = '#16181d';

export function drawShape(ctx, s) {
  ctx.save();
  if (s.type === 'redact') {
    // OPAK kutu. Eskiden bulanıklaştırmaydı: bulanık/pikselli metin geri çözülebilir
    // (Bishop Fox "Unredacter", 2022). Gizlemenin güvenli tek yolu pikselleri silmek.
    // Çizgili desen + çerçeve: koyu temalı sayfada düz koyu kutu arka plana karışıyor,
    // kullanıcı neyin gizlendiğini göremiyordu (8 Ara 2026). Desen de OPAK.
    ctx.fillStyle = REDACT_FILL;
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.beginPath(); ctx.rect(s.x, s.y, s.w, s.h); ctx.clip();
    const step = Math.max(6, Math.round(ctx.canvas.width / 160));
    ctx.strokeStyle = '#3a3f4b'; ctx.lineWidth = Math.max(1, step / 3);
    ctx.beginPath();
    for (let d = -s.h; d < s.w; d += step) { ctx.moveTo(s.x + d, s.y + s.h); ctx.lineTo(s.x + d + s.h, s.y); }
    ctx.stroke();
    ctx.strokeStyle = '#5b6270'; ctx.lineWidth = Math.max(1, step / 4);
    ctx.strokeRect(s.x, s.y, s.w, s.h);
  } else if (s.type === 'rect') {
    ctx.strokeStyle = s.color; ctx.lineWidth = s.lw;
    ctx.strokeRect(s.x, s.y, s.w, s.h);
  } else if (s.type === 'ellipse') {
    ctx.strokeStyle = s.color; ctx.lineWidth = s.lw;
    ctx.beginPath();
    ctx.ellipse(s.x + s.w / 2, s.y + s.h / 2, Math.max(1, s.w / 2), Math.max(1, s.h / 2), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (s.type === 'arrow') {
    drawArrow(ctx, s.x1, s.y1, s.x2, s.y2, s.color, s.lw);
  } else if (s.type === 'pen' || s.type === 'highlight') {
    if (s.type === 'highlight') { ctx.globalAlpha = 0.35; ctx.lineWidth = s.lw * 5; }
    else ctx.lineWidth = s.lw;
    ctx.strokeStyle = s.color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    s.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  } else if (s.type === 'text') {
    ctx.font = '600 ' + s.size + 'px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    ctx.lineWidth = Math.max(2, s.size / 7); ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(s.text, s.x, s.y);
    ctx.fillStyle = s.color; ctx.fillText(s.text, s.x, s.y);
  } else if (s.type === 'step') {
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = s.color; ctx.fill();
    ctx.lineWidth = Math.max(2, s.r / 8); ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '700 ' + Math.round(s.r * 1.2) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(s.n), s.x, s.y + 1);
  }
  ctx.restore();
}

function drawArrow(ctx, x1, y1, x2, y2, color, lw) {
  const head = Math.max(10, lw * 3.2);
  const ang = Math.atan2(y2 - y1, x2 - x1);
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = lw; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(ang - Math.PI / 6), y2 - head * Math.sin(ang - Math.PI / 6));
  ctx.lineTo(x2 - head * Math.cos(ang + Math.PI / 6), y2 - head * Math.sin(ang + Math.PI / 6));
  ctx.closePath(); ctx.fill();
}

/**
 * Verilen noktadaki taşınabilir şekil (üstteki önce). Yalnız NOKTASAL şekiller
 * taşınır: yazı ve numara. Kalem/ok/kutu gibi sürüklenerek çizilenlerin
 * taşınması ayrı bir iş (hepsinin noktalarını kaydırmak gerekir).
 */
export function hitMovable(ctx, shapes, p) {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i];
    if (s.type === 'step') {
      if (Math.hypot(p.x - s.x, p.y - s.y) <= s.r) return s;
    } else if (s.type === 'text') {
      ctx.font = '600 ' + s.size + 'px system-ui, sans-serif';
      const w = ctx.measureText(s.text).width;
      // `textBaseline = 'top'` ile çizildiği için kutu y'den AŞAĞI doğru.
      if (p.x >= s.x && p.x <= s.x + w && p.y >= s.y && p.y <= s.y + s.size) return s;
    }
  }
  return null;
}

/** Verilen noktadaki gizleme kutusu (üstteki önce) — tıklayınca kaldırmak için. */
export function hitRedact(shapes, p) {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i];
    if (s.type === 'redact' && p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) return i;
  }
  return -1;
}

/** İki köşe noktasından dikdörtgen (hangi yöne sürüklenirse sürüklensin). */
export function rectFrom(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}
