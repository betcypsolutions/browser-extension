import { api } from '../shared/browser.js';
import { LOCAL } from '../shared/contract.js';
import { KNOWN_PANELS, normalizeOrigin } from '../shared/origins.js';

const $ = (id) => document.getElementById(id);

function say(text, isErr) {
  $('ok').textContent = text;
  $('ok').classList.toggle('err', !!isErr);
  if (!isErr) setTimeout(() => { $('ok').textContent = ''; }, 2500);
}

async function load() {
  const r = await api.storage.local.get([LOCAL.apiBase, LOCAL.extraPanels, LOCAL.autoMask]);
  $('autoMask').checked = !!r[LOCAL.autoMask];
  $('apiBase').value = r[LOCAL.apiBase] || '';
  $('extra').value = (r[LOCAL.extraPanels] || []).join('\n');
  for (const o of Object.keys(KNOWN_PANELS)) {
    const li = document.createElement('li');
    li.textContent = o;
    $('known').appendChild(li);
  }
}

document.querySelectorAll('.preset').forEach((b) => { b.onclick = () => { $('apiBase').value = b.dataset.v; }; });

$('save').onclick = async () => {
  const apiBase = $('apiBase').value.trim().replace(/\/+$/, '');
  if (apiBase && !normalizeOrigin(apiBase)) { say('API adresi geçersiz (http(s)://… olmalı).', true); return; }

  const lines = $('extra').value.split('\n').map((s) => s.trim()).filter(Boolean);
  const bad = lines.filter((s) => !normalizeOrigin(s));
  if (bad.length) { say('Geçersiz adres: ' + bad.join(', '), true); return; }
  const extra = [...new Set(lines.map(normalizeOrigin))];

  await api.storage.local.set({ [LOCAL.apiBase]: apiBase, [LOCAL.extraPanels]: extra, [LOCAL.autoMask]: $('autoMask').checked });
  $('extra').value = extra.join('\n');
  say('✓ Kaydedildi' + (apiBase ? ' (API elle: ' + apiBase + ')' : ' (API otomatik)'));
};

load();
