// Oturum önbelleğinin SAF kuralları (tarayıcı API'si yok → test/ altında test edilir).
import { fresher } from '../shared/jwt.js';

/**
 * Aynı origin için eski kayıt ile yeni gelen kayıttan hangisi kalır.
 *
 * Eskiden iki yol iki farklı kuralla yazıyordu: canlı okuma "taze olan kalır",
 * content.js aktarımı "koşulsuz üstüne yaz". Başka sekmeden gelen ESKİ token
 * taze olanı ezebiliyordu. Artık tek kural:
 *   - AYNI sekmeden geliyorsa yeni kazanır (o frame kendi oturumunun sahibi;
 *     hesap değişince exp daha erken bile olsa doğru olan yenisidir).
 *   - Farklı sekmedense exp'i daha geç olan kazanır.
 * apiBase yeni kayıtta yoksa eskisinden taşınır.
 */
export function pickEntry(old, neu) {
  if (!old) return neu;
  const sameTab = neu.tabId != null && old.tabId === neu.tabId;
  const win = sameTab ? neu : fresher(old, neu);
  return win === neu ? { ...neu, apiBase: neu.apiBase || old.apiBase || null } : old;
}

/**
 * Mesajı gönderen frame'in origin'i — mesajın İÇİNDEKİ `origin` alanına güvenilmez
 * (sayfa onu istediği gibi yazar). Chrome `sender.origin`, Firefox `sender.url` verir.
 */
export function senderOrigin(sender) {
  if (!sender) return null;
  if (sender.origin && sender.origin !== 'null') return sender.origin;
  try { return new URL(sender.url).origin; } catch (_) { return null; }
}
