// Yakalanan görseli arka plandan editöre taşır.
//
// Neden storage.session değil: Chrome'da kotası 10 MB. Tam sayfa PNG bunu aşıyordu,
// bu yüzden görüntü JPEG'e (KAYIPLI) çevriliyordu. IndexedDB uzantının kendi
// origin'inde, büyük veri için yapılmış ve tarayıcıda yerleşik → her yakalama
// kayıpsız PNG kalır. IndexedDB açılamazsa (nadir: kısıtlı profil) storage.session'a
// düşülür; görüntü kaybolmasın diye.
import { api } from './browser.js';
import { SESSION } from './contract.js';

const DB_NAME = 'ulak';
const STORE = 'shots';
const STALE_MS = 10 * 60 * 1000; // editör hiç açılmadıysa kayıt bu süreden sonra atılır

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Tek işlem (transaction) içinde çalıştırır; fn'nin döndürdüğü isteğin sonucunu verir. */
async function run(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// Her yakalamanın KENDİ kimliği var (editör adresinde ?id=…). Eskiden tek sabit anahtar
// vardı: hızlı iki yakalamada ikincisi birincinin üstüne yazıyor, ilk editör ikinci
// görseli, ikinci editör "bulunamadı" görüyordu.

/** shot: {dataUrl, region, full?, sourceTitle, context} → kimlik */
export async function putShot(shot) {
  const id = crypto.randomUUID();
  const now = Date.now();
  try {
    await run('readwrite', (s) => {
      // Açılmamış (yetim) eski kayıtları temizle — görseller büyük, birikmesin.
      s.openCursor().onsuccess = (e) => {
        const c = e.target.result;
        if (!c) return;
        if (!c.value || now - (c.value.ts || 0) > STALE_MS) c.delete();
        c.continue();
      };
      return s.put({ ...shot, ts: now }, id);
    });
  } catch (e) {
    console.warn('[ulak] IndexedDB yazılamadı, storage.session deneniyor', e);
    await api.storage.session.set({ [SESSION.pendingShot + ':' + id]: shot });
  }
  return id;
}

/** Bu kimliğin görselini al ve SİL (tek işlemde — bir kez okunur). Yoksa null. */
export async function takeShot(id) {
  if (!id) return null;
  try {
    const shot = await run('readwrite', (s) => {
      const req = s.get(id);
      req.onsuccess = () => { if (req.result) s.delete(id); };
      return req;
    });
    if (shot) return shot;
  } catch (e) {
    console.warn('[ulak] IndexedDB okunamadı, storage.session deneniyor', e);
  }
  const key = SESSION.pendingShot + ':' + id;
  const r = await api.storage.session.get(key);
  if (r[key]) await api.storage.session.remove(key);
  return r[key] || null;
}
