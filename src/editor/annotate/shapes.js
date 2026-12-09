// Şekiller: her tipin nasıl ÇİZİLDİĞİ, nereden YAKALANDIĞI, nasıl TAŞINIP BOYUTLANDIĞI.
// Yeni bir şekil tipi = KIND'a bir satır + drawShape'e bir dal; fare kodu (annotate.js) değişmez.
//
// Geometri dört aileye ayrılır; taşıma/tutamaç/yakalama aileye göre çalışır:
//   box   {x,y,w,h}               kutu · daire · gizle · spot ışığı · büyüteç · bulanıklaştır
//   line  {x1,y1,x2,y2,[cx,cy]}   ok · düz çizgi (eğri ok: cx,cy kontrol noktası)
//   path  {points:[{x,y}]}        kalem · fosforlu
//   point {x,y}                   numara (r) · metin (size, text)

/** Gizleme kutusunun zemini (desen üstüne çizilir). Testler bu rengi arar. */
export const REDACT_FILL = '#16181d';

export const KIND = {
  rect: 'box', ellipse: 'box', redact: 'box', spot: 'box', zoom: 'box', blur: 'box',
  arrow: 'line', line: 'line',
  pen: 'path', highlight: 'path',
  step: 'point', text: 'point',
};

const FONT = 'system-ui, sans-serif';
/**
 * Yazı tipleri. Sistem dışındakiler eklentinin İÇİNDE (editor/fonts/, OFL): her makinede aynı
 * görünsün, Türkçe harfler (latin-ext) eksiksiz. w: dosyanın ağırlığı (sahte kalınlık olmasın).
 * label: çubuktaki ad. Yeni yazı tipi = fonts/'a dosya + fonts.css'e satır + buraya satır.
 */
export const FONTS = {
  sans: { family: FONT, w: 700, label: 'Düz' },
  serif: { family: "'Ulak Playfair', Georgia, serif", w: 700, label: 'Zarif' },
  mono: { family: "'Ulak Mono', ui-monospace, monospace", w: 700, label: 'Daktilo' },
  hand: { family: "'Ulak Caveat', cursive", w: 700, label: 'El yazısı' },
  round: { family: "'Ulak Comfortaa', sans-serif", w: 700, label: 'Yuvarlak' },
  head: { family: "'Ulak Bebas', Impact, sans-serif", w: 400, label: 'Başlık' },
  script: { family: "'Ulak Pacifico', cursive", w: 400, label: 'Süslü' },
  friendly: { family: "'Ulak Patrick', cursive", w: 400, label: 'Samimi' },
};
export const textFont = (s) => {
  const f = FONTS[s.tfont] || FONTS.sans;
  const w = f === FONTS.sans && s.tstyle === 'plain' ? 500 : f.w;
  const font = w + ' ' + s.size + 'px ' + f.family;
  // Tuval yazı tipini kendisi yüklemez: yükle, bitince 'loadingdone' editörü yeniden çizer (annotate.js).
  const fonts = globalThis.document?.fonts;
  if (fonts && !fonts.check(font)) fonts.load(font).catch(() => { /* yedek aile çizilir */ });
  return font;
};

/** Renk açık mı? (üstüne koyu yazı/kontur gelsin) */
export function isLight(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 160;
}

// ---------- çizim ----------

/**
 * Spot ışığı: önce bütün görsel kararır, sonra her spotun içine kaynak yeniden çizilir.
 * Spotlar üst üste binse de birleşim doğru (aynı görsel iki kez çizilir). Ek tuval YOK:
 * tam sayfa görsel 3840×32000'e çıkabilir, her harekette o boyda tuval ayırmak çökertir.
 * src: GİZLENMİŞ kaynak (bkz. drawShape).
 */
export function drawSpotlight(ctx, spots, src, blurred) {
  if (!spots.length) return;
  const { width, height } = ctx.canvas;
  ctx.save();
  // Dışarısı: karart (varsayılan) ya da bulanıklaştır — ilk spotun ayarı hepsine (tek katman).
  if (spots[0].sstyle === 'blur' && blurred) {
    ctx.drawImage(blurred, 0, 0, width, height); // önbellekte (annotate.js blurredSource): tam görseli her karede bulanıklaştırmak 1920×10000'de ~400 ms
  } else {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, 0, width, height);
  }
  for (const s of spots) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(s.x, s.y, s.w, s.h, Math.min(Math.abs(s.w), Math.abs(s.h)) * 0.08);
    ctx.clip();
    ctx.drawImage(src, 0, 0, width, height);
    ctx.restore();
  }
  ctx.restore();
}

