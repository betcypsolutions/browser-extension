// JWT bitişi (exp, saniye). Çözülemezse 0 = "bilinmiyor".
// Not: background'un sayfaya enjekte ettiği fonksiyonlar kendi kendine yeterli olmak
// zorunda (closure taşınmaz) → orada küçük bir kopya var; o da exp'i aynı biçimde okur.
export function jwtExp(token) {
  try {
    const p = JSON.parse(atob(String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof p.exp === 'number' ? p.exp : 0;
  } catch (_) { return 0; }
}

/** Süresi BİLİNEN şekilde dolmuş mu (10 sn pay). exp bilinmiyorsa geçerli sayılır. */
export function isExpired(token, nowSec) {
  const e = jwtExp(token);
  return e !== 0 && e <= (nowSec ?? Date.now() / 1000) + 10;
}

/** İki kayıttan daha taze olanı (exp'i daha geç). Eşitse yeni kazanır. */
export function fresher(a, b) {
  if (!a) return b;
  if (!b) return a;
  return jwtExp(a.token) > jwtExp(b.token) ? a : b;
}
