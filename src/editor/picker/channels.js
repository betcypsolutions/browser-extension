// Sohbet verisi: kanal listesi (background'dan), görünen ad, son kullanılanlar.
// Ekrana dokunmaz; picker.js çizer.
import { api } from '../../shared/browser.js';
import { MSG, LOCAL } from '../../shared/contract.js';

let meUser = null;
let channels = [];
let recents = [];             // [{id, name}] — son gönderilen sohbetler (storage.local)

export function channelView(c) {
  const meId = meUser && meUser.id;
  if (c.type === 'DM') {
    const peer = (c.members || []).map((m) => m.user).find((u) => u && u.id !== meId);
    const name = peer ? ([peer.name, peer.surname].filter(Boolean).join(' ') || peer.email) : 'Direkt mesaj';
    return { name, sub: 'Direkt mesaj', initial: (name[0] || '?').toUpperCase() };
  }
  const name = c.name || ('Kanal #' + c.id);
  return { name, sub: c.type === 'ANNOUNCEMENT' ? 'Duyuru kanalı' : 'Kanal', initial: (name[0] || '#').toUpperCase() };
}

export function nameOfId(id) {
  const c = channels.find((x) => x.id === id);
  return c ? channelView(c).name : ('#' + id);
}

export const allChannels = () => channels;
export const recentList = () => recents;

export async function loadRecents() {
  try { recents = (await api.storage.local.get(LOCAL.recentChats))[LOCAL.recentChats] || []; }
  catch (_) { recents = []; }
}

export async function pushRecent(id, name) {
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

/** Kanalları getir (önceden istenmişse o cevap kullanılır). Hata → cevap olduğu gibi döner. */
export async function fetchChannels() {
  await loadRecents();
  const req = channelsReq || api.runtime.sendMessage({ type: MSG.LIST_CHANNELS });
  channelsReq = null; // "Yenile" her zaman taze ister
  const resp = await req;
  if (resp && !resp.error) { meUser = resp.user || meUser; channels = resp.data || []; }
  return resp;
}
