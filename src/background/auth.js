// Oturum çözümü: girişli panelin token'ını ve API adresini bulur.
//
// Uzantıda gizli anahtar YOK — kullanıcının panelde zaten açık olan oturumu kullanılır.
// İki kaynak birlikte çalışır:
//   (1) content/token-relay.js — frame'in içinden token'ı aktarır (iframe bölümlemesinde
//       bile kendi depolamasını görür)  → onTokenRelay
//   (2) canlı okuma — izinli sekmelerin TÜM frame'lerine bakar  → readLiveAuth
// Sonuç storage.session'daki origin → kayıt önbelleğinde birleşir.
//
// GÜVENLİK: yalnız izinli origin'lerden (shared/origins.js + Ayarlar) kayıt kabul edilir.
import { api } from '../shared/browser.js';
import { KEYS, SESSION, LOCAL } from '../shared/contract.js';
import { jwtExp, isExpired } from '../shared/jwt.js';
import { allowedOrigins, apiBaseFor, panelForApi } from '../shared/origins.js';
import { pickEntry, senderOrigin } from './auth-rules.js';
import { getState, setState } from './state.js';

// Paketlenmemiş (geliştirici) kurulum mu? Yerel panel (localhost:4200) yalnız o zaman güvenilir.
let devInstall = null;
async function isDevInstall() {
  if (devInstall === null) {
    try { devInstall = (await api.management.getSelf()).installType === 'development'; }
    catch (_) { devInstall = false; }
  }
  return devInstall;
}

export async function loadAllowed() {
  const r = await api.storage.local.get(LOCAL.extraPanels);
  return allowedOrigins(r[LOCAL.extraPanels], await isDevInstall());
}

async function readCache() {
  return (await api.storage.session.get(SESSION.authByOrigin))[SESSION.authByOrigin] || {};
}
async function writeCache(map) {
  await api.storage.session.set({ [SESSION.authByOrigin]: map });
}

// SAYFAYA ENJEKTE EDİLİR — kendi kendine yeterli olmalı (closure taşınmaz).
// İzinsiz origin'de hiçbir şey okumaz. Depolamaya erişim sandbox'lı frame'de
// fırlatabilir → her okuma ayrı try.
export function readFrameAuth(keys, allowed) {
  if (!allowed.includes(location.origin)) return null;
  const get = (which, k) => { try { return window[which].getItem(k); } catch (_) { return null; } };
  const exp = (t) => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp || 0; } catch (_) { return 0; } };
  // Standalone panel localStorage'a, gömülü (embed) sessionStorage'a yazar; aynı
  // origin'de ikisi yan yana olabilir → exp'i geç olan (taze) seçilir.
  const ls = get('localStorage', keys.token);
  const ss = get('sessionStorage', keys.token);
  const token = ls && ss ? (exp(ss) >= exp(ls) ? ss : ls) : (ss || ls);
  let user = null;
  try { user = JSON.parse(get('localStorage', keys.user) || get('sessionStorage', keys.user) || 'null'); } catch (_) { user = null; }
  return {
    token: token || null,
    user,
    apiBase: get('sessionStorage', keys.apiBase) || get('localStorage', keys.apiBase) || null,
    origin: location.origin,
  };
}

/** Taranacak sekmeler: üst adresi izinli olanlar + son token aktaran sekme (başka bir siteye gömülü sohbet). */
async function candidateTabs(allowed, all) {
  const { panelTabId } = await getState();
  return all.filter((t) => t.id === panelTabId || (t.url && allowed.some((o) => t.url.startsWith(o + '/'))));
}

/**
 * Açık sekmelerden token'ları CANLI oku.
 * hits: token bulunan frame'ler · empties: açık ama token'sız origin'ler (= çıkış yapılmış)
 */
async function readLiveAuth(allowed, tabs) {
  const hits = [];
  const empties = new Set();
  for (const t of tabs) {
    let results = [];
    try {
      results = await api.scripting.executeScript({
        target: { tabId: t.id, allFrames: true },
        func: readFrameAuth,
        args: [KEYS, allowed],
      });
    } catch (_) {
      continue; // host izni yok / sekme yükleniyor — normal, sıradakine geç
    }
    for (const x of results || []) {
      const r = x && x.result;
      if (!r) continue;
      if (r.token) hits.push({ ...r, tabId: t.id });
      else empties.add(r.origin);
    }
  }
  // Üst sayfa boş ama iframe dolu olabilir: token veren origin "boş" sayılmaz.
  for (const h of hits) empties.delete(h.origin);
  return { hits, empties };
}