/** Bulanıklık yarıçapı: görselin boyuyla orantılı (küçük ve 4K görüntüde aynı etki). */
export const blurPx = (w, level) => Math.max(2, Math.round(w / ({ s: 260, m: 140, l: 70 }[level] || 140)));

/**
 * Bulanıklaştır: arka planı/dikkat dağıtan yeri yumuşatır. GİZLEME DEĞİLDİR — bulanık yazı geri
 * çözülebilir (Gizle aracı bu yüzden opak). src: GİZLENMİŞ kaynak (E9): gizlenen veri buradan dönmez.
 */
function drawBlur(ctx, s, src) {
  if (!src) return;
  const { width, height } = ctx.canvas;
  ctx.beginPath(); ctx.rect(s.x, s.y, s.w, s.h); ctx.clip();
  ctx.filter = 'blur(' + blurPx(width, s.blevel) + 'px)';
  ctx.drawImage(src, 0, 0, width, height);
}

/** Büyüteç: altındaki görüntüyü zlevel kat büyütüp daire içinde gösterir. src: GİZLENMİŞ kaynak. */
function drawZoom(ctx, s, src) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const rx = Math.max(1, Math.abs(s.w) / 2), ry = Math.max(1, Math.abs(s.h) / 2);
  const z = Number(s.zlevel) || 2;
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  if (src) {
    ctx.save(); ctx.clip();
    // Kaynak görselin İÇİNE kaydırılır: kenarda taşarsa tarayıcı kırpar, mercek merkezden kayardı.
    const sw = Math.min(W, (rx * 2) / z), sh = Math.min(H, (ry * 2) / z);
    const sx = Math.max(0, Math.min(W - sw, cx - sw / 2)), sy = Math.max(0, Math.min(H - sh, cy - sh / 2));
    ctx.drawImage(src, sx, sy, sw, sh, cx - rx, cy - ry, rx * 2, ry * 2);
    ctx.restore();
  }
  ctx.strokeStyle = s.color; ctx.lineWidth = s.lw; ctx.stroke();
}

/**
 * src: görseli YENİDEN ÖRNEKLEYEN araçların (büyüteç, spot) kaynağı. Ham görsel DEĞİL,
 * gizlemeler uygulanmış görsel olmalı (KONTRATLAR E9) — ham görselden okuyan büyüteç gizlenen
 * veriyi büyütüp çıktıya sokuyordu (yan oturum incelemesi, 8 Ara 2026).
 */
export function drawShape(ctx, s, src) {
  ctx.save();
  if (s.alpha != null && s.type !== 'redact') ctx.globalAlpha = Number(s.alpha); // gizleme HER ZAMAN opak
  if (s.type === 'spot') {
    // çizimi drawSpotlight'ta (hepsi birlikte)
  } else if (s.type === 'zoom') {
    drawZoom(ctx, s, src);
  } else if (s.type === 'blur') {
    drawBlur(ctx, s, src);
  } else if (s.type === 'redact') {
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
  } else if (s.type === 'rect' || s.type === 'ellipse') {
    ctx.beginPath();
    if (s.type === 'rect') ctx.roundRect(s.x, s.y, s.w, s.h, s.corner === 'round' ? Math.min(Math.abs(s.w), Math.abs(s.h)) * 0.18 : 0);
    else ctx.ellipse(s.x + s.w / 2, s.y + s.h / 2, Math.max(1, s.w / 2), Math.max(1, s.h / 2), 0, 0, Math.PI * 2);
    if (s.fill === 'soft' || s.fill === 'solid') {
      const a = ctx.globalAlpha;
      ctx.globalAlpha = a * (s.fill === 'soft' ? 0.22 : 1);
      ctx.fillStyle = s.color; ctx.fill();
      ctx.globalAlpha = a;
    }
    stroke(ctx, s);
  } else if (s.type === 'arrow' || s.type === 'line') {
    drawLine(ctx, s);
  } else if (s.type === 'highlight') {
    ctx.globalAlpha *= 0.35; ctx.lineWidth = s.lw * 5;
    ctx.strokeStyle = s.color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    smoothPath(ctx, s.points); ctx.stroke();
  } else if (s.type === 'pen') {
    drawPen(ctx, s);
  } else if (s.type === 'text') {
    drawText(ctx, s);
  } else if (s.type === 'step') {
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = s.color; ctx.fill();
    ctx.lineWidth = Math.max(2, s.r / 8); ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = isLight(s.color) ? '#111' : '#fff';
    ctx.font = '700 ' + Math.round(s.r * 1.2) + 'px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(s.n), s.x, s.y + 1);
  }
  ctx.restore();
}

