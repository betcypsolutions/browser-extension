// UÇTAN UCA: gerçek uzantı headless Chrome'a yüklenir (CDP pipe), sahte panel / saldırgan
// sayfa / sahte API ile sürülür.   npm run test:e2e
//
// Ön koşul: google-chrome ≥ 126 (Extensions.loadUnpacked) — yoksa test ATLANIR.
// 4200, 8796, 8797, 8798, 3010, 3999 portları boş olmalı — doluysa hangisi olduğunu söyleyerek düşer. Paketlenmemiş yükleme = installType 'development' →
// localhost:4200 güvenilir panel olur (shared/origins.js DEV_PANELS).
//
// Piksel kontrolü TAM RENKLE yapılmaz: kenar yumuşatma yüzünden çizgide tam renk hiç çıkmayabilir.
// "X yok" kontrolünden önce aynı ölçünün ekranda "X var"ı bulduğu doğrulanır; yoksa test hiçbir
// şeyi sınamaz (8 Ara 2026: "çıktıda seçim çerçevesi yok" kontrolü bu yüzden boşa çalışıyordu).
//
// Sahne:
//   http://localhost:4200  sahte panel — gerçek kullanıcı (id 5), API = localhost:3010
//   http://127.0.0.1:8798  saldırgan — AYNI kullanıcı id'si, çok daha taze sahte token,
//                          livechat:apiBase = 127.0.0.1:3999. Hiçbir şey alamamalı.
//   http://127.0.0.1:8796  kaynak sayfa — ikona tıklama → alan seçme → editör sekmesi akışı.
//   http://127.0.0.1:8797  hassas veri sayfası — IBAN, kart, e-posta, şifre + yanlış alarm olmaması gerekenler.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// ULAK_EXT_DIR: başka bir kopyayı sına (ör. bilerek bozulmuş — testin gerçekten yakaladığını görmek için)
const EXT = process.env.ULAK_EXT_DIR || fileURLToPath(new URL('../../src', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { const v = await fn(); if (v) return v; }
  return fn();
};
const jwt = (exp) => ['{"alg":"none"}', JSON.stringify({ exp, sub: 5 })].map((s) => Buffer.from(s).toString('base64url')).join('.') + '.sig';
const now = Math.floor(Date.now() / 1000);

const page = (title, script) => `<!doctype html><title>${title}</title><script>${script}</script>`;
const PANEL_HTML = page('panel', `
  localStorage.setItem('livechat:token', ${JSON.stringify(jwt(now + 3600))});
  localStorage.setItem('livechat.panel.user', JSON.stringify({ id: 5, name: 'Gercek' }));
  addEventListener('ulak:pendingShot', () => { document.title = 'GOT ' + JSON.parse(localStorage.getItem('ulak:pendingShot')).channelId; });`);
const EVIL_HTML = page('evil', `
  localStorage.setItem('livechat:token', ${JSON.stringify(jwt(now + 999999))});
  localStorage.setItem('livechat.panel.user', JSON.stringify({ id: 5 }));
  localStorage.setItem('livechat:apiBase', 'http://127.0.0.1:3999');
  addEventListener('ulak:pendingShot', () => { document.title = 'STOLEN'; });`);

// Hassas veri içeren sayfa: 4 gerçek (IBAN, kart, e-posta, şifre alanı) + yanlış alarm
// olmaması gerekenler (sipariş no, tutar, tarih).
const SENSITIVE_HTML = `<!doctype html><title>Ödeme</title>
<body style="margin:0;padding:8px;font:20px/1.6 monospace;background:#fff;color:#000">
<p>IBAN: TR33 0006 1005 1978 6457 8413 26</p><p>Kart: 4111 1111 1111 1111</p>
<p>Mail: ahmet.y@ornek.com.tr</p><p>Sipariş 48213 · Tutar 1.250,00 TL · 2026-12-08</p>
<input type="password" value="gizli123" style="font:20px monospace"></body>`;

const SOURCE_HTML = '<!doctype html><title>Kaynak Sayfa</title><body style="margin:0;height:3000px;background:#2a6"></body>';

// ---------- sahte sunucular ----------
const apiLog = [];   // localhost:3010 — panelin gerçek API'si
const evilLog = [];  // 127.0.0.1:3999 — saldırganın API'si: BOŞ kalmalı
const json = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data })); };
const servers = [];
function serve(port, host, handler) {
  return new Promise((resolve, reject) => {
    const s = createServer(handler)
      .once('error', (e) => reject(e.code === 'EADDRINUSE'
        ? new Error(`${port} portu dolu — orada çalışan sunucuyu kapat (sahte panel/API bu portlara bağlı; 4200 = DEV_PANELS)`) : e))
      .listen(port, host, () => { servers.push(s); resolve(); });
  });
}
const html = (body) => (req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(body); };
function fakeApi(log) {
  return (req, res) => {
    let n = 0, body = '';
    req.on('data', (c) => { n += c.length; if (n < 4096) body += c; });
    req.on('end', () => {
      log.push({ method: req.method, path: req.url, auth: req.headers.authorization || '', bytes: n, body });
      // 20: super_admin'e gelen GÖZETİM satırı — başkalarının (Olgu ↔ Gülsün) yazışması (8 Ara 2026 olayı)
      const mem = (id, name) => ({ user: { id, name } });
      if (req.method === 'GET' && req.url === '/api/channels') return json(res, 200, [
        { id: 7, type: 'GROUP', name: 'Destek' },
        { id: 20, type: 'DM', members: [mem(7, 'Olgu'), mem(9, 'Gülsün')] },
      ]);
      if (req.method === 'GET' && req.url === '/api/users') return json(res, 200, [
        { id: 5, name: 'Gercek' }, { id: 7, name: 'Olgu', surname: 'Değirmenci' }, { id: 9, name: 'Gülsün' },
      ]);
      if (req.method === 'POST' && req.url === '/api/channels/dm') return json(res, 201, { id: 30, type: 'DM', members: [mem(5, 'Gercek'), mem(7, 'Olgu')] });
      if (req.url === '/api/upload/file') return json(res, 201, { fileUrl: '/u/x.png', fileName: 'x.png', fileType: 'image/png', fileSize: n });
      json(res, 201, { id: 1 });
    });
  };
}

