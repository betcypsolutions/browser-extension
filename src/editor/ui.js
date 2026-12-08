// Sayfa geneli arayüz parçaları: sahne geçişi, overlay/toast, oturum uyarıları.
import { api } from '../shared/browser.js';

export const $ = (id) => document.getElementById(id);

/** Düğmenin yazısını kısa süre değiştir. İkonlu düğmede yalnız .lbl değişir (ikon kalır). */
export function flashBtn(btn, text, ok = true) {
  const el = btn.querySelector('.lbl') || btn;
  el.dataset.orig ??= el.textContent; // art arda basışta "Kopyalandı" asıl yazı sanılmasın
  clearTimeout(btn._flash);
  btn.classList.remove('is-ok', 'is-err');
  el.textContent = text;
  btn.classList.add(ok ? 'is-ok' : 'is-err');
  btn._flash = setTimeout(() => { el.textContent = el.dataset.orig; btn.classList.remove('is-ok', 'is-err'); }, 1400);
}

/** editor.html'deki ikon setinden bir ikon (<svg><use href="#i-ad">). */
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'i');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(NS, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}

// ---------- sahneler ----------
let stage = 'crop';   // html'de başlangıçta açık olan sahne

export function gotoStage(which) {
  stage = which;
  ['crop', 'ann', 'pick'].forEach((s) => {
    const el = $(s + 'Stage');
    if (el) el.classList.toggle('active', s === which);
    const f = $(s + 'Footer');
    if (f) f.style.display = s === which ? 'flex' : 'none';
  });
}

/** 'crop' | 'ann' | 'pick' — klavye kısayolları sahneye göre davranır. */
export const currentStage = () => stage;

// ---------- overlay / toast ----------
// Overlay'deki kapatma düğmesinin ne yapacağı.
// Eskiden HER zaman window.close() idi. Kurtarılabilir bir hatada (oturum yok,
// gönderim başarısız) overlay ekranı kapladığı için tek tıklanabilir düğme oydu
// ve ekran görüntüsünü çöpe atıyordu — altındaki "İndir"e erişmenin yolu yoktu.
// Artık varsayılan editöre DÖNMEK; pencere yalnızca kurtarılacak içerik
// kalmadığında kapanır.
export const CLOSE_NONE = 0;     // düğme yok — akış kendi kapanır (ilerleme/başarı)
export const CLOSE_DISMISS = 1;  // overlay kalkar, editör olduğu yerden devam eder
/**
 * Editör sekmesini kapat (tarayıcı yakalanan sekmeye döner). window.close() bir uzantı
 * sekmesini her tarayıcıda kapatmayabilir; tabs API kesin.
 */
export async function closeEditor() {
  try { await api.tabs.remove((await api.tabs.getCurrent()).id); } catch (_) { window.close(); }
}

export const CLOSE_WINDOW = 2;   // pencereyi kapat — geri dönülecek içerik yok

export function hideOverlay() {
  $('overlay').classList.remove('show');
}

export const overlayOpen = () => $('overlay').classList.contains('show');

/**
 * `content` string ise DÜZ METİN olarak basılır (textContent). Sunucu/background
 * hata metni ve sohbet adı buraya girer — HTML olarak yorumlanmamalı (eskiden
 * innerHTML'e eklendikleri için "<img onerror=…>" adlı bir kanal editörde
 * çalışırdı). Biçimli içerik gerekiyorsa Node verilir (bkz. fromTemplate).
 */
export function showToast(kind, content, closeMode = CLOSE_NONE) {
  const t = $('toast');
  t.className = 'toast ' + (kind || '');
  t.replaceChildren(typeof content === 'string' ? document.createTextNode(content) : content);
  if (closeMode) {
    const act = document.createElement('div');
    act.className = 'act';
    const btn = document.createElement('button');
    btn.className = 'btn btn-ghost';
    btn.textContent = closeMode === CLOSE_WINDOW ? 'Kapat' : '← Geri dön';
    btn.onclick = closeMode === CLOSE_WINDOW ? closeEditor : hideOverlay;
    act.appendChild(btn);
    t.appendChild(act);
  }
  $('overlay').classList.add('show');
}

/** Dönen spinner + düz metin (metin kaçışlanır). */
export function spinnerText(text) {
  const f = document.createDocumentFragment();
  const sp = document.createElement('span');
  sp.className = 'spinner';
  f.append(sp, ' ' + text);
  return f;
}

/** editor.html'deki <template id="..."> kopyası. Biçimli sabit metinler orada durur → kodda innerHTML yok. */
function fromTemplate(id) {
  return $(id).content.cloneNode(true);
}

// ---------- oturum / izin ----------
// Oturum/izin sorunu. İki durum:
//  (a) needsPermission → Firefox MV3'te "tüm siteler" host izni verilmemiş; gömülü
//      chat iframe'inden (chat-panel.cypplus.com) token okunamıyor → "İzin Ver" butonu göster,
//      kullanıcı jestiyle permissions.request çağır, verilince işlemi tekrar dene.
//  (b) izin var ama token yok → kullanıcı chat'e giriş yapmamış.
// "İzin Ver" düğmesini bir kaba bağlar. Overlay ve satır içi uyarı aynı akışı
// paylaşsın diye ayrıldı — iki yerde iki kopya izin kodu tutmak istemiyoruz.
function wireGrantButton(btn, onRetry) {
  if (!btn) return;
  btn.onclick = async () => {
    let granted = false;
    try { granted = await api.permissions.request({ origins: ['<all_urls>'] }); } catch (_) { granted = false; }
    if (granted) {
      hideOverlay();
      if (typeof onRetry === 'function') onRetry();
      else showToast('ok', '✓ İzin verildi. Tekrar dene.', CLOSE_DISMISS);
    } else {
      showToast('err', 'İzin verilmedi. about:addons → uzantı → İzinler\'den elle açabilirsin.', CLOSE_DISMISS);
    }
  };
}

/** Gönderim sırasında oturum/izin yoksa (overlay). */
export function showLoginError(needsPermission, onRetry) {
  if (needsPermission) {
    showToast('err', fromTemplate('tplPermOverlay'),
      CLOSE_DISMISS);
    wireGrantButton($('grantBtn'), onRetry);
    return;
  }
  showToast('err', fromTemplate('tplLoginOverlay'),
    CLOSE_DISMISS);
}

// Oturum yokken kanal listesi yerine gösterilen SATIR İÇİ uyarı.
// Bilerek overlay DEĞİL: kanal listesi sayfa açılır açılmaz kendiliğinden
// yükleniyor, oturum yoksa overlay daha kullanıcı hiçbir şey yapmadan ekranı
// kaplıyordu ve "İndir"/"Kopyala" düğmelerini erişilemez kılıyordu. Gönderme
// dışındaki her şey oturumsuz da çalışmalı.
export function showLoginInline(box, needsPermission, onRetry) {
  if (needsPermission) {
    box.replaceChildren(fromTemplate('tplPermInline'));
    wireGrantButton($('grantBtnInline'), onRetry);
    return;
  }
  box.replaceChildren(fromTemplate('tplLoginInline'));
  const r = $('retryChannels');
  if (r && typeof onRetry === 'function') r.onclick = onRetry;
}