/**
 * En taze, süresi dolmamış oturum. `accept(kayıt)` verilirse yalnız onu geçenler aday olur
 * (ör. yalnız bir panel origin'i, ya da yalnız belli bir API'ye ait olanlar).
 */
export async function getAuth(accept) {
  const allowed = await loadAllowed();
  const all = await api.tabs.query({});
  const tabs = await candidateTabs(allowed, all);
  const openIds = new Set(all.map((t) => t.id));
  const map = await readCache();

  // ÖNCE temizle, SONRA canlı yaz — kapanmış sekmenin bayat kaydı taze olanı bloklamasın.
  for (const o of Object.keys(map)) {
    const a = map[o];
    const tabGone = a && a.tabId != null && !openIds.has(a.tabId);
    if (!allowed.includes(o) || tabGone) delete map[o];
  }
  const live = await readLiveAuth(allowed, tabs);
  for (const o of live.empties) delete map[o];
  for (const h of live.hits) map[h.origin] = pickEntry(map[h.origin], h);
  await writeCache(map);

  const now = Date.now() / 1000;
  const candidates = Object.values(map)
    .filter((a) => a && a.token && !isExpired(a.token, now))
    .filter((a) => !accept || accept(a))
    .sort((a, b) => jwtExp(b.token) - jwtExp(a.token));
  return candidates[0] || null;
}

/** Ayarlardaki elle API adresi (varsa) ile oturumu birlikte çöz → token ve API aynı ortamdan. */
export async function resolveAuthAndApi() {
  const override = (await api.storage.local.get(LOCAL.apiBase))[LOCAL.apiBase] || '';
  if (override) {
    // Token YALNIZ bu API'ye ait olduğu bilinen oturumdan gelir. Eskiden bilinmeyen bir
    // adres girilince HERHANGİ bir panelin (ör. üretim) token'ı o sunucuya gidiyordu.
    const panelOrigin = panelForApi(override);
    const accept = panelOrigin
      ? (a) => a.origin === panelOrigin
      : (a) => apiBaseFor(a.origin, a.apiBase) === override;
    return { auth: await getAuth(accept), apiBase: override, panelOrigin };
  }
  const auth = await getAuth(null);
  return { auth, apiBase: apiBaseFor(auth && auth.origin, auth && auth.apiBase), panelOrigin: (auth && auth.origin) || null };
}

/** content/token-relay.js'ten gelen token. İzinsiz origin'den gelirse YOK SAYILIR. */
export async function onTokenRelay(msg, sender) {
  const origin = senderOrigin(sender);
  if (!origin || !msg.token || !(await loadAllowed()).includes(origin)) return { ok: false };
  const tabId = sender.tab && sender.tab.id != null ? sender.tab.id : null;
  if (tabId != null) await setState({ panelTabId: tabId });
  const map = await readCache();
  map[origin] = pickEntry(map[origin], { token: msg.token, user: msg.user || null, apiBase: msg.apiBase || null, origin, tabId });
  await writeCache(map);
  return { ok: true };
}

/** Frame'de token kayboldu (çıkış) → o sekmenin kaydını hemen at (401 bekleme). */
export async function onClearAuth(_msg, sender) {
  const origin = senderOrigin(sender);
  const tabId = sender.tab ? sender.tab.id : null;
  const map = await readCache();
  const a = origin && map[origin];
  // Aynı origin'de BAŞKA sekmede hâlâ girişli bir oturum olabilir → yalnız bu sekmeninkini sil.
  if (a && (a.tabId == null || a.tabId === tabId)) { delete map[origin]; await writeCache(map); }
  return { ok: true };
}

// Firefox MV3'te host izinleri OPSİYONEL: kullanıcı vermezse gömülü sohbet iframe'inden
// token okunamaz. Editör buna göre "İzin Ver" düğmesi gösterir.
export async function hasAllUrlsPermission() {
  try { return await api.permissions.contains({ origins: ['<all_urls>'] }); }
  catch (_) { return true; } // permissions API yok → engelleme
}
