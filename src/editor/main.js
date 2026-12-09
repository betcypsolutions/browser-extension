// Editör girişi: bekleyen görüntüyü al, düğmeleri bağla, hangi sahneden
// başlanacağına karar ver. Bölge sayfada seçildiyse otomatik kırpılır;
// değilse elle kırpma. Sonra işaretleme → sohbet seçimi.
import { api } from '../shared/browser.js';
import { takeShot } from '../shared/shot-store.js';
import {
  $, flashBtn, gotoStage, currentStage, showToast, overlayOpen, CLOSE_WINDOW, closeEditor,
} from './ui.js';
import { shot } from './state.js';
import { initCrop, cropRegion, cropManual, cropNone } from './crop.js';
import { maskRects } from './crop-math.js';
import { initAnnotate, openAnnotate, annotatedDataUrl, handleAnnotateKey, onShapesChange, clearAutoMasks } from './annotate/annotate.js';
import { initPicker, showPreviewAndPick, prefetchChannels } from './picker/picker.js';
import { copyImage, downloadImage, setSourceTitle } from './output.js';
import { ERR_AUTH } from '../shared/contract.js';
import { initLightbox, openLightbox, isLightboxOpen } from './lightbox.js';
import { initWindowSize, toggleWindowSize } from './window-fit.js';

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
  copy: { fn: copyImage, ok: 'Kopyalandı', btn: { ann: 'annCopyBtn', pick: 'copyBtn' } },
  download: { fn: downloadImage, ok: 'İndirildi', btn: { ann: 'annDlBtn', pick: 'dlBtn' } },
};
async function output(kind) {
  const o = OUTPUT[kind];
  const btn = $(o.btn[currentStage()]);
  if (!btn) return;
  await document.fonts.ready; // yeni seçilen yazı tipi yüklenmeden çıktı alınırsa yedek aileyle çıkardı
  const done = await o.fn(currentImage());
  flashBtn(btn, done ? o.ok : 'Olmadı', done);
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
  if (e.target.closest?.(':popover-open')) return; // açılır menü kendi tuşlarını (ok, Esc) kullanır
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
  if (!mod && k === 'm') { e.preventDefault(); toggleWindowSize($('sizeBtn')); return; }
  if (!mod && k === 'f' && stage !== 'crop') { e.preventDefault(); openLightbox(currentImage()); return; }
  // Enter: odak bir düğmedeyse tarayıcının kendi "tıkla"sı kazanır.
  if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
    if (stage === 'crop') { e.preventDefault(); $('cropBtn').click(); return; }
    // Ana eylem oturuma göre değişir (gönder ya da indir) → mavi düğme neyse o.
    if (stage === 'ann') { e.preventDefault(); document.querySelector('#annFooter .btn-primary').click(); return; }
  }
  if (stage === 'ann') handleAnnotateKey(e);
}

const KIND_LABEL = {
  iban: 'IBAN', card: 'kart numarası', tckn: 'TC kimlik no', phone: 'telefon', email: 'e-posta', password: 'şifre alanı',
};
/** "🛡 Gizlendi: 3 e-posta, 1 IBAN" — o an ekranda duran otomatik kutulardan türetilir. */
function showMaskInfo(masks) {
  $('maskInfo').hidden = $('maskCard').hidden = !masks.length;
  if (!masks.length) return;
  const count = {};
  for (const m of masks) count[m.kind] = (count[m.kind] || 0) + 1;
  $('maskText').textContent = 'Otomatik gizlendi: ' + Object.entries(count).map(([k, n]) => n + ' ' + (KIND_LABEL[k] || k)).join(', ');
}

async function init() {
  initWindowSize($('sizeBtn')).catch(() => {}); // son seçilen boyut; görüntü yüklenirken uygulanır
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
  onShapesChange(showMaskInfo);
  $('maskClearBtn').onclick = clearAutoMasks;
  initLightbox();
  await initPicker(pendingShot.context);

  $('cancelBtn').onclick = closeEditor;
  $('annCancelBtn').onclick = closeEditor;
  $('backBtn').onclick = () => gotoStage('ann');     // sohbet → işaretlemeye dön
  $('cropBtn').onclick = () => toAnnotate(cropManual());
  $('annFullBtn').onclick = () => openLightbox(annotatedDataUrl());
  $('annNextBtn').onclick = async () => { await document.fonts.ready; shot.dataUrl = annotatedDataUrl(); showPreviewAndPick(); };

  // Çıktı seçenekleri
  for (const id of ['copyBtn', 'annCopyBtn']) $(id).onclick = () => output('copy');
  for (const id of ['dlBtn', 'annDlBtn']) $(id).onclick = () => output('download');

  document.addEventListener('keydown', onKeyDown);

  const shotEl = $('shot');
  // Kırpılmış görsel + otomatik gizlenen hassas alanlar → işaretleme.
  function toAnnotate({ dataUrl, rect }) {
    shot.dataUrl = dataUrl;
    const masks = maskRects(pendingShot.masks, shotEl.naturalWidth, rect);
    openAnnotate(dataUrl, masks);
  }

  shotEl.onload = () => {
    if (pendingShot.full) toAnnotate(cropNone());          // tam sayfa ya da tıklama: görsel zaten nihai
    else if (pendingShot.region) toAnnotate(cropRegion(pendingShot.region));
    else gotoStage('crop');                                 // bölge yok → elle kırpma
  };
  shotEl.src = pendingShot.dataUrl;
}

init();