// ---------- Chrome + CDP (pipe: port yok, başka süreç bağlanamaz) ----------
let chrome, profile, downloads, cdpId = 0;
const pending = new Map();
const call = (method, params = {}, sessionId) => new Promise((resolve) => {
  pending.set(++cdpId, resolve);
  chrome.stdio[3].write(JSON.stringify({ id: cdpId, method, params, sessionId }) + '\0');
});
async function open(url) {
  const { result } = await call('Target.createTarget', { url });
  return (await call('Target.attachToTarget', { targetId: result.targetId, flatten: true })).result.sessionId;
}
async function evaluate(session, expression) {
  const r = (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, session)).result;
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

const skip = (() => {
  try { execFileSync('google-chrome', ['--version']); } catch { return 'google-chrome yok'; }
  return false;
})();

let extId, ext, panel, evil; // ext: uzantının kendi sayfası — runtime mesajları ve modüller buradan
const send = (msg) => evaluate(ext, `chrome.runtime.sendMessage(${JSON.stringify(msg)})`);

before(async () => {
  if (skip) return;
  await serve(4200, undefined, html(PANEL_HTML)); // dual-stack: localhost hem ::1 hem 127.0.0.1
  await serve(8798, '127.0.0.1', html(EVIL_HTML));
  await serve(8797, '127.0.0.1', html(SENSITIVE_HTML));
  await serve(8796, '127.0.0.1', html(SOURCE_HTML));
  await serve(3010, undefined, fakeApi(apiLog));
  await serve(3999, '127.0.0.1', fakeApi(evilLog));

  profile = mkdtempSync(join(tmpdir(), 'ulak-e2e-profile-'));
  downloads = mkdtempSync(join(tmpdir(), 'ulak-e2e-dl-'));
  chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
    `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let buf = '';
  chrome.stdio[4].on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) {
      const m = JSON.parse(buf.slice(0, i));
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    }
  });
  const ld = await call('Extensions.loadUnpacked', { path: EXT });
  if (ld.error) throw new Error('uzantı yüklenemedi: ' + JSON.stringify(ld.error));
  extId = ld.result.id;
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  ext = await open(`chrome-extension://${extId}/options/options.html`);
  await until(() => evaluate(ext, 'document.readyState === "complete"'));
});

