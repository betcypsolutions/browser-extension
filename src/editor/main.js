// Editör girişi: bekleyen görüntüyü al, düğmeleri bağla, hangi sahneden
// başlanacağına karar ver. Bölge sayfada seçildiyse otomatik kırpılır;
// değilse elle kırpma. Sonra işaretleme → sohbet seçimi.
import { api } from '../shared/browser.js';
import { takeShot } from '../shared/shot-store.js';
import {
  $, flashBtn, gotoStage, currentStage, showToast, overlayOpen, CLOSE_WINDOW,
} from './ui.js';
import { shot } from './state.js';
import { initCrop, cropRegion, cropManual } from './crop.js';
import { initAnnotate, openAnnotate, annotatedDataUrl, handleAnnotateKey } from './annotate.js';
import { initPicker, showPreviewAndPick, prefetchChannels } from './picker.js';
import { copyImage, downloadImage, setSourceTitle } from './output.js';
import { ERR_AUTH } from '../shared/contract.js';
import { initLightbox, openLightbox, isLightboxOpen } from './lightbox.js';

/** Klavye kısayolunda/düğmede dışarı verilecek görsel: işaretlemedeyken ekranda görünen hâli. */
function currentImage() {
  return currentStage() === 'ann' ? annotatedDataUrl() : shot.dataUrl;
}

function isTyping(el) {
  // Onay kutusu (Tanı bilgisi) yazı alanı değil → kısayollar orada da çalışır.
  return el && ((el.tagName === 'INPUT' && el.type === 'text') || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

// Kopyala / İndir — düğme ya da kısayol. Geri bildirim o sahnedeki düğmenin üstünde.
const OUTPUT = {
  copy: { fn: copyImage, ok: '✓ Kopyalandı', btn: { ann: 'annCopyBtn', pick: 'copyBtn' } },
  download: { fn: downloadImage, ok: '✓ İndirildi', btn: { ann: 'annDlBtn', pick: 'dlBtn' } },
};
async function output(kind) {
  const o = OUTPUT[kind];
  const btn = $(o.btn[currentStage()]);
  if (!btn) return;
  flashBtn(btn, (await o.fn(currentImage())) ? o.ok : '✕ Olmadı');
}

/**
 * Eklenti yalnız sohbet kullanıcıları için değil: hesabı olmayan biri de yakala →
 * işaretle → indir/kopyala ile tek başına bir ekran görüntüsü aracı olarak kullanır.
 * Oturum yoksa ana eylem (mavi düğme, Enter) "İndir" olur; "Sohbete gönder" ikincil kalır
 * (tıklanırsa giriş/izin yolunu gösterir).
 */
function applySessionLayout(hasSession) {
  $('annDlBtn').classList.toggle('btn-primary', !hasSession);
  $('annDlBtn').classList.toggle('btn-ghost', hasSession);
  $('annNextBtn').classList.toggle('btn-primary', hasSession);
  $('annNextBtn').classList.toggle('btn-ghost', !hasSession);
  $('annDlBtn').title = hasSession ? 'Bilgisayara indir (Ctrl+S)' : 'Bilgisayara indir (Enter · Ctrl+S)';
  $('annNextBtn').title = hasSession ? 'Enter' : 'Göndermek için Ulak\'ta giriş yap';
  $('annHint').textContent = hasSession
    ? 'İşaretle, gizle — sonra sohbete gönder, indir ya da kopyala.'
    : 'İşaretle, gizle — sonra indir ya da kopyala. (Sohbete göndermek için Ulak\'ta giriş yap.)';
}

function onKeyDown(e) {
  // Overlay açıkken (gönderiliyor / hata / izin) kısayol yok: altındaki sahne
  // görünmüyor, kör bir eylem tetiklenmesin.
  // Tam ekran önizleme açıkken de yok — Esc'i lightbox kendisi dinler.
  if (overlayOpen() || isLightboxOpen() || isTyping(e.target)) return;
  const stage = currentStage();
  const mod = e.ctrlKey || e.metaKey;
  const k = (e.key || '').toLowerCase();   // otomatik doldurma key'siz keydown atar

  if (mod && k === 's') {
    e.preventDefault();   // tarayıcının "sayfayı kaydet"i burada anlamsız
    if (stage !== 'crop') output('download');
    return;
  }
  if (mod && k === 'c' && stage !== 'crop') {
    if (String(window.getSelection())) return;   // seçili metin varsa normal kopyala
    e.preventDefault();
    output('copy');
    return;
  }
  if (!mod && k === 'f' && stage !== 'crop') { e.preventDefault(); openLightbox(currentImage()); return; }
  // Enter: odak bir düğmedeyse tarayıcının kendi "tıkla"sı kazanır.
  if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
    if (stage === 'crop') { e.preventDefault(); $('cropBtn').click(); return; }
    // Ana eylem oturuma göre değişir (gönder ya da indir) → mavi düğme neyse o.
    if (stage === 'ann') { e.preventDefault(); document.querySelector('#annFooter .btn-primary').click(); return; }
  }
  if (stage === 'ann') handleAnnotateKey(e);
}

async function init() {
  const pendingShot = await takeShot(new URLSearchParams(location.search).get('id')); // okunur ve silinir
  if (!pendingShot || !pendingShot.dataUrl) {
    // Tek CLOSE_WINDOW: elde görüntü yok, editöre dönülecek bir şey de yok.
    showToast('err', 'Ekran görüntüsü bulunamadı. Lütfen tekrar yakalayın.', CLOSE_WINDOW);
    return;
  }

  $('sourceTitle').textContent = pendingShot.sourceTitle || '';
  setSourceTitle(pendingShot.sourceTitle);
  prefetchChannels().then((r) => applySessionLayout(!(r && r.error === ERR_AUTH))).catch(() => applySessionLayout(false));
  initCrop();
  initAnnotate();
  initLightbox();
  await initPicker(pendingShot.context);

  $('cancelBtn').onclick = () => window.close();
  $('annCancelBtn').onclick = () => window.close();
  $('backBtn').onclick = () => gotoStage('ann');     // sohbet → işaretlemeye dön
  $('cropBtn').onclick = () => { shot.dataUrl = cropManual(); openAnnotate(shot.dataUrl); };
  $('annFullBtn').onclick = () => openLightbox(annotatedDataUrl());
  $('annNextBtn').onclick = () => { shot.dataUrl = annotatedDataUrl(); showPreviewAndPick(); };

  // Çıktı seçenekleri
  for (const id of ['copyBtn', 'annCopyBtn']) $(id).onclick = () => output('copy');
  for (const id of ['dlBtn', 'annDlBtn']) $(id).onclick = () => output('download');

  document.addEventListener('keydown', onKeyDown);

  const shotEl = $('shot');
  shotEl.onload = () => {
    if (pendingShot.full) {
      // Tam sayfa: görsel zaten nihai → doğrudan işaretlemeye geç.
      shot.dataUrl = pendingShot.dataUrl;
      openAnnotate(shot.dataUrl);
    } else if (pendingShot.region) {
      shot.dataUrl = cropRegion(pendingShot.region);
      openAnnotate(shot.dataUrl);
    } else {
      gotoStage('crop'); // bölge yok → elle kırpma → işaretleme
    }
  };
  shotEl.src = pendingShot.dataUrl;
}

init();
