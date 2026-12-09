// Ulak Ekran Görüntüsü — arka plan girişi (Chrome: service worker · Firefox: event page).
// Yalnız BAĞLAR: tetikleyiciler (ikon/kısayol/menü) ve mesaj yönlendirme. İş modüllerde:
//   capture.js  — bölge / tam sayfa yakalama, editörü açma
//   auth.js     — oturum (token + API adresi) çözümü, izinli origin'ler
//   chat-api.js — backend çağrıları (kanal listesi, yükle + gönder)
//   handoff.js  — panele teslim ("sohbette onayla"), sohbeti açma
// Dinleyiciler ÜST SEVİYEDE kaydedilmeli: SW bir olayla uyandığında ilk turda
// kayıtlı olmayan dinleyici o olayı kaçırır.
import { api } from '../shared/browser.js';
import { MSG, ERR_AUTH } from '../shared/contract.js';
import { captureRegion, captureFull } from './capture.js';
import { resolveAuthAndApi, onTokenRelay, onClearAuth, hasAllUrlsPermission } from './auth.js';
import { listChannels, listUsers, openDm, sendShot } from './chat-api.js';
import { stageToComposer, openEmbedWidget, openSentChat } from './handoff.js';
import { setState } from './state.js';
import { errText } from './notify.js';

// ---------- tetikleyiciler ----------
api.action.onClicked.addListener(captureRegion);
api.commands.onCommand.addListener((cmd) => {
  if (cmd === 'capture-screenshot') captureRegion();
  else if (cmd === 'capture-fullpage') captureFull();
});

const MENU = { 'lc-capture': captureRegion, 'lc-capture-full': captureFull };
async function createMenu() {
  await api.contextMenus.removeAll();
  const contexts = ['page', 'selection', 'image', 'link', 'video'];
  api.contextMenus.create({ id: 'lc-capture', title: 'Ekran görüntüsü al (bölge) ve sohbete gönder', contexts });
  api.contextMenus.create({ id: 'lc-capture-full', title: 'Tam sayfa yakala ve sohbete gönder', contexts });
}
// Her açılışta kur (Chrome SW de Firefox event page de buradan geçer). Tek yol:
// onInstalled + üst seviye birlikte çağrılınca "duplicate id" yarışı çıkıyordu.
createMenu().catch((e) => console.warn('[ulak] sağ tık menüsü kurulamadı', e));
api.contextMenus.onClicked.addListener((info) => { const fn = MENU[info.menuItemId]; if (fn) fn(); });

// ---------- mesajlar ----------
async function authOrError() {
  const r = await resolveAuthAndApi();
  if (r.auth && r.auth.token) return r;
  return { error: { error: ERR_AUTH, apiBase: r.apiBase, needsPermission: !(await hasAllUrlsPermission()) } };
}

const handlers = {
  [MSG.TOKEN]: onTokenRelay,
  [MSG.CLEAR_AUTH]: onClearAuth,

  async [MSG.LIST_CHANNELS]() {
    const r = await authOrError();
    if (r.error) return r.error;
    // Kişi listesi alınamazsa (rol izni yok) kanallar yine gelir: kişi bölümü boş kalır.
    const [data, users] = await Promise.all([
      listChannels(r.apiBase, r.auth.token),
      listUsers(r.apiBase, r.auth.token).catch((e) => { console.warn('[ulak] kişi listesi alınamadı', e); return []; }),
    ]);
    return { ok: true, data, users, user: r.auth.user, apiBase: r.apiBase };
  },

  async [MSG.OPEN_DM](msg) {
    if (!msg.userId) return { error: 'Kişi seçilmedi' };
    const r = await authOrError();
    if (r.error) return r.error;
    try { return { ok: true, channel: await openDm(r.apiBase, r.auth.token, Number(msg.userId)) }; }
    catch (e) { return { error: e.message || 'Yazışma açılamadı' }; }
  },

  async [MSG.STAGE_SHOT](msg) {
    if (!msg.channelId) return { error: 'Sohbet seçilmedi' };
    const r = await authOrError();
    if (r.error) return r.error;
    const staged = await stageToComposer({
      origin: r.auth.origin || r.panelOrigin,
      channelId: msg.channelId, dataUrl: msg.dataUrl, fileName: msg.fileName, content: msg.content, auth: r.auth,
    });
    if (staged.tooBig) {
      return { error: 'Görsel, sohbet kutusuna aktarılamayacak kadar büyük. "Direkt gönder" kullan ya da İndir.' };
    }
    if (staged.tabId == null) {
      return { error: 'Mesajlaşmanın açık olduğu bir sekme bulunamadı. Sohbet sekmesini açık tut ya da "Direkt gönder" kullan.' };
    }
    await openEmbedWidget(staged.tabId);
    return { ok: true };
  },

  async [MSG.SEND_SHOT](msg) {
    const ids = msg.channelIds || [];
    if (!ids.length) return { error: 'Sohbet seçilmedi' };
    const r = await authOrError();
    if (r.error) return r.error;
    // Tek sohbet → o sohbeti aç; toplu → yalnız mesajlaşma ekranı.
    await setState({ sentOrigin: r.auth.origin || r.panelOrigin, sentChannelId: ids.length === 1 ? ids[0] : null });
    const res = await sendShot({ apiBase: r.apiBase, token: r.auth.token, channelIds: ids, dataUrl: msg.dataUrl, fileName: msg.fileName, content: msg.content });
    // Yanıtı BEKLETME: editör "gönderildi" deyip kapansın, sohbet arkadan açılsın.
    if (res.sent > 0) {
      openSentChat().then(() => openEmbedWidget()).catch((e) => console.warn('[ulak] sohbet açılamadı', e));
    }
    return { ok: res.sent === res.total, ...res };
  },
};

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const handler = msg && handlers[msg.type];
  if (!handler) return false;
  Promise.resolve(handler(msg, sender)).then(sendResponse, (e) => {
    console.error('[ulak]', msg.type, e);
    sendResponse({ error: errText(e) });
  });
  return true; // yanıt asenkron
});
