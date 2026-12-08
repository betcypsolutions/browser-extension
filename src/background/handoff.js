// Görseli panele TESLİM eden kısım — "Sohbette onayla" ve gönderim sonrası sohbeti açma.
//
// Panelle sözleşme (shared/contract.js): bekleyen görsel `ulak:pendingShot` anahtarına
// {dataUrl, fileName, channelId, caption, ts} olarak yazılır ve aynı adlı event atılır;
// panel bunu okuyup sohbet kutusuna koyar, kullanıcı onaylayıp gönderir.
//
// KURAL: yeni chat.cyp.world sekmesi AÇILMAZ — gömülü (embed) kullanıcıyı panelin
// login sayfasına atıyordu. Yalnız açık olan sekmeler kullanılır.
import { api } from '../shared/browser.js';
import { KEYS, PENDING_EVENT } from '../shared/contract.js';
import { originPatterns } from '../shared/origins.js';
import { loadAllowed } from './auth.js';
import { getState } from './state.js';

async function focusTab(tabId, update) {
  try {
    const t = await api.tabs.update(tabId, { active: true, ...update });
    await api.windows.update(t.windowId, { focused: true });
  } catch (_) { /* sekme kapanmış olabilir — odaklayamamak işi bozmaz */ }
}

// SAYFAYA ENJEKTE EDİLİR — kendi kendine yeterli olmalı.
// Yalnız (1) izinli origin'deki, (2) DOĞRU HESABIN frame'ine yazar. Kanal listesini
// hangi hesaptan aldıysak görsel de o hesaba düşmeli; yoksa channelId o hesapta yoktur.
// Hesap eşleşmesi: aynı token ya da aynı kullanıcı id (aynı hesabın localStorage ve
// sessionStorage'daki token'ları farklı olabilir). id tek başına tahmin edilebilir —
// bu yüzden origin kontrolü ŞART; ikisi birlikte güvenli.
export function writePendingInFrame(keys, eventName, val, allowed, expToken, expUserId) {
  if (!allowed.includes(location.origin)) return false;
  const get = (which, k) => { try { return window[which].getItem(k); } catch (_) { return null; } };
  const tok = get('localStorage', keys.token) || get('sessionStorage', keys.token);
  if (!tok) return false;
  let uid = null;
  try {
    const u = JSON.parse(get('localStorage', keys.user) || get('sessionStorage', keys.user) || 'null');
    uid = u && u.id != null ? String(u.id) : null;
  } catch (_) { uid = null; }
  const match = (expToken && tok === expToken) || (expUserId && uid === expUserId);
  if (!match) return false;
  // Sayfa depolaması ~5 MB. Büyük (ör. tam sayfa PNG) görsel ikisine de sığmayabilir:
  // eskiden hata yutulup "teslim edildi" deniyordu, panel ise hiçbir şey bulmuyordu.
  let stored = false;
  try { localStorage.setItem(keys.pendingShot, val); stored = true; } catch (_) { /* kota / bölümlenmiş */ }
  try { sessionStorage.setItem(keys.pendingShot, val); stored = true; } catch (_) { /* kota */ }
  if (!stored) return 'TOO_BIG';
  window.dispatchEvent(new CustomEvent(eventName));
  return true;
}

/** → true (teslim) · 'TOO_BIG' (doğru frame bulundu ama sığmadı) · false (bu sekmede yok) */
async function writePendingToTab(tabId, payloadJson, allowed, auth) {
  const expTok = auth.token || null;
  const expUid = auth.user && auth.user.id != null ? String(auth.user.id) : null;
  try {
    const res = await api.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: writePendingInFrame,
      args: [KEYS, PENDING_EVENT, payloadJson, allowed, expTok, expUid],
    });
    const results = (res || []).map((r) => r && r.result);
    if (results.includes(true)) return true;
    return results.includes('TOO_BIG') ? 'TOO_BIG' : false;
  } catch (_) { return false; }
}

function waitForTabComplete(tabId, timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      api.tabs.onUpdated.removeListener(onUpd);
      resolve();
    };
    const onUpd = (id, info) => { if (id === tabId && info.status === 'complete') finish(); };
    api.tabs.onUpdated.addListener(onUpd);
    api.tabs.get(tabId).then((t) => { if (t && t.status === 'complete') finish(); }).catch(finish);
    setTimeout(finish, timeoutMs);
  });
}

/**
 * Görseli GÖNDERMEDEN panelin sohbet kutusuna düşürür.
 * → { tabId } · { tooBig: true } (panel bulundu, görsel depolamasına sığmadı) · {} (panel yok)
 * Sıra: (a) yakalanan sekme → son sohbet sekmesi → tüm izinli sekmeler (açık frame'ler),
 *       (b) açık standalone panel sekmesi (?id ile sohbete gidilip yazılır).
 */
export async function stageToComposer({ origin, channelId, dataUrl, fileName, content, auth }) {
  const payload = JSON.stringify({ dataUrl, fileName: fileName || 'ulak-ekran.png', channelId, caption: content || '', ts: Date.now() });
  const allowed = await loadAllowed();
  const { captureTabId, panelTabId } = await getState();
  let allowedTabIds = [];
  try { allowedTabIds = (await api.tabs.query({ url: originPatterns(allowed) })).map((t) => t.id); } catch (_) { allowedTabIds = []; }

  const order = [...new Set([captureTabId, panelTabId, ...allowedTabIds].filter((x) => x != null))];
  let tooBig = false;
  for (const tabId of order) {
    const r = await writePendingToTab(tabId, payload, allowed, auth);
    if (r === true) { await focusTab(tabId); return { tabId }; }
    if (r === 'TOO_BIG') tooBig = true;
  }
  if (tooBig) return { tooBig };

  if (!origin) return {};
  const [tab] = await api.tabs.query({ url: origin + '/*' }).catch(() => []);
  if (!tab) return {};
  await focusTab(tab.id, { url: origin + '/channels?id=' + channelId });
  await waitForTabComplete(tab.id, 8000);
  const r = await writePendingToTab(tab.id, payload, allowed, auth);
  return r === true ? { tabId: tab.id } : r === 'TOO_BIG' ? { tooBig: true } : {};
}

/** Sayfadaki GÖMÜLÜ mesajlaşma widget'ını aç (host'taki LiveChatMessaging.open()). Yoksa sessiz geçer. */
export async function openEmbedWidget(tabId) {
  const s = await getState();
  const t = tabId != null ? tabId : (s.panelTabId != null ? s.panelTabId : s.captureTabId);
  if (t == null) return;
  try {
    await api.scripting.executeScript({
      target: { tabId: t },
      world: 'MAIN',
      func: () => {
        const m = window.LiveChatMessaging;
        if (m && typeof m.open === 'function') m.open();
      },
    });
    await focusTab(t);
  } catch (_) { /* sekme kapanmış / kısıtlı sayfa */ }
}

/** Gönderim sonrası: AÇIK standalone panel sekmesi varsa ona geçip sohbeti aç (yeni sekme açmaz). */
export async function openSentChat() {
  const { sentOrigin, sentChannelId } = await getState();
  if (!sentOrigin) return;
  const [tab] = await api.tabs.query({ url: sentOrigin + '/*' }).catch(() => []);
  if (!tab) return;
  await focusTab(tab.id, { url: sentOrigin + '/channels' + (sentChannelId ? '?id=' + sentChannelId : '') });
}
