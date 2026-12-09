// Kırpma dikdörtgenini görselin TAM piksellerine oturtur (saf; test/ altında testli).
//
// KALİTE: Eskiden kaynak koordinatları kesirliydi (ör. %125 ölçekte 101 px × 1,25 = 126,25).
// drawImage kesirli kaynakta görseli YENİDEN ÖRNEKLER → bütün kırpım hafif bulanık çıkar.
// Tam sayı kaynak + aynı boyutta tuval = bire bir piksel kopyası, kayıpsız.
// floor/ceil: seçim en fazla 1 px büyür, asla kesilmez.
export function pixelRect(x, y, w, h, scaleX, scaleY, maxW, maxH) {
  const x0 = Math.min(maxW - 1, Math.max(0, Math.floor(x * scaleX)));
  const y0 = Math.min(maxH - 1, Math.max(0, Math.floor(y * scaleY)));
  const x1 = Math.min(maxW, Math.max(x0 + 1, Math.ceil((x + w) * scaleX)));
  const y1 = Math.min(maxH, Math.max(y0 + 1, Math.ceil((y + h) * scaleY)));
  return { sx: x0, sy: y0, sw: x1 - x0, sh: y1 - y0 };
}

/**
 * Sayfadaki CSS pikselini görsel pikseline çeviren oran. Görselin GERÇEK genişliği /
 * görünüm genişliği esas alınır: devicePixelRatio, tarayıcı yakınlaştırması ve
 * Firefox'un yakalama ölçeğiyle her zaman birebir tutmuyor. vw yoksa (eski kayıt) dpr.
 */
export function regionScale(region, naturalW, naturalH) {
  if (region.vw && region.vh) return { sx: naturalW / region.vw, sy: naturalH / region.vh };
  const d = region.dpr || 1;
  return { sx: d, sy: d };
}

/**
 * Sayfada bulunan hassas alanları (CSS px, content/sensitive-scan.js) kırpılmış görselin
 * piksellerine çevirir. crop: görseldeki kırpma dikdörtgeni {sx,sy,sw,sh}.
 * Kırpım dışında kalanlar atılır. Ölçek görselin gerçek genişliğinden (bkz. regionScale).
 */
export function maskRects(masks, naturalW, crop) {
  if (!masks || !masks.vw || !Array.isArray(masks.rects)) return [];
  const k = naturalW / masks.vw;
  const out = [];
  for (const r of masks.rects) {
    const x = Math.floor(r.x * k) - crop.sx, y = Math.floor(r.y * k) - crop.sy;
    const w = Math.ceil(r.w * k), h = Math.ceil(r.h * k);
    if (x + w <= 0 || y + h <= 0 || x >= crop.sw || y >= crop.sh) continue;
    out.push({ x, y, w, h, kind: r.kind });
  }
  return out;
}
