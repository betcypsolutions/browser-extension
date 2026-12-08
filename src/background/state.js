// Arka planın "son ne oldu" hafızası.
// Chrome MV3 service worker ~30 sn boşta kalınca ÖLÜR; modül değişkenleri sıfırlanır.
// Eskiden bunlar bellekteydi (lastCaptureTabId vb.) → SW uyanınca gömülü sohbet
// sekmesi unutuluyordu. storage.session tarayıcı kapanana kadar yaşar.
import { api } from '../shared/browser.js';
import { SESSION } from '../shared/contract.js';

// Alanlar:
//   captureTabId  — ekran görüntüsünün alındığı sekme
//   panelTabId    — en son token aktaran (izinli) frame'in sekmesi = açık sohbet
//   sentOrigin    — son gönderimin panel origin'i (sohbeti açmak için)
//   sentChannelId — tek sohbete gönderildiyse onun id'si
export async function getState() {
  const r = await api.storage.session.get(SESSION.state);
  return r[SESSION.state] || {};
}

export async function setState(patch) {
  const cur = await getState();
  await api.storage.session.set({ [SESSION.state]: { ...cur, ...patch } });
}
