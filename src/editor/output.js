// Görseli sohbete göndermeden dışarı almak: panoya kopyala, indir.
// Oturum yokken de çalışır — kullanıcının görseli kaybetmemesinin yolu bunlar.

const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U' };

/** "Ödeme #48213 — BetPanel" → "Odeme-48213-BetPanel". Her işletim sisteminde geçerli, en fazla 60 karakter. */
export function slugify(title) {
  return String(title || '')
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (c) => TR[c])
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

/**
 * Anlamlı dosya adı: "<sayfa başlığı>_2026-12-08_14-03-07.png".
 * Eskiden "ulak-ekran-2026-12-08T11-03-07-123Z.png" idi: hangi sayfa olduğu belli değildi
 * ve saat UTC'ydi (Türkiye'de 3 saat geri görünüyordu). Artık YEREL saat.
 */
export function fileNameFor(title, date) {
  const d = date || new Date();
  const p = (n) => String(n).padStart(2, '0');
  const stamp = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + '-' + p(d.getMinutes()) + '-' + p(d.getSeconds());
  return (slugify(title) || 'ulak-ekran') + '_' + stamp + '.png';
}

let sourceTitle = '';
/** Yakalanan sayfanın başlığı — indirilen ve gönderilen dosyanın adı bundan türer. */
export function setSourceTitle(t) { sourceTitle = t || ''; }
export const imageFileName = () => fileNameFor(sourceTitle);

/** Başarılıysa true. */
export async function copyImage(dataUrl) {
  try {
    const blob = await (await fetch(dataUrl)).blob();
    await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
    return true;
  } catch (_) { return false; }
}

/** Başarılıysa true. */
export async function downloadImage(dataUrl) {
  // data: URL'i <a download> ile indirmek Firefox'ta takılabiliyor → blob URL kullan.
  try {
    const blob = await (await fetch(dataUrl)).blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = imageFileName();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  } catch (_) { return false; }
}
