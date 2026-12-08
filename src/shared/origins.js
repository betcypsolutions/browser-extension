// Hangi origin'e GÜVENİLİR — token okunur, görsel yazılır, API adresi kabul edilir.
//
// GÜVENLİK: Eskiden token'ı bulunan HER sayfa panel sayılıyordu. Herhangi bir site
// localStorage'a sahte `livechat:token` + tahmin edilen kullanıcı id'si yazarak
// "sohbette onayla" görselini kendine çektirebiliyor, `livechat:apiBase` ile yükleme
// adresini kendine çevirebiliyordu. Artık yalnız bu liste + Ayarlar'dan eklenenler.
//
// Yeni white-label site: koda dokunmadan Ayarlar → "Ek panel adresleri".

// origin → o panelin API'si.
// Canlı (8 Ara 2026): panel ve gömülü mesajlaşma (messaging-loader iframe'i) aynı origin'de.
// Eski chat.cyp.world kaldırıldı (404, kullanılmıyor): süresi dolup başkasına geçen bir alan
// adına güvenmek, token'ı ve görseli ona teslim etmek olurdu. Kullanılmayan adres listede durmaz.
export const KNOWN_PANELS = Object.freeze({
  'https://chat-panel.cypplus.com': 'https://chat-panel-api.cypplus.com',
  'https://bo.cyp.zone': 'https://chat-panel-api.cypplus.com',
});

// Yalnız GELİŞTİRİCİ kurulumunda (paketlenmemiş yükleme) güvenilir. Yayın paketinde
// makinede 4200'de çalışan herhangi bir uygulama panel sayılmasın.
export const DEV_PANELS = Object.freeze({
  'http://localhost:4200': 'http://localhost:3010',
});

export const DEFAULT_API_BASE = 'https://chat-panel-api.cypplus.com';

/** "https://x.com/yol/" → "https://x.com"; geçersizse null. */
export function normalizeOrigin(s) {
  try {
    const u = new URL(String(s).trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.origin;
  } catch (_) { return null; }
}

/** Bilinenler (+ geliştirici kurulumunda yerel panel) + kullanıcının ekledikleri (tekrarsız). */
export function allowedOrigins(extra, includeDev) {
  const out = new Set(Object.keys(KNOWN_PANELS));
  if (includeDev) Object.keys(DEV_PANELS).forEach((o) => out.add(o));
  for (const e of extra || []) { const o = normalizeOrigin(e); if (o) out.add(o); }
  return [...out];
}

/** tabs.query için desenler. */
export function originPatterns(origins) {
  return origins.map((o) => o + '/*');
}

const knownApi = (origin) => KNOWN_PANELS[origin] || DEV_PANELS[origin] || null;

/**
 * Panelin API adresi.
 *
 * GÜVENLİK: panelin depolamasındaki `livechat:apiBase` sayfanın yazabildiği bir değer.
 * Bilinen bir panelde (ör. bo.cyp.zone — ayrı bir uygulama) bir XSS ya da üçüncü taraf
 * script onu değiştirip token'ı ve görseli kendi sunucusuna çektirebilirdi. Bu yüzden
 * BİLİNEN panelde bildirilen adres yalnız beklenen API'yse ya da panelin kendi origin'iyse
 * (reverse-proxy kurulumu) kabul edilir; aksi hâlde bilinen API kullanılır.
 * Kullanıcının Ayarlar'dan eklediği panelde bildirilen adrese güvenilir — o origin'e
 * kullanıcı kendisi güvendi ve API'yi öğrenmenin başka yolu yok.
 */
export function apiBaseFor(origin, reported) {
  const rep = reported ? String(reported).replace(/\/+$/, '') : null;
  const known = knownApi(origin);
  if (known) return rep && (rep === known || rep === origin) ? rep : known;
  if (rep) return rep;
  if (origin) return origin;
  return DEFAULT_API_BASE;
}

/** Elle girilmiş API adresine karşılık gelen bilinen panel origin'i (bilinmiyorsa null). */
export function panelForApi(apiBase) {
  const all = { ...KNOWN_PANELS, ...DEV_PANELS };
  const hit = Object.keys(all).find((o) => all[o] === apiBase && o !== 'https://bo.cyp.zone');
  return hit || null;
}
