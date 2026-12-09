// Yakalama: bölge seçtir → görünür sekmeyi yakala (ya da tam sayfa birleştir) →
// sayfa bağlamını topla → editörü aç.
import { api } from '../shared/browser.js';
import { putShot } from '../shared/shot-store.js';
import { notify, errText } from './notify.js';
import { setState } from './state.js';
import { LOCAL } from '../shared/contract.js';

// Tarayıcı iç sayfaları — yakalama/enjeksiyon burada çalışmaz.
const BLOCKED_URL = /^(chrome|about|edge|moz-extension|chrome-extension|view-source|devtools|data):/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// SAYFAYA ENJEKTE EDİLİR — kendi kendine yeterli olmalı.
// Döner: {x,y,w,h,vw,vh,dpr} | 'FULL' (tıklama = görünür alanın tamamı) | 'CANCEL'.
// null yalnız enjeksiyon olmayan sayfada (çağıran) → editörde elle kırpma.
// vw/vh: görünüm genişliği — editör ölçeği görselin GERÇEK genişliğinden hesaplar
// (dpr; tarayıcı yakınlaştırması ve Firefox'un `scale` davranışıyla birebir tutmayabilir).
function regionSelectorInPage() {
  return new Promise((resolve) => {
    if (window.__lcRegionActive) { resolve('CANCEL'); return; }
    window.__lcRegionActive = true;
    const dpr = window.devicePixelRatio || 1;
    const Z = '2147483647';
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;cursor:crosshair;background:rgba(0,0,0,0.18);z-index:' + Z + ';';
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;border:2px solid #2563eb;background:rgba(37,99,235,0.12);display:none;pointer-events:none;z-index:' + Z + ';';
    const hint = document.createElement('div');
    hint.textContent = 'Sürükle: alan seç · Tıkla: görünen ekranın tamamı · Esc: iptal';
    hint.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);background:#111;color:#fff;padding:7px 14px;border-radius:9px;font:13px/1 system-ui,sans-serif;pointer-events:none;z-index:' + Z + ';box-shadow:0 4px 16px rgba(0,0,0,.4);';
    const root = document.documentElement;
    root.appendChild(ov); root.appendChild(box); root.appendChild(hint);
    let sx = 0, sy = 0, dragging = false;
    const cleanup = () => {
      ov.remove(); box.remove(); hint.remove();
      window.__lcRegionActive = false;
      window.removeEventListener('keydown', onKey, true);
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); cleanup(); resolve('CANCEL'); } };
    window.addEventListener('keydown', onKey, true);
    ov.addEventListener('mousedown', (e) => {
      dragging = true; sx = e.clientX; sy = e.clientY;
      box.style.display = 'block'; box.style.left = sx + 'px'; box.style.top = sy + 'px';
      box.style.width = '0px'; box.style.height = '0px';
    });
    ov.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      box.style.left = Math.min(sx, e.clientX) + 'px'; box.style.top = Math.min(sy, e.clientY) + 'px';
      box.style.width = Math.abs(e.clientX - sx) + 'px'; box.style.height = Math.abs(e.clientY - sy) + 'px';
    });
    ov.addEventListener('mouseup', (e) => {
      if (!dragging) return; dragging = false;
      const x = Math.min(sx, e.clientX), y = Math.min(sy, e.clientY);
      const w = Math.abs(e.clientX - sx), h = Math.abs(e.clientY - sy);
      cleanup();
      // Overlay kalkmış haliyle ekran tazelensin, sonra yakala (iki kare bekle).
      const done = () => resolve(w < 5 || h < 5 ? 'FULL' : { x, y, w, h, vw: window.innerWidth, vh: window.innerHeight, dpr });
      requestAnimationFrame(() => requestAnimationFrame(done));
    });
  });
}

