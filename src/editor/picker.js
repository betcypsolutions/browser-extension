// Sohbet seçimi + gönderim. API çağrıları BACKGROUND üzerinden yapılır
// (Firefox'ta uzantı sayfasından fetch CORS'a takılıyor; background host_permissions
// ile bypass eder).
import { api } from '../shared/browser.js';
import { MSG, LOCAL, ERR_AUTH } from '../shared/contract.js';
import {
  $, gotoStage, showToast, spinnerText, showLoginError, showLoginInline, CLOSE_NONE, CLOSE_DISMISS, closeEditor,
} from './ui.js';
import { shot } from './state.js';
import { openLightbox } from './lightbox.js';
import { buildDiag } from './diag.js';
import { imageFileName } from './output.js';

let meUser = null;
let channels = [];
let recents = [];             // [{id, name}] — son gönderilen sohbetler (storage.local)
let pageContext = null;       // {url, title, ua, debug:[...]} — yakalama anındaki sayfa bağlamı
const selectedIds = new Set(); // çoklu gönderim için işaretli kanal id'leri
let multiMode = false;        // çoklu seçim modu açık mı
let sendMode = 'confirm';     // 'confirm' = sohbette onayla · 'direct' = anında gönder

function channelView(c) {
  const meId = meUser && meUser.id;
  if (c.type === 'DM') {
    const peer = (c.members || []).map((m) => m.user).find((u) => u && u.id !== meId);
    const name = peer ? ([peer.name, peer.surname].filter(Boolean).join(' ') || peer.email) : 'Direkt mesaj';
    return { name, sub: 'Direkt mesaj', initial: (name[0] || '?').toUpperCase() };
  }
  const name = c.name || ('Kanal #' + c.id);
  return { name, sub: c.type === 'ANNOUNCEMENT' ? 'Duyuru kanalı' : 'Kanal', initial: (name[0] || '#').toUpperCase() };
}

function nameOfId(id) {
  const c = channels.find((x) => x.id === id);
  return c ? channelView(c).name : ('#' + id);
}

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
  mb.textContent = multiMode ? '✕ Çoklu seçimi kapat' : '⊕ Çoklu seç';
  document.querySelectorAll('.chat-item .go').forEach((g) => { g.textContent = sendMode === 'confirm' ? '✏️' : '➤'; });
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
  chk.className = 'av-check'; chk.textContent = '✓';
  av.append(ini, chk);
  const info = document.createElement('span');
  info.className = 'info';
  const st = document.createElement('strong'); st.textContent = v.name;
  const sm = document.createElement('small'); sm.textContent = v.sub;
  info.append(st, sm);
  const go = document.createElement('span');
  go.className = 'go'; go.textContent = sendMode === 'confirm' ? '✏️' : '➤';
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
  const all = channels.map((c) => ({ c, v: channelView(c) }));

  if (!q) {
    const recentRows = recents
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

async function loadRecents() {
  try { recents = (await api.storage.local.get(LOCAL.recentChats))[LOCAL.recentChats] || []; }
  catch (_) { recents = []; }
}

async function pushRecent(id, name) {
  recents = [{ id, name }, ...recents.filter((r) => r.id !== id)].slice(0, 5);
  try { await api.storage.local.set({ [LOCAL.recentChats]: recents }); } catch (_) { /* yut */ }
}

// Kanal listesi editör AÇILIR AÇILMAZ istenir: hem sohbet ekranı beklemeden dolar, hem
// işaretleme ekranı oturum olup olmadığını bilir (yoksa ana eylem "İndir" olur).
let channelsReq = null;
export function prefetchChannels() {
  channelsReq = api.runtime.sendMessage({ type: MSG.LIST_CHANNELS });
  return channelsReq;
}

async function loadChannels() {
  setEmpty('Yükleniyor…');
  await loadRecents();
  const req = channelsReq || api.runtime.sendMessage({ type: MSG.LIST_CHANNELS });
  channelsReq = null; // "Yenile" her zaman taze ister
  const resp = await req;
  if (!resp || resp.error) {
    if (resp && resp.error === ERR_AUTH) { showLoginInline($('chatList'), resp.needsPermission, loadChannels); return; }
    setEmpty((resp && resp.error) || 'Kanallar yüklenemedi');
    return;
  }
  meUser = resp.user || meUser;
  channels = resp.data || [];
  selectedIds.clear();
  renderChannels('');
  applyModeUI();
}

function buildContent() {
  const note = ($('caption').value || '').trim();
  if ($('diagToggle').checked) {
    const diag = buildDiag(pageContext);
    if (diag) return (note ? note + '\n\n' : '') + diag;
  }
  return note;
}

async function sendTo(ids) {
  const list = Array.from(new Set(ids));
  if (!list.length) return;
  const content = buildContent();
  const fileName = imageFileName();
  const label = list.length === 1 ? '"' + nameOfId(list[0]) + '"' : (list.length + ' sohbet');
  showToast('', spinnerText(label + ' gönderiliyor…'), CLOSE_NONE);

  const resp = await api.runtime.sendMessage({ type: MSG.SEND_SHOT, channelIds: list, content, dataUrl: shot.dataUrl, fileName });

  if (resp && resp.error === ERR_AUTH) { showLoginError(resp.needsPermission, () => sendTo(ids)); return; }
  if (resp && resp.ok) {
    for (const id of list) await pushRecent(id, nameOfId(id));
    // Gönderim sonrası panel sekmesinde sohbet otomatik açılır (background).
    showToast('ok', '✓ Gönderildi — ' + label, CLOSE_NONE);
    setTimeout(() => closeEditor(), 900);
  } else {
    const sent = (resp && resp.sent) || 0;
    showToast('err', '✕ ' + sent + '/' + list.length + ' gönderildi' + (resp && resp.error ? ' · ' + resp.error : ''), CLOSE_DISMISS);
  }
}

// "Sohbette onayla": görseli göndermeden panel composer'ına aktar (background yapar).
async function handoffToComposer(id) {
  const content = buildContent();
  const fileName = imageFileName();
  showToast('', spinnerText('"' + nameOfId(id) + '" sohbetine aktarılıyor…'), CLOSE_NONE);
  const resp = await api.runtime.sendMessage({ type: MSG.STAGE_SHOT, channelId: id, content, dataUrl: shot.dataUrl, fileName });
  if (resp && resp.error === ERR_AUTH) { showLoginError(resp.needsPermission, () => handoffToComposer(id)); return; }
  if (resp && resp.ok) {
    await pushRecent(id, nameOfId(id));
    showToast('ok', '✓ Sohbete aktarıldı — panelde onaylayıp gönder', CLOSE_NONE);
    setTimeout(() => closeEditor(), 1100);
  } else {
    showToast('err', '✕ Aktarılamadı' + (resp && resp.error ? ' · ' + resp.error : ''), CLOSE_DISMISS);
  }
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
  pageContext = context || null;
  const evCount = pageContext && pageContext.debug ? pageContext.debug.length : 0;
  $('diagInfo').textContent = pageContext ? evCount + ' olay' : 'yok';
  $('diagToggle').checked = false; // varsayılan KAPALI
  if (!pageContext) $('diagToggle').disabled = true;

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
