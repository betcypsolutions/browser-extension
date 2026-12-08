// Editör penceresinin boyutu.
//
// Editör kendi penceresinde açılır (kapat/küçült düğmeleri olsun — kullanıcı kararı,
// 8 Ara 2026; sekme denendi ve geri alındı). Ama Firefox (Linux) uzantının popup
// penceresinde state 'maximized'/'fullscreen' isteğini sessizce yok sayıyor, pencere
// yöneticisi de kenardan boyutlandırtmıyor. Boyut vermek ise çalışıyor. Bu yüzden: durum
// istenir, kısa süre sonra pencere ekranı kaplamıyorsa ekran ölçüsü verilir. Konum isteği
// de yok sayılabildiği için (pencere sola taşıyordu) büyütmede kenarlardan pay bırakılır.
import { api } from '../shared/browser.js';
import { LOCAL } from '../shared/contract.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const covers = (w, h) => window.outerWidth >= w - 60 && window.outerHeight >= h - 60;

/** state: 'maximized' (çalışma alanı) | 'fullscreen' (tüm ekran). Önceki durumu döner (geri almak için). */
export async function fitWindow(state) {
  const w = await api.windows.getCurrent();
  const before = { id: w.id, state: w.state, left: w.left, top: w.top, width: w.width, height: w.height };
  const full = state === 'fullscreen';
  const W = full ? screen.width : screen.availWidth;
  const H = full ? screen.height : screen.availHeight;
  try { await api.windows.update(w.id, { state }); } catch (_) { /* aşağıdaki yedek yol */ }
  await sleep(250);
  if (!covers(W, H)) {
    const m = full ? 0 : 24;
    await api.windows.update(w.id, {
      state: 'normal', width: W - 2 * m, height: H - 2 * m,
      left: (full ? 0 : (screen.availLeft || 0)) + m, top: (full ? 0 : (screen.availTop || 0)) + m,
    }).catch((e) => console.warn('[ulak] pencere büyütülemedi', e));
  }
  return before;
}

/** fitWindow'dan dönen duruma geri al. */
export function restoreWindow(b) {
  if (!b) return;
  const upd = b.state === 'normal'
    ? { state: 'normal', left: b.left, top: b.top, width: b.width, height: b.height }
    : { state: b.state };
  api.windows.update(b.id, upd).catch(() => {});
}

// Küçük boyut: ekranın ortasında, ekrandan büyük olmayan.
const NORMAL = { w: 1100, h: 780 };
let size = 'normal';

function centeredNormal() {
  const w = Math.min(NORMAL.w, screen.availWidth), h = Math.min(NORMAL.h, screen.availHeight);
  return {
    state: 'normal', width: w, height: h,
    left: (screen.availLeft || 0) + Math.round((screen.availWidth - w) / 2),
    top: (screen.availTop || 0) + Math.round((screen.availHeight - h) / 2),
  };
}

async function applySize(next, btn) {
  size = next;
  if (next === 'max') await fitWindow('maximized');
  else {
    const w = await api.windows.getCurrent();
    await api.windows.update(w.id, centeredNormal()).catch((e) => console.warn('[ulak] pencere küçültülemedi', e));
  }
  if (btn) {
    const label = next === 'max' ? 'Pencereyi küçült' : 'Pencereyi ekrana yay';
    btn.dataset.size = next; // editor.css hangi ikonun görüneceğini buradan seçer
    btn.title = label + ' (M)';
    btn.setAttribute('aria-label', label);
  }
}

/**
 * Son seçilen boyutla aç ve düğmeyi bağla. Varsayılan NORMAL pencere: kendiliğinden ekranı
 * kaplaması istenmedi (kullanıcı, 8 Ara 2026) — büyütmek kullanıcının seçimi (M / düğme).
 */
export async function initWindowSize(btn) {
  const saved = (await api.storage.local.get(LOCAL.editorSize))[LOCAL.editorSize];
  btn.onclick = () => toggleWindowSize(btn);
  await applySize(saved === 'max' ? 'max' : 'normal', btn);
}

export function toggleWindowSize(btn) {
  const next = size === 'max' ? 'normal' : 'max';
  api.storage.local.set({ [LOCAL.editorSize]: next }).catch(() => {});
  return applySize(next, btn);
}
