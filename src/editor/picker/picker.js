// Sohbet seçme ekranı: önizleme, mod (onayla / direkt), çoklu seçim, liste.
// Veri channels.js'te, gönderim send.js'te.
import { api } from '../../shared/browser.js';
import { LOCAL, ERR_AUTH } from '../../shared/contract.js';
import { $, gotoStage, showLoginInline, icon } from '../ui.js';
import { shot } from '../state.js';
import { openLightbox } from '../lightbox.js';
import { channelView, allChannels, recentList, fetchChannels } from './channels.js';
import { sendTo, handoffToComposer, setPageContext } from './send.js';

export { prefetchChannels } from './channels.js';

const selectedIds = new Set(); // çoklu gönderim için işaretli kanal id'leri
let multiMode = false;        // çoklu seçim modu açık mı
let sendMode = 'confirm';     // 'confirm' = sohbette onayla · 'direct' = anında gönder

/** Listede tek satırlık bilgi/hata. Metin dışarıdan gelebilir → textContent. */
function setEmpty(text) {
  const d = document.createElement('div');
  d.className = 'empty';
  d.textContent = text;
  $('chatList').replaceChildren(d);
}

function updateMultiBar() {
  const btn = $('sendSelBtn');
  const n = selectedIds.size;
  btn.style.display = (multiMode && n) ? 'inline-flex' : 'none';
  btn.textContent = 'Seçilenlere gönder (' + n + ')';
}

function updateHint() {
  const h = $('pickHint');
  if (multiMode) h.textContent = 'Sohbetleri seç → "Seçilenlere gönder". Çoklu gönderim anında iletilir.';
  else if (sendMode === 'confirm') h.textContent = 'Bir sohbete tıkla → görsel o sohbetin kutusuna düşer; sen onaylayıp gönderirsin.';
  else h.textContent = 'Bir sohbete tıkla → anında gönderilir.';
}

// Mod düğmelerini + listedeki işaretleri ekranla eşitle.
function applyModeUI() {
  document.querySelectorAll('#modeSeg button').forEach((b) => b.classList.toggle('active', b.dataset.mode === sendMode));
  const confirmBtn = document.querySelector('#modeSeg button[data-mode="confirm"]');
  confirmBtn.disabled = multiMode;
  confirmBtn.style.opacity = multiMode ? '0.4' : '';
  const mb = $('multiToggle');
  mb.classList.toggle('active', multiMode);
  mb.querySelector('.lbl').textContent = multiMode ? 'Çoklu seçimi kapat' : 'Çoklu seç';
  updateMultiBar();
  updateHint();
}

function setMultiMode(on) {
  multiMode = on;
  // Çoklu gönderim her zaman direkt iletilir. Bu kullanıcının SEÇİMİ değil,
  // modun zorlaması → hatırlanan moda (LOCAL.sendMode) yazılmaz.
  if (on) sendMode = 'direct';
  if (!on) {
    selectedIds.clear();
    document.querySelectorAll('.chat-item.selected').forEach((r) => r.classList.remove('selected'));
  }
  applyModeUI();
}

/** Kullanıcı mod düğmesine bastı → uygula ve bir sonraki açılış için hatırla. */
function setSendMode(mode) {
  if (mode === 'confirm' && multiMode) setMultiMode(false);  // onaylama tekli akıştır
  sendMode = mode;
  applyModeUI();
  api.storage.local.set({ [LOCAL.sendMode]: mode }).catch(() => { /* hatırlanmazsa varsayılan kalır */ });
}

function toggleSelect(id, row) {
  if (selectedIds.has(id)) { selectedIds.delete(id); row.classList.remove('selected'); }
  else { selectedIds.add(id); row.classList.add('selected'); }
  updateMultiBar();
}

// Tek sohbet seçildiğinde moda göre: onaylat (kutuya düşür) ya da anında gönder.
function dispatchTo(ids) {
  if (sendMode === 'confirm' && !multiMode && ids.length === 1) handoffToComposer(ids[0]);
  else sendTo(ids);
}

