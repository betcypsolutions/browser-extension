// Testlerin ortak yardımcıları (test dosyası değil: npm test yalnız *.test.js koşar).

globalThis.atob ??= (s) => Buffer.from(s, 'base64').toString('binary');

/** exp'i verilen (saniye) sahte JWT; imza önemsiz. */
export const jwt = (exp, extra = {}) =>
  'h.' + Buffer.from(JSON.stringify({ exp, ...extra })).toString('base64url') + '.s';

/** Web Storage taklidi; quota (karakter) aşılırsa tarayıcı gibi QuotaExceededError fırlatır. */
export class FakeStorage {
  constructor(init = {}, quota = Infinity) { this.m = new Map(Object.entries(init)); this.quota = quota; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) {
    if (String(v).length > this.quota) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
    this.m.set(k, String(v));
  }
  removeItem(k) { this.m.delete(k); }
}

/**
 * Sayfaya ENJEKTE edilen fonksiyonlar (readFrameAuth, writePendingInFrame) için sahte frame:
 * location, window, localStorage, sessionStorage global olarak kurulur. Dönen `events`,
 * frame'de atılan olay adlarıdır. Her test kendi sayfasını kurar.
 */
export function fakePage(origin, { local = {}, session = {}, quota = Infinity, blocked = false } = {}) {
  const ls = new FakeStorage(local, quota);
  const ss = new FakeStorage(session, quota);
  const events = [];
  const deny = () => { throw Object.assign(new Error('denied'), { name: 'SecurityError' }); };
  const win = { dispatchEvent: (e) => events.push(e.type) };
  // blocked: sandbox'lı frame'de depolamaya erişim fırlatır
  Object.defineProperty(win, 'localStorage', { get: blocked ? deny : () => ls, configurable: true });
  Object.defineProperty(win, 'sessionStorage', { get: blocked ? deny : () => ss, configurable: true });
  for (const [k, get] of [['location', () => ({ origin })], ['window', () => win],
    ['localStorage', blocked ? deny : () => ls], ['sessionStorage', blocked ? deny : () => ss]]) {
    Object.defineProperty(globalThis, k, { get, configurable: true });
  }
  return { ls, ss, events };
}