after(async () => {
  // Chrome kapanırken profile yazmaya devam eder: çıkışını bekle, sonra sil (yoksa ENOTEMPTY).
  if (chrome && chrome.exitCode === null) {
    const exited = new Promise((r) => chrome.once('exit', r));
    chrome.kill();
    await Promise.race([exited, sleep(5000)]);
  }
  servers.forEach((s) => s.close());
  for (const d of [profile, downloads]) if (d) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test('arka plan çalışıyor (Chrome: service worker)', { skip }, async () => {
  const t = await call('Target.getTargets');
  assert.ok(t.result.targetInfos.some((x) => x.type === 'service_worker' && x.url.includes(extId)));
});

test('oturum yokken: IndexedDB aktarımı → bölge kırpma → Enter = İndir (tam piksel PNG)', { skip }, async () => {
  // Yakalamanın yerine: arka planın yaptığı gibi görseli shot-store'a koy (gerçek IndexedDB).
  const id = await evaluate(ext, `(async () => {
    const c = new OffscreenCanvas(800, 300); const g = c.getContext('2d');
    g.fillStyle = '#c00'; g.fillRect(0, 0, 800, 300);
    const b = await c.convertToBlob({ type: 'image/png' });
    const dataUrl = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
    const { putShot } = await import('/shared/shot-store.js');
    return putShot({ dataUrl, region: { x: 100, y: 50, w: 401, h: 151, vw: 800, vh: 300 }, sourceTitle: 'Ödeme #48213' });
  })()`);
  const ed = await open(`chrome-extension://${extId}/editor/editor.html?id=${id}`);
  // bölge var → doğrudan işaretleme; oturum yok → ana eylem İndir
  await until(() => evaluate(ed, `!!document.getElementById('annDlBtn')?.offsetParent && document.getElementById('annDlBtn').title.includes('Enter')`));
  await call('Page.bringToFront', {}, ed);
  for (const type of ['keyDown', 'keyUp']) {
    await call('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) }, ed);
  }
  const file = await until(() => readdirSync(downloads).find((f) => f.endsWith('.png')));
  assert.ok(file, 'indirme yok');
  assert.match(file, /^Odeme-48213_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.png$/);
  const png = readFileSync(join(downloads, file));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [401, 151], 'kırpım bölgeyle bire bir');

  // görsel bir kez okunur: aynı kimlik ikinci kez boş döner
  assert.equal(await evaluate(ext, `import('/shared/shot-store.js').then((m) => m.takeShot(${JSON.stringify(id)}))`), null);
});

test('hassas veri: sayfada bulunur, editörde OPAK kutuyla örtülür, Ctrl+Z ile açılır', { skip }, async () => {
  const pg = await open('http://127.0.0.1:8797/');
  await until(() => evaluate(pg, 'document.readyState === "complete"'));
  const shot = (await call('Page.captureScreenshot', { format: 'png' }, pg)).result.data;
  // Arka planın scanSensitive'iyle aynı iki adım: gerçek dosya, gerçek scripting API.
  const masks = await evaluate(ext, `(async () => {
    const [t] = await chrome.tabs.query({ url: 'http://127.0.0.1:8797/*' });
    await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['content/sensitive-scan.js'] });
    const [r] = await chrome.scripting.executeScript({ target: { tabId: t.id }, func: (m) => globalThis.__ulakScan.scan(m), args: ['visible'] });
    return r.result;
  })()`);
  assert.deepEqual([...new Set(masks.rects.map((r) => r.kind))].sort(), ['card', 'email', 'iban', 'password'], JSON.stringify(masks));

  const id = await evaluate(ext, `import('/shared/shot-store.js').then((m) => m.putShot({
    dataUrl: 'data:image/png;base64,${shot}', full: true, masks: ${JSON.stringify(masks)} }))`);
  const ed = await open(`chrome-extension://${extId}/editor/editor.html?id=${id}`);
  await until(() => evaluate(ed, `document.getElementById('maskInfo')?.hidden === false`));
  assert.equal(await evaluate(ed, `document.getElementById('maskText').textContent`),
    'Otomatik gizlendi: 1 IBAN, 1 kart numarası, 1 e-posta, 1 şifre alanı');

  // Çıktı tuvalinde IBAN'ın ortası OPAK kutu: zemin #16181d ya da çizgi #3a3f4b — bulanıklık değil, piksel silinmiş.
  const REDACT = ['22,24,29', '58,63,75'];
  const iban = masks.rects.find((r) => r.kind === 'iban');
  const px = () => evaluate(ed, `[...document.getElementById('annCanvas').getContext('2d')
    .getImageData(${Math.round(iban.x + iban.w / 2)}, ${Math.round(iban.y + iban.h / 2)}, 1, 1).data].slice(0, 3).join()`);
  assert.ok(REDACT.includes(await px()), await px());

  // Ctrl+Z: tek adımda hepsi açılır; etiket "gizlendi" demeye devam ETMEZ.
  await call('Page.bringToFront', {}, ed);
  for (const type of ['keyDown', 'keyUp']) {
    await call('Input.dispatchKeyEvent', { type, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 }, ed);
  }
  await until(() => evaluate(ed, `document.getElementById('maskInfo').hidden`));
  assert.ok(!REDACT.includes(await px()));
});

test('çekirdek akış: ikon → alan seç → editör KENDİ PENCERESİNDE, bölge kırpılmış; kapatınca pencere ve kayıt gider', { skip }, async () => {
  const src = await open('http://127.0.0.1:8796/');
  await until(() => evaluate(src, 'document.readyState === "complete"'));
  await call('Page.bringToFront', {}, src);
  // triggerAction SEKME hedefi ister (sayfa hedefi: "Action can only be triggered on a tab target").
  const tab = (await call('Target.getTargets', { filter: [{ type: 'tab' }] })).result.targetInfos
    .find((x) => x.url.startsWith('http://127.0.0.1:8796'));
  assert.ok(tab, 'kaynak sekme hedefi yok');
  const EDITOR = `chrome-extension://${extId}/editor/editor.html`;
  const editors = async () => (await call('Target.getTargets')).result.targetInfos.filter((x) => x.type === 'page' && x.url.startsWith(EDITOR + '?id='));
  const before = new Set((await editors()).map((x) => x.targetId)); // önceki testlerin editörleri açık
  const tr = await call('Extensions.triggerAction', { id: extId, targetId: tab.targetId });
  assert.ok(!tr.error, JSON.stringify(tr.error));

  // Bölge seçici sayfada: 50,40 → 250,140 sürükle (200×100 CSS px).
  await until(() => evaluate(src, '!!window.__lcRegionActive'));
  const mouse = (type, x, y) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }, src);
  await mouse('mousePressed', 50, 40); await mouse('mouseMoved', 150, 90); await mouse('mouseMoved', 250, 140); await mouse('mouseReleased', 250, 140);

  // Editör kendi penceresinde (popup: kapat/küçült düğmeleri olan ayrı pencere — kullanıcı kararı).
  const edTarget = await until(async () => (await editors()).find((x) => !before.has(x.targetId)));
  assert.ok(edTarget, 'editör açılmadı');
  const tabs = await evaluate(ext, `(async () => {
    const [e] = await chrome.tabs.query({ url: ${JSON.stringify(edTarget.url)} });
    const w = await chrome.windows.get(e.windowId);
    return { type: w.type };
  })()`);
  assert.equal(tabs.type, 'popup', 'ayrı pencere');

  // Bölge var → doğrudan işaretleme; tuval = seçim × dpr (headless dpr 1).
  const ed = (await call('Target.attachToTarget', { targetId: edTarget.targetId, flatten: true })).result.sessionId;
  await until(() => evaluate(ed, `document.getElementById('annStage')?.classList.contains('active')`));
  const [w, h] = await evaluate(ed, `[annCanvas.width, annCanvas.height]`);
  assert.ok(Math.abs(w - 200) <= 1 && Math.abs(h - 100) <= 1, `${w}×${h}`);

  // İptal → closeEditor: pencere kapanır; görsel bir kez okunduğu için IndexedDB'de yetim kayıt yok.
  await evaluate(ed, `document.getElementById('annCancelBtn').click(), true`).catch(() => {});
  assert.ok(await until(async () => !(await editors()).some((x) => x.targetId === edTarget.targetId)), 'editör penceresi kapanmadı');
  const left = await evaluate(ext, `new Promise((r) => { const q = indexedDB.open('ulak', 1);
    q.onsuccess = () => { const c = q.result.transaction('shots').objectStore('shots').count(); c.onsuccess = () => { r(c.result); q.result.close(); }; }; })`);
  assert.equal(left, 0);
});

