// "Tanı bilgisi ekle" açıkken nota eklenen metin. Saf fonksiyon: yakalama
// anındaki sayfa bağlamından (background'un topladığı) okunur metin üretir.
export function buildDiag(ctx) {
  if (!ctx) return '';
  let s = '— Tanı bilgisi —\n';
  if (ctx.url) s += 'URL: ' + ctx.url + '\n';
  if (ctx.title) s += 'Başlık: ' + ctx.title + '\n';
  if (ctx.ua) s += 'Tarayıcı: ' + ctx.ua + '\n';
  if (ctx.sw) s += 'Ekran: ' + ctx.sw + 'x' + ctx.sh + ' · Görünüm: ' + ctx.vw + 'x' + ctx.vh + '\n';
  if (ctx.lang) s += 'Dil: ' + ctx.lang + (ctx.online === false ? ' · ÇEVRİMDIŞI' : '') + '\n';
  const logs = ctx.debug || [];
  if (logs.length) {
    s += 'Son olaylar (' + logs.length + '):\n';
    logs.slice(-25).forEach((d) => { s += '· [' + d.kind + '] ' + d.text + '\n'; });
  }
  return s.trim();
}
