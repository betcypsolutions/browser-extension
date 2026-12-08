// Tam ekran önizleme.
//
// Eskiden "Tam ekran" yalnız editör PENCERESİNİ (980×760) kaplayan bir katmandı;
// görsel o küçük pencereye sığdırılıyor, uzun tam sayfa görüntülerinde okunmaz
// kadar küçülüyordu. Artık tarayıcının Fullscreen API'si ile MONİTÖRÜ kaplar;
// görsele tıklamak sığdır ↔ gerçek boyut (1:1, kaydırılabilir) arasında geçer.
// Tam ekran reddedilirse (izin/politika) katman yine pencere içinde açılır.
import { $ } from './ui.js';
import { fitWindow, restoreWindow } from './window-fit.js';

const lb = $('lightbox');
const img = $('lightboxImg');

let restore = null; // yedek yolda: tam ekrandan önceki pencere durumu

export const isLightboxOpen = () => lb.classList.contains('show');

export function openLightbox(src) {
  if (!src) return;
  img.src = src;
  lb.classList.remove('actual');
  lb.classList.add('show');
  if (document.fullscreenElement) return;
  // 1) Standart tam ekran (Chrome). 2) Reddedilirse (Firefox uzantı popup'ı) pencerenin
  // kendisi ekrana yayılır — monitörü kaplasın, yalnız pencereyi değil.
  const viaWindow = async () => { if (!restore) restore = await fitWindow('fullscreen').catch(() => null); };
  if (lb.requestFullscreen) lb.requestFullscreen().catch(viaWindow);
  else viaWindow();
}

export function closeLightbox() {
  lb.classList.remove('show', 'actual');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  restoreWindow(restore);
  restore = null;
}

export function initLightbox() {
  img.onclick = (e) => { e.stopPropagation(); lb.classList.toggle('actual'); };
  lb.onclick = closeLightbox;
  $('lightboxClose').onclick = (e) => { e.stopPropagation(); closeLightbox(); };
  // Tam ekrandayken Esc'i tarayıcı yutar ve yalnız tam ekrandan çıkar → katmanı da kapat.
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && isLightboxOpen()) lb.classList.remove('show', 'actual');
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isLightboxOpen()) closeLightbox(); });
}