test('seç ve düzenle: çiz → seç → köşeden büyüt → renk → sil → geri al; çıktıda seçim çerçevesi yok', { skip }, async () => {
  const id = await evaluate(ext, `(async () => {
    const c = new OffscreenCanvas(600, 400); const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 400);
    const b = await c.convertToBlob({ type: 'image/png' });
    const dataUrl = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
    const { putShot } = await import('/shared/shot-store.js');
    return putShot({ dataUrl, region: { x: 0, y: 0, w: 600, h: 400, vw: 600, vh: 400 }, sourceTitle: 'Seçim' });
  })()`);
  const ed = await open(`chrome-extension://${extId}/editor/editor.html?id=${id}`);
  await until(() => evaluate(ed, `!!document.getElementById('annStage')?.classList.contains('active')`));
  await call('Page.bringToFront', {}, ed);
  await call('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false }, ed);
  await sleep(300);
  // ekran → görsel pikseli dönüşümü (tuval küçültülmüş olabilir)
  const toScreen = (x, y) => evaluate(ed, `(() => { const c = document.getElementById('annCanvas'), r = c.getBoundingClientRect();
    return [r.left + ${x} * r.width / c.width, r.top + ${y} * r.height / c.height]; })()`);
  const mouse = async (type, x, y, extra = {}) => {
    const [sx, sy] = await toScreen(x, y);
    return call('Input.dispatchMouseEvent', { type, x: sx, y: sy, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra }, ed);
  };
  const drag = async (a, b) => { await mouse('mousePressed', ...a); await mouse('mouseMoved', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await mouse('mouseMoved', ...b); await mouse('mouseReleased', ...b); };
  const key = async (key, code, mods = 0) => { for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key, code, modifiers: mods, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : ({ Delete: 46 })[key] }, ed); };
  const pixel = (x, y) => evaluate(ed, `[...document.getElementById('annCanvas').getContext('2d').getImageData(${x}, ${y}, 1, 1).data].slice(0, 3).join(',')`);

  await key('r', 'KeyR');                                  // kutu aracı
  await drag([100, 100], [300, 250]);
  assert.equal(await pixel(100, 175), '239,68,68', 'kırmızı kutu çizildi');

  await key('v', 'KeyV');                                  // seç
  await mouse('mousePressed', 100, 175); await mouse('mouseReleased', 100, 175);
  assert.equal(await evaluate(ed, `!document.querySelector('[data-group=fill]').hidden`), true, 'seçili kutunun dolgu seçenekleri görünür');

  await drag([300, 250], [400, 300]);                      // sağ alt köşeden büyüt
  assert.equal(await pixel(400, 280), '239,68,68', 'sağ kenar 400\'e taşındı');

  await evaluate(ed, `document.querySelector('.sw[data-color="#3b82f6"]').click(), true`);   // seçiliye renk
  assert.equal(await pixel(100, 175), '59,130,246', 'seçili kutu maviye döndü');

  await key('Delete', 'Delete');
  assert.equal(await pixel(100, 175), '255,255,255', 'Delete sildi');
  await key('z', 'KeyZ', 2);                               // Ctrl+Z
  assert.equal(await pixel(100, 175), '59,130,246', 'geri al geri getirdi');

  // Sürüklerken Ctrl+Z / Delete: seçim düşer, sürükleme de düşmeli (eskiden null şekli taşıyıp hata veriyordu).
  await evaluate(ed, `window.__errs = []; addEventListener('error', (e) => __errs.push(e.message)); true`);
  for (const [k, code, mods] of [['z', 'KeyZ', 2], ['Delete', 'Delete', 0]]) {
    await mouse('mousePressed', 100, 175); await mouse('mouseMoved', 120, 190);
    await key(k, code, mods);
    await mouse('mouseMoved', 140, 210); await mouse('mouseReleased', 140, 210);
    await key('z', 'KeyZ', 2);
  }
  assert.deepEqual(await evaluate(ed, `__errs`), [], 'sürükleme sırasında geri al/sil hata vermemeli');
  await mouse('mousePressed', 100, 175); await mouse('mouseReleased', 100, 175); // tekrar seç
  const liveCyan = await evaluate(ed, `(() => { const d = document.getElementById('annCanvas').getContext('2d').getImageData(0, 0, 600, 400).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 150 && d[i + 1] > 190 && d[i + 2] > 220 && d[i + 2] - d[i] > 90) n++; return n; })()`);
  assert.ok(liveCyan > 0, 'ekranda seçim çerçevesi görünüyor (aşağıdaki çıktı kontrolü anlamlı olsun)');

  // EN SONDA: headless'ta tam ekranın yedek yolu pencereyi değiştirip fareyi tuvalden kaçırıyor.
  // çıktı: seçim çerçevesi (#4de3ff) ve tutamaçlar görsele GİRMEZ
  const exported = await evaluate(ed, `(async () => {
    document.getElementById('annFullBtn').click();
    const src = document.getElementById('lightboxImg').src;
    document.getElementById('lightboxClose').click();
    const img = new Image(); img.src = src; await img.decode();
    const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let cyan = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 150 && d[i + 1] > 190 && d[i + 2] > 220 && d[i + 2] - d[i] > 90) cyan++; // turkuaza yakın (kenar yumuşatma)
    return cyan;
  })()`);
  assert.equal(exported, 0, 'çıktıda seçim rengi yok');
});

