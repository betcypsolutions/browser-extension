// Backend çağrıları — sahte fetch ile: adres, yetki başlığı, hata metinleri, toplu gönderim.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { listChannels, sendShot } from '../../src/background/chat-api.js';
import '../helpers.js'; // atob

const API = 'https://chat-api.test';
let calls;
let routes;
const reply = (status, body) => new Response(body === undefined ? 'çöp' : JSON.stringify(body), { status });

beforeEach(() => {
  calls = [];
  routes = {};
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    const r = routes[`${opts.method} ${url.slice(API.length)}`];
    return typeof r === 'function' ? r(opts) : r || reply(404, { message: 'yok' });
  };
});

test('listChannels: Bearer token + /api/channels; data döner, boşsa []', async () => {
  routes['GET /api/channels'] = reply(200, { data: [{ id: 7 }] });
  assert.deepEqual(await listChannels(API, 'TOK'), [{ id: 7 }]);
  assert.equal(calls[0].url, API + '/api/channels');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer TOK');
  routes['GET /api/channels'] = reply(200, { data: null });
  assert.deepEqual(await listChannels(API, 'TOK'), []);
});

test('401 → "yeniden giriş" mesajı; diğer hatalarda sunucunun mesajı, JSON değilse durum kodu', async () => {
  routes['GET /api/channels'] = reply(401, { message: 'Unauthorized' });
  await assert.rejects(listChannels(API, 'T'), /yeniden giriş/);
  routes['GET /api/channels'] = reply(500, { message: 'Veritabanı yok' });
  await assert.rejects(listChannels(API, 'T'), /Veritabanı yok/);
  routes['GET /api/channels'] = reply(502);
  await assert.rejects(listChannels(API, 'T'), /Hata 502/);
});

const PNG = 'data:image/png;base64,' + Buffer.from([137, 80, 78, 71]).toString('base64');
const UPLOADED = { fileUrl: '/u/x.png', fileName: 'x.png', fileType: 'image/png', fileSize: 4 };

test('sendShot: görsel BİR KEZ yüklenir (bayt ve tür korunur), her sohbete mesaj atılır', async () => {
  let blob;
  routes['POST /api/upload/file'] = (o) => { blob = o.body.get('file'); return reply(201, { data: UPLOADED }); };
  routes['POST /api/channels/7/messages'] = reply(201, { data: {} });
  routes['POST /api/channels/8/messages'] = reply(201, { data: {} });
  const r = await sendShot({ apiBase: API, token: 'T', channelIds: [7, 8], dataUrl: PNG, fileName: 'a.png', content: '  not  ' });
  assert.deepEqual(r, { sent: 2, total: 2, error: undefined });
  assert.equal(calls.filter((c) => c.url.endsWith('/upload/file')).length, 1);
  assert.equal(blob.type, 'image/png');
  assert.equal(blob.name, 'a.png');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [137, 80, 78, 71]);
  const body = JSON.parse(calls[1].opts.body);
  assert.equal(body.content, 'not', 'not kırpılır');
  assert.equal(body.fileUrl, UPLOADED.fileUrl);
});

test('sendShot: bir sohbet düşse de diğeri gönderilir; hata raporlanır', async () => {
  routes['POST /api/upload/file'] = reply(201, { data: UPLOADED });
  routes['POST /api/channels/7/messages'] = reply(403, { message: 'Bu sohbete yazamazsın' });
  routes['POST /api/channels/8/messages'] = reply(201, { data: {} });
  const r = await sendShot({ apiBase: API, token: 'T', channelIds: [7, 8], dataUrl: PNG });
  assert.deepEqual(r, { sent: 1, total: 2, error: 'Bu sohbete yazamazsın' });
});

test('sendShot: not boşsa content alanı hiç gönderilmez; yükleme fileUrl vermezse durur', async () => {
  routes['POST /api/upload/file'] = reply(201, { data: UPLOADED });
  routes['POST /api/channels/7/messages'] = reply(201, { data: {} });
  await sendShot({ apiBase: API, token: 'T', channelIds: [7], dataUrl: PNG, content: '   ' });
  assert.equal('content' in JSON.parse(calls[1].opts.body), false);
  routes['POST /api/upload/file'] = reply(201, { data: {} });
  await assert.rejects(sendShot({ apiBase: API, token: 'T', channelIds: [7], dataUrl: PNG }), /Yükleme başarısız/);
});
