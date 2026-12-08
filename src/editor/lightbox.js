// Tam ekran önizleme.
//
// Eskiden "Tam ekran" yalnız editör PENCERESİNİ (980×760) kaplayan bir katmandı;
// görsel o küçük pencereye sığdırılıyor, uzun tam sayfa görüntülerinde okunmaz
// kadar küçülüyordu. Artık tarayıcının Fullscreen API'si ile MONİTÖRÜ kaplar;
// görsele tıklamak sığdır ↔ gerçek boyut (1:1, kaydırılabilir) arasında geçer.
// Tam ekran reddedilirse (izin/politika) katman yine pencere içinde açılır.
import { $ } from './ui.js';

const lb = $('lightbox');
const img = $('lightboxImg');

export const isLightboxOpen = () => lb.classList.contains('show');

export function openLightbox(src) {
  if (!src) return;
  img.src = src;
  lb.classList.remove('actual');
  lb.classList.add('show');
  if (lb.requestFullscreen && !document.fullscreenElement) {
    lb.requestFullscreen().catch((e) => console.warn('[ulak] tam ekran açılamadı, pencere içinde gösteriliyor', e));
  }
}

export function closeLightbox() {
  lb.classList.remove('show', 'actual');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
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
