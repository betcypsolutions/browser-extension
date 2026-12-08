// Sohbet verisi: kanal listesi (background'dan), görünen ad, son kullanılanlar.
// Ekrana dokunmaz; picker.js çizer.
import { api } from '../../shared/browser.js';
import { MSG, LOCAL } from '../../shared/contract.js';

let meUser = null;
let channels = [];            // GÖNDERİLEBİLİR kanallar (sendableChannels)
let users = [];               // yazılabilecek kişiler (GET /api/users)
let recents = [];             // [{id, name}] — son gönderilen sohbetler (storage.local)
const names = new Map();      // kanal id → görünen ad (yeni açılan DM'in üyeleri gelmeyebilir)

const fullName = (u) => [u.name, u.surname].filter(Boolean).join(' ') || u.email || ('Kişi #' + u.id);
const isMember = (c, meId) => (c.members || []).some((m) => Number(m.user && m.user.id) === Number(meId));
export const isLine = (c) => !!(c.lineA || c.lineB);

export function channelView(c) {
  if (names.has(c.id)) return { name: names.get(c.id), sub: 'Direkt mesaj', initial: names.get(c.id)[0].toUpperCase() };
  const meId = meUser && meUser.id;
  if (c.type === 'DM') {
    const peer = (c.members || []).map((m) => m.user).find((u) => u && Number(u.id) !== Number(meId));
    const name = peer ? fullName(peer) : 'Direkt mesaj';
    return { name, sub: 'Direkt mesaj', initial: (name[0] || '?').toUpperCase() };
  }
  const name = c.name || ('Kanal #' + c.id);
  const sub = isLine(c) ? 'Şube hattı' : c.type === 'ANNOUNCEMENT' ? 'Duyuru kanalı' : 'Grup';
  return { name, sub, initial: (name[0] || '#').toUpperCase() };
}

/**
 * Gönderilebilecek kanallar. Sunucu super_admin'e BÜTÜN sohbetleri döndürür, personelin birebir
 * yazışmaları dahil (gözetim kararı, 7 Ağu 2026 — channel-lifecycle.service listForUser). O
 * yazışmalar okumak içindir: eskiden listeye giriyordu ve "ben olmayan ilk üye" ad yapıldığı için
 * "Olgu ↔ Gülsün" yazışması "Olgu Değirmenci" diye görünüyordu — kullanıcı Olgu'ya gönderdiğini
 * sanıp başkalarının yazışmasına gönderdi (8 Ara 2026). Kural (kullanıcı kararı):
 *   · DM: yalnız ÜYESİ olduğum (kendi yazışmam). Kim olduğum bilinmiyorsa hiçbiri.
 *   · Grup / duyuru / şube hattı: sunucunun gösterdiği hepsi (sunucu yazmaya izin veriyor).
 */
export function sendableChannels(list, meId) {
  return (list || []).filter((c) => (c.type === 'DM' ? meId != null && isMember(c, meId) : true));
}

/**
 * Seçim listesinin hedefleri: kişiler (kendi DM'im varsa o kanal, yoksa gönderirken açılır),
 * gruplar, şube hatları. Hedef: {key, name, sub, initial, channelId?, userId?}.
 */
export function buildTargets(chs, us, meId) {
  if (meId == null) us = []; // kim olduğum bilinmiyorsa kendimi listeden ayıramam: kişi bölümü de boş
  const dmOf = new Map(); // karşı kişi id → kendi DM kanalım
  for (const c of chs) {
    if (c.type !== 'DM') continue;
    const peer = (c.members || []).map((m) => m.user).find((u) => u && Number(u.id) !== Number(meId));
    if (peer) dmOf.set(Number(peer.id), c);
  }
  const people = [];
  for (const u of us) {
    if (Number(u.id) === Number(meId) || u.isActive === false) continue;
    const c = dmOf.get(Number(u.id)); dmOf.delete(Number(u.id));
    const name = fullName(u);
    people.push({ key: c ? 'c:' + c.id : 'u:' + u.id, channelId: c ? c.id : null, userId: u.id, name,
      sub: (u.branch && u.branch.name) || 'Şubesiz', initial: (name[0] || '?').toUpperCase() });
  }
  for (const c of dmOf.values()) { // kişi listesinde olmayan (pasif vb.) ama yazışmam olan
    const v = channelView(c);
    people.push({ key: 'c:' + c.id, channelId: c.id, ...v });
  }
  people.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const asTarget = (c) => ({ key: 'c:' + c.id, channelId: c.id, ...channelView(c) });
  return {
    people,
    groups: chs.filter((c) => c.type !== 'DM' && !isLine(c)).map(asTarget),
    lines: chs.filter(isLine).map(asTarget),
  };
}

export const targets = () => buildTargets(channels, users, meUser && meUser.id);

export function nameOfId(id) {
  if (names.has(id)) return names.get(id);
  const c = channels.find((x) => x.id === id);
  return c ? channelView(c).name : ('#' + id);
}

/** Hedefi kanal id'sine çevir: kişiyse kendi DM'imi aç (sunucu idempotent). Hata → {error}. */
export async function resolveTarget(t) {
  if (t.channelId) return t.channelId;
  const resp = await api.runtime.sendMessage({ type: MSG.OPEN_DM, userId: t.userId });
  if (!resp || !resp.ok || !resp.channel) return { error: (resp && resp.error) || 'Yazışma açılamadı' };
  const id = resp.channel.id;
  names.set(id, t.name);
  if (!channels.some((c) => c.id === id)) channels.push(resp.channel);
  t.channelId = id;
  return id;
}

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
  if (resp && !resp.error) {
    meUser = resp.user || meUser;
    channels = sendableChannels(resp.data, meUser && meUser.id);
    users = resp.users || [];
    if (!meUser || meUser.id == null) console.warn('[ulak] kullanıcı bilinmiyor: birebir yazışmalar gösterilmiyor');
  }
  return resp;
}