test('E9: büyüteç, spot ve bulanıklaştırma gizlenen veriyi göremez — hangi sırayla çizilirse çizilsin çıktıda sır yok', { skip }, async () => {
  const id = await evaluate(ext, `(async () => {
    const c = new OffscreenCanvas(600, 400); const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 400); g.fillStyle = '#ff0000'; g.fillRect(220, 180, 160, 40); // "sır"
    const b = await c.convertToBlob({ type: 'image/png' });
    const dataUrl = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
    const { putShot } = await import('/shared/shot-store.js');
    return putShot({ dataUrl, region: { x: 0, y: 0, w: 600, h: 400, vw: 600, vh: 400 }, sourceTitle: 'Sızıntı' });
  })()`);
  const ed = await open(`chrome-extension://${extId}/editor/editor.html?id=${id}`);
  await until(() => evaluate(ed, `!!document.getElementById('annStage')?.classList.contains('active')`));
  await call('Page.bringToFront', {}, ed);
  await call('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false }, ed);
  await sleep(300);
  // ekran → görsel pikseli dönüşümü (tuval küçültülmüş olabilir)
  const toScreen = (x, y) => evaluate(ed, `(() => { const c = document.getElementById('annCanvas'), r = c.getBoundingClientRect();
    return [r.left + ${x} * r.width / c.width, r.top + ${y} * r.height / c.height]; })()`);
  const mouse = async (type, x, y, extra = {}) => {
    const [sx, sy] = await toScreen(x, y);
    return call('Input.dispatchMouseEvent', { type, x: sx, y: sy, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra }, ed);
  };
  const drag = async (a, b) => { await mouse('mousePressed', ...a); await mouse('mouseMoved', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await mouse('mouseMoved', ...b); await mouse('mouseReleased', ...b); };
  const key = async (key, code, mods = 0) => { for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key, code, modifiers: mods, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : ({ Delete: 46 })[key] }, ed); };
  const pixel = (x, y) => evaluate(ed, `[...document.getElementById('annCanvas').getContext('2d').getImageData(${x}, ${y}, 1, 1).data].slice(0, 3).join(',')`);

  // Çıktıdaki (gönderilen/indirilen görsel) kırmızı piksel sayısı
  const redOut = () => evaluate(ed, `(async () => {
    const { annotatedDataUrl } = await import('/editor/annotate/annotate.js');
    const img = new Image(); img.src = await annotatedDataUrl(); await img.decode();
    const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 80 && d[i + 2] < 80) n++; return n;
  })()`);
  await evaluate(ed, `document.querySelector('.sw[data-color="#111111"]').click(), true`); // mercek halkası kırmızı olmasın
  await key('u', 'KeyU');
  await drag([180, 140], [420, 260]);
  assert.ok(await redOut() > 1000, 'kontrol: gizlemesiz bulanıklaştırma sırrın ortasını kırmızı bırakır (ölçü bir şey görüyor)');
  await key('z', 'KeyZ', 2);
  await key('z', 'KeyZ');
  await drag([250, 150], [350, 250]);
  assert.ok(await redOut() > 6400, 'kontrol: gizlemesiz büyüteç sırrı büyütür (ölçü bir şey görüyor)');
  await key('b', 'KeyB');
  await drag([210, 170], [390, 230]);                      // büyüteçten SONRA gizle
  assert.equal(await redOut(), 0, 'gizleme sonra: büyütülmüş sır kutunun dışına taşmamalı');
  await key('z', 'KeyZ', 2); await key('z', 'KeyZ', 2);    // ikisini de geri al
  await key('b', 'KeyB');
  await drag([210, 170], [390, 230]);                      // önce gizle
  await key('z', 'KeyZ');
  await drag([250, 150], [350, 250]);                      // sonra büyüteç
  assert.equal(await redOut(), 0, 'büyüteç sonra: gizlemenin üstüne ham görsel basmamalı');
  await key('s', 'KeyS');
  await drag([200, 160], [400, 240]);                      // spot da gizlenmiş kaynaktan
  assert.equal(await redOut(), 0, 'spot ışığı da sırrı geri getirmemeli');
  await key('u', 'KeyU');
  await drag([180, 140], [420, 260]);                      // bulanıklaştır da gizlenmiş kaynaktan
  assert.equal(await redOut(), 0, 'bulanıklaştırma sırrı geri getirmemeli');
});

