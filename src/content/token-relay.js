// Token aktarıcı — her sayfada/frame'de çalışır, ama YALNIZ `livechat:token` bulunan
// frame'de iş yapar (panel dışı sitelerde anahtar yok → hiçbir şey gönderilmez).
// Giriş yapan kullanıcının JWT'sini arka plana iletir; gizli anahtar yok.
// Arka plan, mesajı gönderen frame'in origin'ini TARAYICIDAN alır ve yalnız izinli
// origin'leri kabul eder (shared/origins.js) — buradaki veri tek başına güvenilmez.
//
// İçerik scripti modül olamaz → anahtarlar shared/contract.js'ten KOPYA.
// test/shared/contract.test.js ikisinin aynı kaldığını kilitler.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const KEYS = { token: 'livechat:token', user: 'livechat.panel.user', apiBase: 'livechat:apiBase' };

  const get = (which, k) => { try { return window[which].getItem(k); } catch (_) { return null; } };
  const readLC = (k) => get('localStorage', k) || get('sessionStorage', k);
  const jwtExp = (t) => {
    try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp || 0; } catch (_) { return 0; }
  };

  // Standalone panel token'ı localStorage'a, gömülü (embed) sessionStorage'a yazar; aynı
  // origin'de ikisi yan yana bulunabilir → "localStorage öncelikli" okuma eski/expired
  // olanı seçip 401 aldırıyordu. exp'i en geç olan seçilir.
  function readToken() {
    const ls = get('localStorage', KEYS.token);
    const ss = get('sessionStorage', KEYS.token);
    if (ls && ss) return jwtExp(ss) >= jwtExp(ls) ? ss : ls;
    return ss || ls;
  }

  let hadToken = false; // çıkışı (token'ın kaybolmasını) algılamak için
  const send = (msg) => { try { api.runtime.sendMessage(msg).catch(() => {}); } catch (_) { /* uzantı yeniden yüklendi */ } };

  function relay() {
    const token = readToken();
    if (!token) {
      // Önceden vardı, şimdi yok → ÇIKIŞ. Arka plandaki bayat token'ı hemen sildir.
      if (hadToken) { hadToken = false; send({ type: 'CLEAR_AUTH' }); }
      return false;
    }
    hadToken = true;
    let user = null;
    try { user = JSON.parse(readLC(KEYS.user) || 'null'); } catch (_) { user = null; }
    send({ type: 'TOKEN', token, user, apiBase: readLC(KEYS.apiBase) || null });
    return true;
  }

  relay();
  window.addEventListener('focus', relay);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) relay(); });
  // Başka sekmede giriş/çıkış (localStorage değişimi) — tarayıcının kendi olayı, maliyetsiz.
  window.addEventListener('storage', (e) => { if (!e.key || e.key === KEYS.token) relay(); });
  // SPA girişinde token biraz gecikebilir → ilk ~18 sn birkaç kez dene, bulunca dur.
  let tries = 0;
  const iv = setInterval(() => { if (relay() || ++tries >= 12) clearInterval(iv); }, 1500);
})();