/** Noktalardan yumuşak yol: ara noktalardan geçen ikinci dereceden eğriler (köşeli kırık çizgi yerine). */
function smoothPath(ctx, pts) {
  ctx.beginPath();
  if (!pts.length) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length < 3) { for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y); return; }
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const l = pts[pts.length - 1]; ctx.lineTo(l.x, l.y);
}

/**
 * Kalem çeşitleri (pstyle):
 *   solid  düz, yuvarlak uç · brush  fırça: hızlı çizilen yer incelir (nokta aralığı = hız)
 *   marker keçeli: kalın, kare uç, hafif saydam · neon  renkli parıltı + açık çekirdek
 *   dotted noktalı
 */
function drawPen(ctx, s) {
  const pts = s.points, lw = s.lw;
  ctx.strokeStyle = s.color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const st = s.pstyle || 'solid';
  if (st === 'brush') {
    // Her parça, ara noktalardan geçen eğri (smoothPath ile aynı geometri), kendi kalınlığıyla.
    // ponytail: hız = ardışık noktaların uzaklığı (zaman damgası tutulmuyor); yeterince inandırıcı.
    if (pts.length < 3) { ctx.lineWidth = lw; smoothPath(ctx, pts); ctx.stroke(); return; }
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    let w = lw, from = pts[0];
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      w += (lw * (1.6 - Math.min(1, d / (lw * 4)) * 1.2) - w) * 0.35; // ani sıçrama olmasın
      const to = i < pts.length - 1 ? mid(pts[i], pts[i + 1]) : pts[i];
      ctx.lineWidth = Math.max(0.6, w);
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.quadraticCurveTo(pts[i].x, pts[i].y, to.x, to.y); ctx.stroke();
      from = to;
    }
    return;
  }
  smoothPath(ctx, pts);
  if (st === 'marker') {
    ctx.globalAlpha *= 0.85; ctx.lineWidth = lw * 1.8; ctx.lineCap = 'square'; ctx.lineJoin = 'bevel';
    ctx.stroke();
  } else if (st === 'neon') {
    ctx.shadowColor = s.color; ctx.shadowBlur = lw * 4; ctx.lineWidth = lw * 1.2;
    ctx.stroke(); ctx.stroke(); // iki kat: parıltı belirgin
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(1, lw * 0.4);
    ctx.stroke();
  } else if (st === 'dotted') {
    ctx.lineWidth = lw * 1.2; ctx.setLineDash([0.01, lw * 2.6]);
    ctx.stroke();
  } else {
    ctx.lineWidth = lw; ctx.stroke();
  }
}

function stroke(ctx, s) {
  ctx.strokeStyle = s.color; ctx.lineWidth = s.lw;
  if (s.dash === 'dashed') ctx.setLineDash([s.lw * 3, s.lw * 2]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function arrowHead(ctx, x, y, ang, lw, color) {
  const head = Math.max(10, lw * 3.2);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x - head * Math.cos(ang - Math.PI / 6), y - head * Math.sin(ang - Math.PI / 6));
  ctx.lineTo(x - head * Math.cos(ang + Math.PI / 6), y - head * Math.sin(ang + Math.PI / 6));
  ctx.closePath(); ctx.fill();
}

function drawLine(ctx, s) {
  const curve = s.type === 'arrow' && s.head === 'curve' && s.cx != null;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(s.x1, s.y1);
  if (curve) ctx.quadraticCurveTo(s.cx, s.cy, s.x2, s.y2); else ctx.lineTo(s.x2, s.y2);
  stroke(ctx, s);
  if (s.type !== 'arrow') return;
  // Ucun yönü: eğride kontrol noktasından uca teğet.
  const fx = curve ? s.cx : s.x1, fy = curve ? s.cy : s.y1;
  arrowHead(ctx, s.x2, s.y2, Math.atan2(s.y2 - fy, s.x2 - fx), s.lw, s.color);
  if (s.head === 'both') arrowHead(ctx, s.x1, s.y1, Math.atan2(s.y1 - s.y2, s.x1 - s.x2), s.lw, s.color);
}

/** Metin kutusu (etiket dolgusu dahil) — çizim, yakalama ve seçim aynı ölçüyü kullanır. */
export function textBox(ctx, s) {
  ctx.save();
  ctx.font = textFont(s);
  const w = ctx.measureText(s.text).width;
  ctx.restore();
  const pad = s.tstyle === 'label' ? Math.round(s.size * 0.35) : 0;
  return { x: s.x - pad, y: s.y - pad, w: w + pad * 2, h: s.size * 1.15 + pad * 2 };
}

function drawText(ctx, s) {
  const b = textBox(ctx, s);
  ctx.font = textFont(s);
  ctx.textBaseline = 'top';
  if (s.tstyle === 'label') {
    // Etiket: renkli zemin, üstünde okunur yazı — her arka planda net.
    ctx.fillStyle = s.color;
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, Math.round(s.size * 0.3)); ctx.fill();
    ctx.fillStyle = isLight(s.color) ? '#111' : '#fff';
    ctx.fillText(s.text, s.x, s.y + s.size * 0.08);
    return;
  }
  if (s.tstyle !== 'plain') {
    // Kontur: açık renkli yazıya koyu, koyu yazıya açık kontur → her zeminde okunur.
    ctx.lineWidth = Math.max(2, s.size / 7); ctx.lineJoin = 'round';
    ctx.strokeStyle = isLight(s.color) ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.9)';
    ctx.strokeText(s.text, s.x, s.y);
  }
  ctx.fillStyle = s.color; ctx.fillText(s.text, s.x, s.y);
}