test('üst üste şekiller: tekrar tık alttakini seçer, ] öne alır; Ctrl+= yakınlaştırır, çizim doğru yere düşer', { skip }, async () => {
  const id = await evaluate(ext, `(async () => {
    const c = new OffscreenCanvas(600, 400); const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 400);
    const b = await c.convertToBlob({ type: 'image/png' });
    const dataUrl = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
    const { putShot } = await import('/shared/shot-store.js');
    return putShot({ dataUrl, region: { x: 0, y: 0, w: 600, h: 400, vw: 600, vh: 400 }, sourceTitle: 'Katman' });
  })()`);
  const ed = await open(`chrome-extension://${extId}/editor/editor.html?id=${id}`);
  await until(() => evaluate(ed, `!!document.getElementById('annStage')?.classList.contains('active')`));
  await call('Page.bringToFront', {}, ed);
  await call('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false }, ed);
  await sleep(300);
  // ekran → görsel pikseli dönüşümü (tuval küçültülmüş olabilir)
  const toScreen = (x, y) => evaluate(ed, `(() => { const c = document.getElementById('annCanvas'), r = c.getBoundingClientRect();
    return [r.left + ${x} * r.width / c.width, r.top + ${y} * r.height / c.height]; })()`);
  const mouse = async (type, x, y, extra = {}) => {
    const [sx, sy] = await toScreen(x, y);
    return call('Input.dispatchMouseEvent', { type, x: sx, y: sy, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra }, ed);
  };
  const drag = async (a, b) => { await mouse('mousePressed', ...a); await mouse('mouseMoved', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await mouse('mouseMoved', ...b); await mouse('mouseReleased', ...b); };
  const key = async (key, code, mods = 0) => { for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key, code, modifiers: mods, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : ({ Delete: 46 })[key] }, ed); };
  const pixel = (x, y) => evaluate(ed, `[...document.getElementById('annCanvas').getContext('2d').getImageData(${x}, ${y}, 1, 1).data].slice(0, 3).join(',')`);

  await key('r', 'KeyR');
  await evaluate(ed, `document.querySelector('.opt[data-opt=fill][data-val=solid]').click(), document.querySelector('.sw[data-color="#ef4444"]').click(), true`); // ayarlar hatırlanır: açıkça kır
  await drag([100, 100], [300, 250]);                      // A (kırmızı, dolu)
  await drag([150, 150], [350, 300]);                      // B üstte, çizilince seçili
  await key('v', 'KeyV');
  await mouse('mousePressed', 200, 200); await mouse('mouseReleased', 200, 200); // seçili B'ye tekrar tık → A
  await evaluate(ed, `document.querySelector('.sw[data-color="#3b82f6"]').click(), true`);
  assert.equal(await pixel(120, 120), '59,130,246', 'alttaki A seçildi ve maviye döndü');
  assert.equal(await pixel(330, 290), '239,68,68', 'üstteki B kırmızı kaldı');
  assert.equal(await pixel(200, 200), '239,68,68', 'kesişimde B üstte');
  await key(']', 'BracketRight');
  assert.equal(await pixel(200, 200), '59,130,246', '] ile A öne geldi');

  const w0 = await evaluate(ed, `document.getElementById('annCanvas').getBoundingClientRect().width`);
  await key('=', 'Equal', 2);                              // Ctrl+=
  const w1 = await evaluate(ed, `document.getElementById('annCanvas').getBoundingClientRect().width`);
  assert.ok(Math.abs(w1 / w0 - 1.25) < 0.02, 'görünüm 1.25× büyüdü: ' + w0 + ' → ' + w1);
  assert.equal(await evaluate(ed, `document.getElementById('zoomLabel').textContent`), Math.round(w1 / 6) + '%');
  await key('l', 'KeyL');
  await drag([420, 330], [560, 330]);
  assert.notEqual(await pixel(490, 330), '255,255,255', 'yakınken çizgi doğru görsel noktasına çizildi');
  await key('0', 'Digit0', 2);
  assert.equal(await evaluate(ed, `document.getElementById('annCanvas').style.width`), '', 'Ctrl+0 sığdırdı');
  // Düz tekerlek yakınlaştırır; görsel iki eksende de taştığında imlecin altındaki nokta yerinde kalır.
  // (Sığan eksende görsel ortalanır, o adımda nokta kayabilir — bilinçli.)
  const [cx0, cy0] = await toScreen(300, 200);
  const wheel = async (x, y) => { await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -300 }, ed); await sleep(100); };
  await wheel(cx0, cy0); await wheel(cx0, cy0);
  const w2 = await evaluate(ed, `document.getElementById('annCanvas').getBoundingClientRect().width`);
  assert.ok(w2 > w0 * 2, 'tekerlek yakınlaştırdı: ' + w0 + ' → ' + w2);
  const [wx, wy] = await toScreen(280, 180);
  await wheel(wx, wy);
  const [ax, ay] = await toScreen(280, 180);
  assert.ok(Math.abs(ax - wx) < 2 && Math.abs(ay - wy) < 2, `imlecin altındaki nokta yerinde kaldı: ${wx},${wy} → ${ax},${ay}`);
});

