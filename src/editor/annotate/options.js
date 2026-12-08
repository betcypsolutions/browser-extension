// Araç çubuğundaki seçenekler: renk, kalınlık, dolgu, çizgi, ok ucu, yazı boyu ve stili.
// Hangi seçenek hangi şekle uygulanır: TEK KAYNAK = FOR. Çubukta görünen gruplar da,
// seçili şekle uygulanan ayar da buradan okunur; yeni seçenek = bir satır + editor.html'de bir grup.
import { api } from '../../shared/browser.js';
import { LOCAL } from '../../shared/contract.js';

export const FOR = {
  color: ['pen', 'highlight', 'arrow', 'line', 'rect', 'ellipse', 'text', 'step', 'zoom'],
  wm: ['pen', 'highlight', 'arrow', 'line', 'rect', 'ellipse', 'step', 'zoom'],
  fill: ['rect', 'ellipse'],
  corner: ['rect'],
  pstyle: ['pen'],
  alpha: ['pen', 'arrow', 'line', 'rect', 'ellipse', 'text', 'step'],
  dash: ['rect', 'ellipse', 'arrow', 'line'],
  head: ['arrow'],
  tsize: ['text'],
  tstyle: ['text'],
  tfont: ['text'],
  zlevel: ['zoom'],
  blevel: ['blur'],
  sstyle: ['spot'],
  'hint-spot': ['spot'],
  'hint-blur': ['blur'],
  'hint-redact': ['redact'],
  'hint-select': ['select'],
};

/** Yeni şekillerin ayarları (son seçilenler — bir sonraki açılışta da geçerli). */
export const opts = { color: '#ef4444', wm: 2, fill: 'none', dash: 'solid', head: 'end', tsize: 'm', tstyle: 'outline', tfont: 'sans', zlevel: '2', corner: 'sharp', pstyle: 'solid', alpha: '1', blevel: 'm', sstyle: 'dim' };
const NAMES = Object.keys(opts);

function setPressed(el, on) { el.classList.toggle('active', on); el.setAttribute('aria-pressed', String(on)); }

/**
 * Çubuğu düzenlenen şeye göre göster.
 * kind: seçili şeklin tipi, yoksa aracın adı ('select' = seçim aracı, boşta).
 * values: o şeklin ayarları (seçili şekil) ya da yeni şekil ayarları.
 */
export function showOptions(kind, values) {
  document.querySelectorAll('.dock-group[data-group]').forEach((g) => { g.hidden = !FOR[g.dataset.group].includes(kind); });
  document.querySelectorAll('.sw[data-color]').forEach((b) => setPressed(b, b.dataset.color === values.color));
  const custom = document.querySelector('.sw-custom');
  const isCustom = ![...document.querySelectorAll('.sw[data-color]')].some((b) => b.dataset.color === values.color);
  custom.classList.toggle('active', isCustom); // <label>: aria-pressed geçersiz; input'un kendi etiketi var
  if (isCustom) custom.style.setProperty('--c', values.color);
  document.querySelectorAll('.w[data-w]').forEach((b) => setPressed(b, parseFloat(b.dataset.w) === values.wm));
  document.querySelectorAll('.opt[data-opt]').forEach((b) => setPressed(b, String(values[b.dataset.opt]) === b.dataset.val));
  const font = document.querySelector('.font-item[data-val="' + values.tfont + '"]') || document.querySelector('.font-item');
  const label = document.getElementById('fontLabel');
  label.textContent = font.textContent; label.className = 'pop-label tf-' + font.dataset.val;
}

/** Şeklin çubukta gösterilecek ayarları (eksik olan → yeni şekil ayarı). */
export function valuesOf(s) {
  const v = { ...opts };
  for (const n of NAMES) if (s[n] != null) v[n] = s[n];
  return v;
}

/**
 * Düğmeleri bağla. onPick(ad, değer): kullanıcı bir ayar seçti (geçmişe yazılır).
 * onPreview: renk seçicide sürüklerken her adım — yalnız önizleme, geçmiş/kayıt yok.
 */
export function initOptions(onPick, onPreview) {
  document.querySelectorAll('.sw[data-color]').forEach((b) => { b.onclick = () => onPick('color', b.dataset.color); });
  const input = document.getElementById('customColor');
  input.addEventListener('input', () => onPreview('color', input.value));
  input.addEventListener('change', () => onPick('color', input.value));
  document.querySelectorAll('.w[data-w]').forEach((b) => { b.onclick = () => onPick('wm', parseFloat(b.dataset.w)); });
  document.querySelectorAll('.opt[data-opt]').forEach((b) => { b.onclick = () => onPick(b.dataset.opt, b.dataset.val); });
  // Yazı tipi menüsü: tetiğin altında (sığmazsa üstünde) açılır, seçimde kapanır; ok tuşlarıyla gezilir.
  const menu = document.getElementById('fontMenu'), trigger = document.getElementById('fontTrigger');
  menu.addEventListener('toggle', (e) => {
    trigger.setAttribute('aria-expanded', String(e.newState === 'open'));
    if (e.newState !== 'open') return;
    const r = trigger.getBoundingClientRect(), h = menu.offsetHeight;
    menu.style.left = Math.min(r.left, innerWidth - menu.offsetWidth - 8) + 'px';
    menu.style.top = (r.bottom + 6 + h < innerHeight ? r.bottom + 6 : Math.max(8, r.top - 6 - h)) + 'px';
    (menu.querySelector('.active') || menu.querySelector('button')).focus();
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('.font-item')) { menu.hidePopover(); trigger.focus(); } });
  menu.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...menu.querySelectorAll('button')], i = items.indexOf(document.activeElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
  });
}

// ---------- hatırlama ----------

export async function loadPrefs() {
  try {
    const p = (await api.storage.local.get(LOCAL.annPrefs))[LOCAL.annPrefs] || {};
    // Saydamlık OTURUMLUK ayar: yazılmaz (savePrefs), eski sürümün yazdığı kayıt da okunmaz. Bir kez %40
    // seçilince sonraki açılışlarda bütün çizimler soluk çıkıyor, "kalem tam renkli değil" sanılıyordu (8 Ara 2026).
    for (const n of NAMES) if (n !== 'alpha' && p[n] != null && typeof p[n] === typeof opts[n]) opts[n] = p[n];
    return typeof p.tool === 'string' ? p.tool : null;
  } catch (_) { return null; /* okunamazsa varsayılanlar */ }
}

export function savePrefs(tool) {
  const { alpha, ...keep } = opts; // saydamlık oturumluk: yazılmaz (loadPrefs'e bak)
  api.storage.local.set({ [LOCAL.annPrefs]: { ...keep, tool } }).catch(() => { /* hatırlanmazsa varsayılan */ });
}