// ---------- geometri (saf; test/editor/shapes.test.js) ----------

/** İki köşe noktasından dikdörtgen (hangi yöne sürüklenirse sürüklensin). */
export function rectFrom(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

/** Shift: kutuyu kareye, çizgiyi 45°'nin katına kilitle. a sabit nokta, b fare. */
export function constrain(kind, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (kind === 'box') {
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: a.x + Math.sign(dx || 1) * m, y: a.y + Math.sign(dy || 1) * m };
  }
  const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const len = Math.hypot(dx, dy);
  return { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len };
}

/** Eğri ok için varsayılan kontrol noktası: ortadan dik yönde, boyun %25'i kadar. */
export function defaultControl(s) {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  return { cx: (s.x1 + s.x2) / 2 - dy * 0.25, cy: (s.y1 + s.y2) / 2 + dx * 0.25 };
}

/** Eğriyi kısa doğrulara böl (yakalama ve sınır için yeterince hassas). */
function curvePoints(s) {
  const out = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, u = 1 - t;
    out.push({ x: u * u * s.x1 + 2 * u * t * s.cx + t * t * s.x2, y: u * u * s.y1 + 2 * u * t * s.cy + t * t * s.y2 });
  }
  return out;
}

const linePoints = (s) => (s.head === 'curve' && s.cx != null ? curvePoints(s) : [{ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }]);

/** Şeklin sınır kutusu (seçim çerçevesi). */
export function bounds(ctx, s) {
  const k = KIND[s.type];
  if (k === 'box') return { x: s.x, y: s.y, w: s.w, h: s.h };
  if (s.type === 'text') return textBox(ctx, s);
  if (s.type === 'step') return { x: s.x - s.r, y: s.y - s.r, w: s.r * 2, h: s.r * 2 };
  const pts = k === 'line' ? linePoints(s) : s.points;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

const inside = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

/**
 * p noktası şekle değiyor mu? tol: görsel pikseli cinsinden tolerans.
 * İçi boş kutu/daire yalnız KENARINDAN yakalanır: içine tıklamak alttaki şekli seçebilsin.
 */
export function hits(ctx, s, p, tol) {
  const k = KIND[s.type];
  if (s.type === 'text') return inside(p, textBox(ctx, s));
  if (s.type === 'step') return Math.hypot(p.x - s.x, p.y - s.y) <= s.r + tol;
  if (k === 'box') {
    const filled = ['redact', 'spot', 'zoom', 'blur'].includes(s.type) || s.fill === 'soft' || s.fill === 'solid';
    const t = tol + (s.lw || 0) / 2;
    if (s.type === 'ellipse' || s.type === 'zoom') {
      const rx = Math.max(1, s.w / 2), ry = Math.max(1, s.h / 2);
      const d = Math.hypot((p.x - s.x - rx) / rx, (p.y - s.y - ry) / ry); // 1 = kenar
      // ponytail: tolerans kısa yarıçapla ölçekleniyor; çok ince uzun elipste uzun ucun yakalama
      // alanı birkaç kat büyür. Sorun olursa kenara gerçek uzaklığı (sayısal) hesapla.
      const r = Math.min(rx, ry);
      return filled ? d <= 1 + t / r : Math.abs(d - 1) * r <= t;
    }
    const outer = inside(p, { x: s.x - t, y: s.y - t, w: s.w + 2 * t, h: s.h + 2 * t });
    if (filled) return outer;
    const inner = s.w > 2 * t && s.h > 2 * t && inside(p, { x: s.x + t, y: s.y + t, w: s.w - 2 * t, h: s.h - 2 * t });
    return outer && !inner;
  }
  const pts = k === 'line' ? linePoints(s) : s.points;
  const t = tol + (s.type === 'highlight' ? s.lw * 2.5 : s.lw / 2);
  if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= t;
  for (let i = 1; i < pts.length; i++) if (segDist(p, pts[i - 1], pts[i]) <= t) return true;
  return false;
}

/** p'deki en üstteki şekil (sonra çizilen üstte). filter: yalnız bazı tipler. */
export function shapeAt(ctx, shapes, p, tol, filter) {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i];
    if ((!filter || filter(s)) && hits(ctx, s, p, tol)) return s;
  }
  return null;
}

