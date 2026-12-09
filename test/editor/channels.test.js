// Gönderim hedefleri: yanlış kişiye/yazışmaya gitmemesi. Ölçüt: 8 Ara 2026'da super_admin
// "Olgu Değirmenci"yi seçip başkalarının (Olgu ↔ Gülsün) yazışmasına gönderdi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendableChannels, buildTargets, channelView } from '../../src/editor/picker/channels.js';

const u = (id, name, extra = {}) => ({ id, name, ...extra });
const m = (id, name) => ({ user: u(id, name) });
const ME = 5;
const myDm = { id: 1, type: 'DM', members: [m(ME, 'Ben'), m(7, 'Olgu')] };
const othersDm = { id: 2, type: 'DM', members: [m(7, 'Olgu'), m(9, 'Gülsün')] }; // gözetim satırı
const observedGroup = { id: 3, type: 'GROUP', name: 'Destek', members: [m(9, 'Gülsün')] }; // üyesi değilim
const line = { id: 4, type: 'GROUP', name: 'Lefkoşa ↔ Girne', lineA: { id: 1 }, lineB: { id: 2 }, members: [] };
const ALL = [myDm, othersDm, observedGroup, line];

test('başkalarının birebir yazışması hedef olamaz; grup ve şube hatları (gözlemci de olsa) kalır', () => {
  assert.deepEqual(sendableChannels(ALL, ME).map((c) => c.id), [1, 3, 4]);
});

test('kim olduğum bilinmiyorsa hiçbir birebir yazışma ve kişi hedef olmaz (yanlış kişiye göndermektense göndermemek)', () => {
  assert.deepEqual(sendableChannels(ALL, undefined).map((c) => c.id), [3, 4]);
  assert.deepEqual(buildTargets(sendableChannels(ALL, undefined), [u(5, 'Ben'), u(7, 'Olgu')], undefined).people, []);
});

test('kişiler: yazışmam varsa o kanal, yoksa kişi (gönderirken kendi DM\'im açılır); ben ve pasifler yok', () => {
  const users = [u(ME, 'Ben'), u(7, 'Olgu', { surname: 'Değirmenci', branch: { name: 'Lefkoşa' } }), u(9, 'Gülsün'), u(11, 'Eski', { isActive: false })];
  const { people, groups, lines } = buildTargets(sendableChannels(ALL, ME), users, ME);
  assert.deepEqual(people.map((p) => [p.name, p.channelId, p.userId ?? null, p.sub]), [
    ['Gülsün', null, 9, 'Şubesiz'],          // yazışma yok → gönderirken açılır, Olgu↔Gülsün'e DEĞİL
    ['Olgu Değirmenci', 1, 7, 'Lefkoşa'],    // kendi DM'im
  ]);
  assert.deepEqual(groups.map((g) => g.channelId), [3]);
  assert.deepEqual(lines.map((l) => [l.channelId, l.sub]), [[4, 'Şube hattı']]);
});

test('kanıt: süzme olmasaydı başkalarının DM\'i karşı tarafın adıyla görünürdü', () => {
  assert.equal(channelView(othersDm).name, 'Olgu', 'üyesi olmadığım DM "ben olmayan ilk üye"nin adını alır');
});
