// Sohbet seçme ekranı: önizleme, mod (onayla / direkt), çoklu seçim, liste.
// Veri channels.js'te, gönderim send.js'te.
import { api } from '../../shared/browser.js';
import { LOCAL, ERR_AUTH } from '../../shared/contract.js';
import { $, gotoStage, showLoginInline, icon, showToast, spinnerText, CLOSE_NONE, CLOSE_DISMISS } from '../ui.js';
import { shot } from '../state.js';
import { openLightbox } from '../lightbox.js';
import { targets, recentList, fetchChannels, resolveTarget } from './channels.js';
import { sendTo, handoffToComposer, setPageContext } from './send.js';

export { prefetchChannels } from './channels.js';

const selected = new Map();   // çoklu gönderim: hedef anahtarı ('c:12' kanal · 'u:7' kişi) → hedef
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
  const n = selected.size;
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
    selected.clear();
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

function toggleSelect(t, row) {
  if (selected.has(t.key)) { selected.delete(t.key); row.classList.remove('selected'); }
  else { selected.set(t.key, t); row.classList.add('selected'); }
  updateMultiBar();
}

/**
 * Hedefleri kanal id'lerine çevir (kişi → kendi DM'im, gerekirse açılır), sonra moda göre:
 * tek hedef + onayla → panelin yazma kutusuna düşür; değilse anında gönder.
 */
let busy = false;
async function dispatchTo(list) {
  // TEK UÇUŞ: yazışma açılırken (OPEN_DM gidip gelirken) ekran boştu; ikinci tık/Enter iki eşzamanlı
  // POST /channels/dm (sunucu "bul yoksa aç" → iki ayrı DM) ve iki gönderim demekti (yan oturum
  // incelemesi, 8 Ara 2026). Bayrak + hemen açılan engelleyici gösterge.
  if (busy) return;
  busy = true;
  try {
    const ids = [];
    if (list.some((t) => !t.channelId)) showToast('', spinnerText('Yazışma açılıyor…'), CLOSE_NONE);
    for (const t of list) {
      const id = await resolveTarget(t);
      if (id && id.error) { showToast('err', '✕ "' + t.name + '" ile yazışma açılamadı · ' + id.error, CLOSE_DISMISS); return; }
      ids.push(id);
    }
    if (sendMode === 'confirm' && !multiMode && ids.length === 1) await handoffToComposer(ids[0]);
    else await sendTo(ids);
  } finally { busy = false; }
}

function makeChatBtn(t) {
  const v = t;
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'chat-item' + (selected.has(t.key) ? ' selected' : '');
  row.dataset.key = t.key;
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
      toggleSelect(t, row);
    } else {
      dispatchTo([t]);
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
  const q = (filter || '').toLocaleLowerCase('tr').trim();
  list.replaceChildren();
  const { people, groups, lines } = targets();
  const match = (t) => !q || (t.name + ' ' + t.sub).toLocaleLowerCase('tr').includes(q);
  const sections = [['Kişiler', people], ['Gruplar', groups], ['Şube hatları', lines]]
    .map(([label, rows]) => [label, rows.filter(match)]);

  // Son: yalnız hâlâ listede olan (gönderilebilir) kanallar — eski/yasak hedef geri gelmez.
  const byChannel = new Map(sections.flatMap(([, rows]) => rows).filter((t) => t.channelId).map((t) => [t.channelId, t]));
  const recentRows = q ? [] : recentList().map((r) => byChannel.get(r.id)).filter(Boolean);
  const shown = new Set(recentRows.map((t) => t.key));
  let any = false;
  const section = (label, rows) => {
    rows = rows.filter((t) => !shown.has(t.key));
    if (!rows.length) return;
    any = true;
    addLabel(list, label);
    rows.forEach((t) => list.appendChild(makeChatBtn(t)));
  };
  section('Son', recentRows);
  recentRows.forEach((t) => shown.add(t.key));
  for (const [label, rows] of sections) section(label, rows);
  if (!any) setEmpty(q ? 'Sonuç bulunamadı.' : 'Gönderilebilecek sohbet yok.');
}

async function loadChannels() {
  setEmpty('Yükleniyor…');
  const resp = await fetchChannels();
  if (!resp || resp.error) {
    if (resp && resp.error === ERR_AUTH) { showLoginInline($('chatList'), resp.needsPermission, loadChannels); return; }
    setEmpty((resp && resp.error) || 'Kanallar yüklenemedi');
    return;
  }
  selected.clear();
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
  $('sendSelBtn').onclick = () => dispatchTo([...selected.values()]);

  $('previewImg').onclick = () => openLightbox(shot.dataUrl);
  $('fullBtn').onclick = () => openLightbox(shot.dataUrl);

  try {
    const saved = (await api.storage.local.get(LOCAL.sendMode))[LOCAL.sendMode];
    if (saved === 'confirm' || saved === 'direct') sendMode = saved;
  } catch (_) { /* okunamazsa varsayılan: confirm */ }
  applyModeUI();
}