/** Şekli dx,dy kadar kaydır (yerinde). */
export function moveShape(s, dx, dy) {
  const k = KIND[s.type];
  if (k === 'line') {
    s.x1 += dx; s.y1 += dy; s.x2 += dx; s.y2 += dy;
    if (s.cx != null) { s.cx += dx; s.cy += dy; }
  } else if (k === 'path') {
    for (const p of s.points) { p.x += dx; p.y += dy; }
  } else { s.x += dx; s.y += dy; }
}

/** Boyutlandırma tutamaçları: kutuda 4 köşe, çizgide 2 uç (+ eğri okta kontrol noktası). */
const corners = (b) => [
  { id: 'nw', x: b.x, y: b.y }, { id: 'ne', x: b.x + b.w, y: b.y },
  { id: 'sw', x: b.x, y: b.y + b.h }, { id: 'se', x: b.x + b.w, y: b.y + b.h },
];
const OPP = { nw: 'se', ne: 'sw', sw: 'ne', se: 'nw' };

/** ctx: metnin ölçüsü için (metin/numara köşeleri sınır kutusundan). */
export function handles(s, ctx) {
  const k = KIND[s.type];
  if (k === 'box') return corners(s);
  if (k === 'point' || k === 'path') return corners(bounds(ctx, s));
  if (k === 'line') {
    const out = [{ id: 'p1', x: s.x1, y: s.y1 }, { id: 'p2', x: s.x2, y: s.y2 }];
    if (s.head === 'curve' && s.cx != null) out.push({ id: 'c', x: s.cx, y: s.cy });
    return out;
  }
  return [];
}

/** Tutamaç sürükleniyor. orig: sürükleme başındaki kopya, p: fare, shift: oranı kilitle. */
export function dragHandle(s, id, p, orig, shift, ctx) {
  if (KIND[s.type] === 'point') {
    // Metin/numara: karşı köşe sabit, oranı bozmadan ölçeklenir (yazı boyu / rozet yarıçapı).
    // ponytail: karşı köşeyi geçince aynalanmaz (metin aynalanamaz), özgün tarafta büyür; tutamaç
    // imleçten kopar. Gerekirse karşı köşeyi geçerken sabit köşeyi değiştir.
    const ob = bounds(ctx, orig);
    const a = corners(ob).find((h) => h.id === OPP[id]);
    const k = Math.max(4 / ob.h, Math.abs(p.x - a.x) / ob.w, Math.abs(p.y - a.y) / ob.h);
    s.x = a.x + (orig.x - a.x) * k; s.y = a.y + (orig.y - a.y) * k;
    if (s.type === 'text') s.size = Math.max(8, orig.size * k); else s.r = Math.max(6, orig.r * k);
  } else if (KIND[s.type] === 'path') {
    // Kalem/fosforlu: noktalar karşı köşeye göre ölçeklenir (Shift: oran korunur).
    const ob = bounds(ctx, orig);
    const a = corners(ob).find((h) => h.id === OPP[id]), c = corners(ob).find((h) => h.id === id);
    let sx = (p.x - a.x) / (c.x - a.x || 1), sy = (p.y - a.y) / (c.y - a.y || 1);
    if (shift) { const m = Math.max(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx || 1) * m; sy = Math.sign(sy || 1) * m; }
    s.points = orig.points.map((q) => ({ x: a.x + (q.x - a.x) * sx, y: a.y + (q.y - a.y) * sy }));
  } else if (KIND[s.type] === 'box') {
    const a = handles(orig).find((h) => h.id === OPP[id]);
    Object.assign(s, rectFrom(a, shift ? constrain('box', a, p) : p));
  } else if (id === 'c') {
    s.cx = p.x; s.cy = p.y;
  } else {
    const fixed = id === 'p1' ? { x: orig.x2, y: orig.y2 } : { x: orig.x1, y: orig.y1 };
    const q = shift ? constrain('line', fixed, p) : p;
    if (id === 'p1') { s.x1 = q.x; s.y1 = q.y; } else { s.x2 = q.x; s.y2 = q.y; }
  }
}
