// UÇTAN UCA: gerçek uzantı headless Chrome'a yüklenir (CDP pipe), sahte panel / saldırgan
// sayfa / sahte API ile sürülür.   npm run test:e2e
//
// Ön koşul: google-chrome ≥ 126 (Extensions.loadUnpacked) — yoksa test ATLANIR.
// 4200, 8798, 3010, 3999 portları boş olmalı — doluysa hangisi olduğunu söyleyerek düşer. Paketlenmemiş yükleme = installType 'development' →
// localhost:4200 güvenilir panel olur (shared/origins.js DEV_PANELS).
//
// Sahne:
//   http://localhost:4200  sahte panel — gerçek kullanıcı (id 5), API = localhost:3010
//   http://127.0.0.1:8798  saldırgan — AYNI kullanıcı id'si, çok daha taze sahte token,
//                          livechat:apiBase = 127.0.0.1:3999. Hiçbir şey alamamalı.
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
    let n = 0;
    req.on('data', (c) => { n += c.length; });
    req.on('end', () => {
      log.push({ method: req.method, path: req.url, auth: req.headers.authorization || '', bytes: n });
      if (req.method === 'GET' && req.url === '/api/channels') return json(res, 200, [{ id: 7, type: 'GROUP', name: 'Destek' }]);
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
  assert.deepEqual(r.data.map((c) => c.id), [7]);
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
