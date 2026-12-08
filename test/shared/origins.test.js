import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedOrigins, normalizeOrigin, apiBaseFor, originPatterns, panelForApi } from '../../src/shared/origins.js';

test('izinli origin listesi: bilinenler + geçerli ekler; çöp elenir', () => {
  const a = allowedOrigins(['https://destek.ornek.com/yol/', 'javascript:alert(1)', 'çöp']);
  assert.ok(a.includes('https://chat-panel.cypplus.com'));
  assert.ok(a.includes('https://destek.ornek.com'));
  assert.equal(a.length, 3);
  assert.equal(normalizeOrigin('ftp://x.com'), null);
});

test('izinli origin listesi: tekrar yok, büyük harf/yol/port normalize edilir', () => {
  const a = allowedOrigins(['HTTPS://Chat-Panel.CypPlus.com/x', 'https://a.com:443/', 'https://a.com']);
  assert.equal(a.filter((o) => o === 'https://chat-panel.cypplus.com').length, 1);
  assert.equal(a.filter((o) => o === 'https://a.com').length, 1);
  assert.equal(normalizeOrigin('http://localhost:4200/channels?id=3'), 'http://localhost:4200');
});

test('yerel panel (localhost:4200) YALNIZ geliştirici kurulumunda güvenilir', () => {
  assert.ok(!allowedOrigins([], false).includes('http://localhost:4200'));
  assert.ok(allowedOrigins([], true).includes('http://localhost:4200'));
});

test('bilinen panel bildirdiği API ile token\'ı BAŞKA sunucuya yönlendiremez', () => {
  // bo.cyp.zone'da XSS: livechat:apiBase = saldırgan → yok sayılır
  assert.equal(apiBaseFor('https://bo.cyp.zone', 'https://evil.example'), 'https://chat-panel-api.cypplus.com');
  // bo'daki gömülü sohbet canlı API'yi bildirir → kabul (eskiden ölü eski API'ye düşüyordu)
  assert.equal(apiBaseFor('https://bo.cyp.zone', 'https://chat-panel-api.cypplus.com'), 'https://chat-panel-api.cypplus.com');
  // beklenen API ya da kendi origin'i (reverse-proxy) kabul
  assert.equal(apiBaseFor('https://bo.cyp.zone', 'https://bo.cyp.zone/'), 'https://bo.cyp.zone');
  // canlı panel (+ gömülü mesajlaşma iframe'i): kendi API'si; sahte bildirim reddedilir
  assert.equal(apiBaseFor('https://chat-panel.cypplus.com', 'https://chat-panel-api.cypplus.com'), 'https://chat-panel-api.cypplus.com');
  assert.equal(apiBaseFor('https://chat-panel.cypplus.com', 'https://evil.example'), 'https://chat-panel-api.cypplus.com');
});

test('geliştirici paneli de bilinen panel kuralına tabi', () => {
  assert.equal(apiBaseFor('http://localhost:4200', 'http://127.0.0.1:3999'), 'http://localhost:3010');
  assert.equal(apiBaseFor('http://localhost:4200', null), 'http://localhost:3010');
});

test('kullanıcının eklediği panel: bildirilen > aynı origin; hiçbiri yoksa varsayılan', () => {
  assert.equal(apiBaseFor('https://destek.ornek.com', 'https://api.ornek.com/'), 'https://api.ornek.com');
  assert.equal(apiBaseFor('https://destek.ornek.com', null), 'https://destek.ornek.com');
  assert.equal(apiBaseFor(null, null), 'https://chat-panel-api.cypplus.com');
});

test('originPatterns: tabs.query deseni', () => {
  assert.deepEqual(originPatterns(['https://a.com', 'http://localhost:4200']), ['https://a.com/*', 'http://localhost:4200/*']);
});

test('panelForApi: elle girilen API → panel; bo.cyp.zone (paylaşılan API) seçilmez; bilinmeyen → null', () => {
  assert.equal(panelForApi('https://chat-panel-api.cypplus.com'), 'https://chat-panel.cypplus.com');
  assert.equal(panelForApi('http://localhost:3010'), 'http://localhost:4200');
  assert.equal(panelForApi('https://baska.example'), null);
});

test('kullanılmayan eski adres (chat.cyp.world) artık güvenilmez', () => {
  // Alan adı başkasına geçerse token ve görsel ona gitmesin.
  assert.ok(!allowedOrigins([]).includes('https://chat.cyp.world'));
  assert.ok(!allowedOrigins([], true).includes('https://chat.cyp.world'));
});