function makeChatBtn(c, v) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'chat-item' + (selectedIds.has(c.id) ? ' selected' : '');
  row.dataset.id = c.id;
  const av = document.createElement('span');
  av.className = 'av';
  const ini = document.createElement('span');
  ini.className = 'av-initial'; ini.textContent = v.initial;
  const chk = document.createElement('span');
  chk.className = 'av-check'; chk.append(icon('check'));
  av.append(ini, chk);
  const info = document.createElement('span');
  info.className = 'info';
  const st = document.createElement('strong'); st.textContent = v.name;
  const sm = document.createElement('small'); sm.textContent = v.sub;
  info.append(st, sm);
  const go = document.createElement('span');
  go.className = 'go'; go.append(icon('next'));
  row.append(av, info, go);
  row.onclick = (e) => {
    // Çoklu mod ya da Ctrl/Cmd/Shift+tık → seçime ekle/çıkar; düz tık → moda göre gönder.
    if (multiMode || e.ctrlKey || e.metaKey || e.shiftKey) {
      if (!multiMode) setMultiMode(true);
      toggleSelect(c.id, row);
    } else {
      dispatchTo([c.id]);
    }
  };
  return row;
}

function addLabel(list, text) {
  const h = document.createElement('div');
  h.className = 'list-label';
  h.textContent = text;
  list.appendChild(h);
}

function renderChannels(filter) {
  const list = $('chatList');
  const q = (filter || '').toLowerCase().trim();
  list.replaceChildren();
  const all = allChannels().map((c) => ({ c, v: channelView(c) }));

  if (!q) {
    const recentRows = recentList()
      .map((r) => all.find((x) => x.c.id === r.id))
      .filter(Boolean);
    const recentIds = new Set(recentRows.map((x) => x.c.id));
    const rest = all.filter((x) => !recentIds.has(x.c.id)); // Son'dakileri Tümü'den çıkar
    if (recentRows.length) {
      addLabel(list, 'Son');
      recentRows.forEach(({ c, v }) => list.appendChild(makeChatBtn(c, v)));
      if (rest.length) addLabel(list, 'Tümü');
    }
    rest.forEach(({ c, v }) => list.appendChild(makeChatBtn(c, v)));
    return;
  }

  const rows = all.filter(({ v }) => v.name.toLowerCase().includes(q));
  if (!rows.length) { setEmpty('Sohbet bulunamadı.'); return; }
  rows.forEach(({ c, v }) => list.appendChild(makeChatBtn(c, v)));
}

async function loadChannels() {
  setEmpty('Yükleniyor…');
  const resp = await fetchChannels();
  if (!resp || resp.error) {
    if (resp && resp.error === ERR_AUTH) { showLoginInline($('chatList'), resp.needsPermission, loadChannels); return; }
    setEmpty((resp && resp.error) || 'Kanallar yüklenemedi');
    return;
  }
  selectedIds.clear();
  renderChannels('');
  applyModeUI();
}

export function showPreviewAndPick() {
  $('previewImg').src = shot.dataUrl;
  const approxKb = Math.round((shot.dataUrl.length * 0.75) / 1024);
  $('previewMeta').textContent = '~' + approxKb + ' KB';
  gotoStage('pick');
  loadChannels();
}

/** Seçici kontrollerini bağla; hatırlanan gönderim modunu yükle. */
export async function initPicker(context) {
  setPageContext(context);
  const evCount = context && context.debug ? context.debug.length : 0;
  $('diagInfo').textContent = context ? evCount + ' olay' : 'yok';
  $('diagToggle').checked = false; // varsayılan KAPALI
  if (!context) $('diagToggle').disabled = true;

  $('search').addEventListener('input', (e) => renderChannels(e.target.value));
  document.querySelectorAll('#modeSeg button').forEach((b) => { b.onclick = () => setSendMode(b.dataset.mode); });
  $('multiToggle').onclick = () => setMultiMode(!multiMode);
  $('sendSelBtn').onclick = () => sendTo([...selectedIds]);

  $('previewImg').onclick = () => openLightbox(shot.dataUrl);
  $('fullBtn').onclick = () => openLightbox(shot.dataUrl);

  try {
    const saved = (await api.storage.local.get(LOCAL.sendMode))[LOCAL.sendMode];
    if (saved === 'confirm' || saved === 'direct') sendMode = saved;
  } catch (_) { /* okunamazsa varsayılan: confirm */ }
  applyModeUI();
}