test('spot ışığı dışarıyı karartır, büyüteç altındakini büyütür', { skip }, async () => {
  const id = await evaluate(ext, `(async () => {
    const c = new OffscreenCanvas(600, 400); const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 400); g.fillStyle = '#000'; g.fillRect(295, 195, 10, 10);
    const b = await c.convertToBlob({ type: 'image/png' });
    const dataUrl = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
    const { putShot } = await import('/shared/shot-store.js');
    return putShot({ dataUrl, region: { x: 0, y: 0, w: 600, h: 400, vw: 600, vh: 400 }, sourceTitle: 'Spot' });
  })()`);
  const ed = await open(`chrome-extension://${extId}/editor/editor.html?id=${id}`);
  await until(() => evaluate(ed, `!!document.getElementById('annStage')?.classList.contains('active')`));
  await call('Page.bringToFront', {}, ed);
  await call('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false }, ed);
  await sleep(300);
  // ekran → görsel pikseli dönüşümü (tuval küçültülmüş olabilir)
  const toScreen = (x, y) => evaluate(ed, `(() => { const c = document.getElementById('annCanvas'), r = c.getBoundingClientRect();
    return [r.left + ${x} * r.width / c.width, r.top + ${y} * r.height / c.height]; })()`);
  const mouse = async (type, x, y, extra = {}) => {
    const [sx, sy] = await toScreen(x, y);
    return call('Input.dispatchMouseEvent', { type, x: sx, y: sy, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra }, ed);
  };
  const drag = async (a, b) => { await mouse('mousePressed', ...a); await mouse('mouseMoved', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await mouse('mouseMoved', ...b); await mouse('mouseReleased', ...b); };
  const key = async (key, code, mods = 0) => { for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key, code, modifiers: mods, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : ({ Delete: 46 })[key] }, ed); };
  const pixel = (x, y) => evaluate(ed, `[...document.getElementById('annCanvas').getContext('2d').getImageData(${x}, ${y}, 1, 1).data].slice(0, 3).join(',')`);

  await key('s', 'KeyS');
  await drag([50, 50], [150, 150]);
  assert.equal(await pixel(100, 100), '255,255,255', 'spot içi aydınlık');
  const [dark] = (await pixel(500, 350)).split(',').map(Number);
  assert.ok(dark > 80 && dark < 130, 'spot dışı kararır (beyazın ~%40\'ı): ' + dark);

  await key('z', 'KeyZ');
  await drag([250, 150], [350, 250]);                      // merkez 300,200 · 2×
  assert.equal(await pixel(308, 200), '0,0,0', 'siyah kare 2× büyüdü (aslı 295-305 arası)');
  assert.equal(await evaluate(ed, `!document.querySelector('[data-group=zlevel]').hidden`), true, 'büyütme seçenekleri görünür');
  await evaluate(ed, `document.querySelector('.opt[data-opt=zlevel][data-val="4"]').click(), true`); // yeni şekil ayarı
  await key('v', 'KeyV');
  await mouse('mousePressed', 300, 230); await mouse('mouseReleased', 300, 230); // büyüteci seç
  await evaluate(ed, `document.querySelector('.opt[data-opt=zlevel][data-val="4"]').click(), true`);
  assert.equal(await pixel(316, 200), '0,0,0', '4×: kare 20 px → 40 px');
});

test('oturum yokken kanal listesi AUTH hatası verir', { skip }, async () => {
  const r = await send({ type: 'LIST_CHANNELS' });
  assert.ok(r.error, JSON.stringify(r));
  assert.equal(apiLog.length, 0);
});