// Sayfa bağlamı + debug tamponu (content/collector.js) — MAIN dünyadan okunur.
async function gatherContext(tabId) {
  try {
    const [res] = await api.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: () => ({
        url: location.href,
        title: document.title,
        ua: navigator.userAgent,
        vw: window.innerWidth, vh: window.innerHeight,
        sw: screen.width, sh: screen.height,
        lang: navigator.language,
        online: navigator.onLine,
        debug: (window.__lcDebugBuf || []).slice(-50),
      }),
    });
    return (res && res.result) || null;
  } catch (_) { return null; } // kısıtlı sayfa — bağlamsız devam
}

// Hassas veri konumları (content/sensitive-scan.js). Yakalamayı asla bozmaz: hata → null.
// mode 'visible' → görünüm koordinatı · 'full' → belge koordinatı. → {vw, rects} | null
// Ayarlar'dan açılmadıysa sayfaya hiç dokunulmaz (varsayılan KAPALI — kullanıcı kararı, 8 Ara 2026).
async function scanSensitive(tabId, mode) {
  try {
    if (!(await api.storage.local.get(LOCAL.autoMask))[LOCAL.autoMask]) return null;
    await api.scripting.executeScript({ target: { tabId }, files: ['content/sensitive-scan.js'] });
    const [res] = await api.scripting.executeScript({
      target: { tabId },
      func: (m) => globalThis.__ulakScan.scan(m),
      args: [mode],
    });
    return (res && res.result) || null;
  } catch (_) { return null; } // kısıtlı sayfa — maskesiz devam, kullanıcı elle gizler
}

// captureVisibleTab saniyede ~2 çağrı sınırına takılırsa kısa bekleyip yeniden dene.
async function captureWithRetry(windowId, tries) {
  for (let i = 0; i < tries - 1; i++) {
    try { return await api.tabs.captureVisibleTab(windowId, { format: 'png' }); }
    catch (_) { await sleep(550); }
  }
  return api.tabs.captureVisibleTab(windowId, { format: 'png' });
}

async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return 'data:' + (blob.type || 'image/png') + ';base64,' + btoa(bin);
}

// Kaydırır ve GERÇEKTEN varılan konumu döner: tarayıcı sayfa sonunda (yükseklik − görünüm)
// durur; istenen değer kullanılırsa son dilim yanlış yere çizilir.
async function scrollTo(tabId, y) {
  const [res] = await api.scripting.executeScript({ target: { tabId }, func: (yy) => { window.scrollTo(0, yy); return window.scrollY; }, args: [y] });
  return res && typeof res.result === 'number' ? res.result : y;
}

// Sayfayı kaydırıp parça parça yakalar, tek uzun görselde birleştirir.
async function captureFullPage(tab) {
  const [res] = await api.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => ({
      sh: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0),
      ch: window.innerHeight,
      cw: window.innerWidth,
      dpr: window.devicePixelRatio || 1,
      y0: window.scrollY,
    }),
  });
  const m = res && res.result;
  if (!m) throw new Error('Sayfa ölçülemedi');

  // Tuvalin piksel yüksekliği tarayıcı sınırını (~32.767 px) aşmamalı; yüksek
  // DPR'de 16.000 CSS px bunu aşıp görseli boş bırakıyordu.
  const totalCss = Math.min(m.sh, 16000, Math.floor(32000 / m.dpr));
  const canvas = new OffscreenCanvas(Math.round(m.cw * m.dpr), Math.round(totalCss * m.dpr));
  const ctx = canvas.getContext('2d');

  try {
    for (let yCss = 0, guard = 0; yCss < totalCss && guard < 80; yCss += m.ch, guard++) {
      const atY = await scrollTo(tab.id, yCss);
      await sleep(450); // yerleşsin + oran sınırı
      const bmp = await createImageBitmap(await (await fetch(await captureWithRetry(tab.windowId, 3))).blob());
      // Son dilimde atY < yCss olur (örtüşme): gerçek konuma çizmek örtüşeni üst üste bindirir,
      // tekrar eden içerik oluşmaz.
      const drawY = Math.round(atY * m.dpr);
      const srcH = Math.min(bmp.height, canvas.height - drawY); // son dilim taşmasın
      if (srcH > 0) ctx.drawImage(bmp, 0, 0, bmp.width, srcH, 0, drawY, bmp.width, srcH);
      bmp.close();
    }
  } finally {
    await scrollTo(tab.id, m.y0); // hata olsa da kullanıcının kaydırması geri gelsin
  }

  // KAYIPSIZ PNG. Eskiden storage.session kotası yüzünden JPEG %92'ydi; aktarım artık
  // IndexedDB'den (shared/shot-store.js) olduğu için boyut sınırı yok.
  return blobToDataUrl(await canvas.convertToBlob({ type: 'image/png' }));
}

