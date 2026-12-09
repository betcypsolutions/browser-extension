// Fotoğrafı YAKINLAŞTIRMA (görünüm): yalnız ekrandaki boyu değiştirir; görsel, şekiller ve
// çıktı aynı kalır. Fare koordinatları annPos/px'te getBoundingClientRect'ten hesaplandığı
// için çizim her yakınlıkta doğru yere düşer.
//   Tekerlek: imlecin altındaki noktaya yakınlaş · Ctrl + / Ctrl − · Ctrl+0: sığdır
//   Boşluk basılıyken sürükle: kaydır
import { $, overlayOpen } from '../ui.js';
import { isLightboxOpen } from '../lightbox.js';

const MIN = 0.1, MAX = 8, STEP = 1.25;
let canvas, wrap, label;
let scale = null; // null = sığdır; sayı = görsel pikseli başına ekran pikseli

const current = () => canvas.getBoundingClientRect().width / canvas.width || 1;

/** z: yeni ölçek (null = sığdır). at: sabit kalacak ekran noktası {x,y} (yoksa görünümün ortası). */
export function setZoom(z, at) {
  if (!canvas.width) return;
  document.querySelector('.text-edit')?.blur(); // açık yazı kutusu ekranda sabit, görsel kayardı: önce işle
  const box = wrap.getBoundingClientRect();
  const r = canvas.getBoundingClientRect();
  const ax = at ? at.x : box.left + box.width / 2, ay = at ? at.y : box.top + box.height / 2;
  const ix = (ax - r.left) / r.width * canvas.width, iy = (ay - r.top) / r.height * canvas.height; // görsel noktası
  scale = z == null ? null : Math.min(MAX, Math.max(MIN, z));
  canvas.classList.toggle('zoomed', scale != null);
  canvas.style.width = scale == null ? '' : canvas.width * scale + 'px';
  canvas.style.height = scale == null ? '' : canvas.height * scale + 'px';
  if (scale != null) {
    // aynı görsel noktası aynı ekran noktasında kalsın
    const n = canvas.getBoundingClientRect();
    wrap.scrollLeft += n.left + ix * scale - ax;
    wrap.scrollTop += n.top + iy * scale - ay;
  }
  label.textContent = Math.round(current() * 100) + '%';
}

export const zoomBy = (f, at) => setZoom(current() * f, at);
export const resetZoom = () => setZoom(null);

/** Ctrl/Cmd kısayolları; işlendiyse true. */
export function zoomKey(e) {
  if (!(e.ctrlKey || e.metaKey)) return false;
  if (e.key === '+' || e.key === '=') zoomBy(STEP);
  else if (e.key === '-') zoomBy(1 / STEP);
  else if (e.key === '0') resetZoom();
  else return false;
  e.preventDefault();
  return true;
}

export function initViewZoom() {
  canvas = $('annCanvas'); wrap = canvas.parentElement; label = $('zoomLabel');
  // Tekerlek = yakınlaştırma (kullanıcı isteği, 8 Ara 2026), imlecin altındaki nokta sabit.
  // Shift+tekerlek = tarayıcının kendi kaydırması (yatay). Kaydırmanın asıl yolu Boşluk/orta tuş + sürükle.
  // Adım deltaY ile orantılı: fare çentiği ~%14, dokunmatik yüzeyin küçük adımları yumuşak.
  wrap.addEventListener('wheel', (e) => {
    if (e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; // yatay (iki parmak) kaydırma tarayıcıda kalsın
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; // satır birimi → piksel (Firefox)
    zoomBy(Math.exp(-Math.max(-300, Math.min(300, dy)) * 0.0015), { x: e.clientX, y: e.clientY });
  }, { passive: false });
  $('zoomInBtn').onclick = () => zoomBy(STEP);
  $('zoomOutBtn').onclick = () => zoomBy(1 / STEP);
  label.onclick = resetZoom;
  new ResizeObserver(() => { if (scale == null) label.textContent = Math.round(current() * 100) + '%'; }).observe(wrap);

  // Boşluk + sürükle: kaydır (çizim yerine). Yakalama evresinde, çizimden önce.
  let space = false, pan = null;
  // Odak bir düğmede olabilir (fareyle tıklanınca odak orada kalır): Boşluk o düğmeye BASMASIN
  // (Geri al'a tıklayıp Boşlukla kaydırmak bir adım daha geri alıyordu). Düğmeler Boşlukta
  // keyup'ta tetiklenir → ikisinde de preventDefault. Yalnız yazı alanında Boşluk yazıdır.
  const typing = (t) => t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
  // işaretleme sahnesi görünür ve üstünde pencere (gönderiliyor / önizleme) yokken
  const active = () => wrap.offsetParent !== null && !overlayOpen() && !isLightboxOpen();
  const stop = () => { space = false; wrap.classList.remove('pan'); };
  addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || typing(e.target) || !active()) return;
    e.preventDefault(); space = true; wrap.classList.add('pan');
  });
  addEventListener('keyup', (e) => {
    if (e.code !== 'Space') return;
    if (!typing(e.target) && active()) e.preventDefault();
    stop();
  });
  addEventListener('blur', stop); // Boşluk basılıyken pencere değişirse kaydırmada takılı kalmasın
  wrap.addEventListener('pointerdown', (e) => {
    if (!space && e.button !== 1) return;
    e.preventDefault(); e.stopPropagation();
    pan = { x: e.clientX, y: e.clientY, l: wrap.scrollLeft, t: wrap.scrollTop };
    wrap.setPointerCapture(e.pointerId);
  }, true);
  wrap.addEventListener('pointermove', (e) => {
    if (!pan) return;
    e.stopPropagation();
    wrap.scrollLeft = pan.l - (e.clientX - pan.x); wrap.scrollTop = pan.t - (e.clientY - pan.y);
  }, true);
  wrap.addEventListener('pointerup', (e) => { if (pan) { pan = null; e.stopPropagation(); } }, true);
}