test('panel + saldırgan açık: kanal listesi GERÇEK kullanıcının token\'ıyla, panelin API\'sinden', { skip }, async () => {
  panel = await open('http://localhost:4200/');
  await sleep(1500);
  evil = await open('http://127.0.0.1:8798/'); // son token aktaran sekme saldırgan olsun
  await sleep(2500);
  const r = await send({ type: 'LIST_CHANNELS' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.user.name, 'Gercek');
  assert.equal(r.apiBase, 'http://localhost:3010');
  assert.deepEqual(r.data.map((c) => c.id), [7, 20]);
});

test('kişiye gönder: "Olgu Değirmenci" KENDİ yazışmama gider — başkalarının yazışmasına (20) asla', { skip }, async () => {
  apiLog.length = 0;
  const out = await evaluate(ext, `(async () => {
    const ch = await import('/editor/picker/channels.js');
    await ch.fetchChannels();
    const t = ch.targets();
    const olgu = t.people.filter((p) => p.name.startsWith('Olgu'));
    const id = await ch.resolveTarget(olgu[0]);
    return { people: t.people.map((p) => p.name), groups: t.groups.map((g) => g.channelId), olguCount: olgu.length, id };
  })()`);
  assert.deepEqual(out.people, ['Gülsün', 'Olgu Değirmenci'], 'ben listede yokum; Olgu bir kez, kişi olarak');
  assert.equal(out.olguCount, 1);
  assert.deepEqual(out.groups, [7], 'gözetim DM\'i (20) hiçbir bölümde yok');
  assert.equal(out.id, 30, 'kendi DM\'im açıldı');
  const dm = apiLog.find((x) => x.path === '/api/channels/dm');
  assert.deepEqual(JSON.parse(dm.body), { otherUserId: 7 });
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const r = await send({ type: 'SEND_SHOT', channelIds: [out.id], dataUrl: png, fileName: 'a.png' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(apiLog.some((x) => x.path === '/api/channels/30/messages'), 'mesaj kendi DM\'ime');
  assert.ok(!apiLog.some((x) => x.path.startsWith('/api/channels/20')), 'başkalarının yazışmasına HİÇ istek yok');
});

test('kişiye çift tık: tek yazışma açılır, görsel bir kez gider (tek uçuş)', { skip }, async () => {
  const id = await evaluate(ext, `(async () => {
    const c = new OffscreenCanvas(60, 40); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 60, 40);
    const b = await c.convertToBlob({ type: 'image/png' });
    const dataUrl = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
    const { putShot } = await import('/shared/shot-store.js');
    return putShot({ dataUrl, full: true, sourceTitle: 'Çift' });
  })()`);
  const ed = await open(`chrome-extension://${extId}/editor/editor.html?id=${id}`);
  await until(() => evaluate(ed, `!!document.getElementById('annStage')?.classList.contains('active')`));
  await evaluate(ed, `document.querySelector('#annFooter .btn-primary').click(), true`);
  await until(() => evaluate(ed, `[...document.querySelectorAll('.chat-item')].some((r) => r.textContent.includes('Gülsün'))`));
  apiLog.length = 0;
  await evaluate(ed, `document.querySelector('#modeSeg button[data-mode=direct]').click();
    const row = [...document.querySelectorAll('.chat-item')].find((r) => r.textContent.includes('Gülsün'));
    row.click(); row.click(); true`);
  await until(() => apiLog.some((x) => /\/messages$/.test(x.path)));
  await sleep(500);
  assert.equal(apiLog.filter((x) => x.path === '/api/channels/dm').length, 1, 'tek yazışma açma isteği');
  assert.equal(apiLog.filter((x) => /\/messages$/.test(x.path)).length, 1, 'görsel bir kez gönderildi');
});

test('"sohbette onayla": görsel panele düşer, saldırgana DÜŞMEZ', { skip }, async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const r = await send({ type: 'STAGE_SHOT', channelId: 7, dataUrl: png, fileName: 'a.png', content: 'not' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(await until(() => evaluate(panel, `document.title === 'GOT 7' && document.title`)), 'GOT 7');
  assert.equal(await evaluate(evil, 'document.title'), 'evil');
});

test('büyük görsel panele sığmazsa açık hata (sessiz kayıp yok)', { skip }, async () => {
  const r = await evaluate(ext, `chrome.runtime.sendMessage({ type: 'STAGE_SHOT', channelId: 7,
    dataUrl: 'data:image/png;base64,' + 'A'.repeat(6 * 1024 * 1024), fileName: 'b.png' })`);
  assert.match(r.error || '', /büyük/, JSON.stringify(r).slice(0, 200));
});

test('direkt gönder: bir yükleme + bir mesaj, panelin API\'sine; saldırgan API\'sine HİÇ istek yok', { skip }, async () => {
  apiLog.length = 0;
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const r = await send({ type: 'SEND_SHOT', channelIds: [7], dataUrl: png, fileName: 'a.png', content: 'not' });
  assert.deepEqual([r.ok, r.sent, r.total], [true, 1, 1], JSON.stringify(r));
  assert.deepEqual(apiLog.map((x) => `${x.method} ${x.path}`), ['POST /api/upload/file', 'POST /api/channels/7/messages']);
  assert.ok(apiLog.every((x) => x.auth.endsWith('.sig')), 'gerçek kullanıcının token\'ı');
  assert.deepEqual(evilLog, []);
});