async function activeCapturableTab() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (!tab) return null;
  if (BLOCKED_URL.test(tab.url || '')) {
    await notify('Bu sayfa yakalanamıyor', 'Tarayıcı iç sayfaları (chrome://, about: vb.) görüntülenemez.');
    return null;
  }
  await setState({ captureTabId: tab.id });
  return tab;
}

// Editör KENDİ penceresinde açılır (kapat/küçült düğmeleriyle — kullanıcı kararı; sekme
// denendi, geri alındı). Ekrana yayma editörün içinden de denenir (editor/window-fit.js).
//
// Her tarayıcıda 'popup' pencere: sekme/adres çubuğu yok, verilen boyutta açılır.
// Firefox'ta bir süre 'normal' pencere denendi (popup'ı Linux pencere yöneticisi büyütmüyor:
// başlığa çift tık, □, kenardan çekme çalışmıyor). Bedeli ağır çıktı: sekme çubuğuyla "yeni sekme"
// gibi görünüyordu ve Firefox son pencere büyükse onu da büyük açıyordu. Kullanıcı kararı
// (8 Ara 2026): popup; büyütme editördeki düğme/M ile (window-fit.js boyut vererek büyütür).

async function openEditor(shot) {
  const id = await putShot(shot);
  await api.windows.create({
    url: api.runtime.getURL('editor/editor.html?id=' + encodeURIComponent(id)),
    type: 'popup', width: 1100, height: 780,
  });
}

/** Bölge (ya da tıklamayla görünür alanın tamamı). */
export async function captureRegion() {
  try {
    const tab = await activeCapturableTab();
    if (!tab) return;
    let region = null;
    try {
      const [res] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: regionSelectorInPage });
      region = res ? res.result : null;
    } catch (_) {
      region = null; // enjeksiyon olmayan sayfa → görünür alanın tamamı
    }
    if (region === 'CANCEL') return;
    const dataUrl = await api.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    if (!dataUrl) { await notify('Yakalama başarısız', 'Ekran görüntüsü alınamadı.'); return; }
    await openEditor({
      dataUrl,
      region: region && typeof region === 'object' ? region : null,
      full: region === 'FULL', // tıklama: görüntü zaten nihai → doğrudan işaretleme
      masks: await scanSensitive(tab.id, 'visible'),
      sourceTitle: tab.title || '',
      context: await gatherContext(tab.id),
    });
  } catch (e) {
    await notify('Yakalama başarısız', errText(e));
  }
}

export async function captureFull() {
  try {
    const tab = await activeCapturableTab();
    if (!tab) return;
    await notify('Tam sayfa yakalanıyor…', 'Sayfa kaydırılıp birleştiriliyor, birkaç saniye sürebilir.');
    const dataUrl = await captureFullPage(tab);
    // Kaydırma bittikten SONRA: tembel yüklenen içerik de artık sayfada.
    const masks = await scanSensitive(tab.id, 'full');
    await openEditor({ dataUrl, region: null, full: true, masks, sourceTitle: tab.title || '', context: await gatherContext(tab.id) });
  } catch (e) {
    await notify('Tam sayfa yakalama başarısız', errText(e));
  }
}
