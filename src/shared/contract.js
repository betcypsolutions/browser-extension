// Uzantının DIŞ ve İÇ sözleşmeleri — string bağlarının TEK kaynağı.
//
// PANEL TARAFI (livechat-frontend/projects/panel) bu adları birebir kullanır:
//   KEYS.token / KEYS.user  → core/auth/session.service.ts
//   KEYS.apiBase            → app.config.ts (embed: sessionStorage, standalone: localStorage)
//   KEYS.pendingShot + PENDING_EVENT → features/channels/channels.component.ts
//                             (consumeExtensionShot: {dataUrl,fileName,channelId,caption,ts}, 3 dk tazelik)
//   window.LiveChatMessaging.open() → public/messaging-loader.js
// Bir ad değişirse İKİ taraf birlikte değişir; eski panel + yeni uzantı (ya da tersi)
// bir süre birlikte yaşar → yeniden adlandırma yerine yeni ad EKLENİR.
//
// İSTİSNA: content/token-relay.js modül değil (içerik scripti) → anahtarları kopyalar.
// test/shared/contract.test.js kopyanın bu dosyayla aynı kaldığını kilitler.

export const KEYS = Object.freeze({
  token: 'livechat:token',
  user: 'livechat.panel.user',
  apiBase: 'livechat:apiBase',
  pendingShot: 'ulak:pendingShot',
});

export const PENDING_EVENT = 'ulak:pendingShot';

// runtime.sendMessage tipleri (editor/options/content → background).
export const MSG = Object.freeze({
  TOKEN: 'TOKEN',               // content: {token,user,apiBase}
  CLEAR_AUTH: 'CLEAR_AUTH',     // content: o frame'de oturum bitti
  LIST_CHANNELS: 'LIST_CHANNELS',
  SEND_SHOT: 'SEND_SHOT',       // {channelIds, dataUrl, fileName, content}
  STAGE_SHOT: 'STAGE_SHOT',     // {channelId, dataUrl, fileName, content}
});

// storage.session anahtarları (yalnız uzantı içi).
export const SESSION = Object.freeze({
  pendingShot: 'pendingShot',   // background → editor: yakalanan görsel
  authByOrigin: 'authByOrigin', // origin → {token,user,apiBase,origin,tabId}
  state: 'bgState',             // SW yeniden başlayınca kaybolmasın: son sekmeler
});

// storage.local anahtarları (kalıcı ayarlar).
export const LOCAL = Object.freeze({
  apiBase: 'apiBase',           // '' = otomatik
  extraPanels: 'extraPanels',   // ek panel origin'leri (white-label)
  recentChats: 'recentChats',
  sendMode: 'sendMode',         // 'confirm' | 'direct' — son seçilen mod hatırlanır
  editorSize: 'editorSize',     // 'max' | 'normal' — editör penceresinin son seçilen boyutu
  autoMask: 'autoMask',         // true = hassas veriyi otomatik gizle (varsayılan KAPALI)
  annPrefs: 'annPrefs',         // işaretleme: son araç + renk/kalınlık/stil (editor/annotate/options.js)
});

// Hata kodu: oturum yok (editor buna göre "giriş yap / izin ver" gösterir).
export const ERR_AUTH = 'AUTH';
