// Gönderim: not + tanı bilgisiyle görseli sohbete GÖNDER ya da panelin yazma kutusuna AKTAR.
// API çağrıları BACKGROUND üzerinden (Firefox'ta uzantı sayfasından fetch CORS'a takılıyor).
import { api } from '../../shared/browser.js';
import { MSG, ERR_AUTH } from '../../shared/contract.js';
import { $, showToast, spinnerText, showLoginError, CLOSE_NONE, CLOSE_DISMISS, closeEditor } from '../ui.js';
import { shot } from '../state.js';
import { buildDiag } from '../diag.js';
import { imageFileName } from '../output.js';
import { nameOfId, pushRecent } from './channels.js';

let pageContext = null;       // {url, title, ua, debug:[...]} — yakalama anındaki sayfa bağlamı
export function setPageContext(ctx) { pageContext = ctx || null; }

function buildContent() {
  const note = ($('caption').value || '').trim();
  if ($('diagToggle').checked) {
    const diag = buildDiag(pageContext);
    if (diag) return (note ? note + '\n\n' : '') + diag;
  }
  return note;
}

export async function sendTo(ids) {
  const list = Array.from(new Set(ids));
  if (!list.length) return;
  const content = buildContent();
  const fileName = imageFileName();
  const label = list.length === 1 ? '"' + nameOfId(list[0]) + '"' : (list.length + ' sohbet');
  showToast('', spinnerText(label + ' gönderiliyor…'), CLOSE_NONE);

  const resp = await api.runtime.sendMessage({ type: MSG.SEND_SHOT, channelIds: list, content, dataUrl: shot.dataUrl, fileName });

  if (resp && resp.error === ERR_AUTH) { showLoginError(resp.needsPermission, () => sendTo(ids)); return; }
  if (resp && resp.ok) {
    for (const id of list) await pushRecent(id, nameOfId(id));
    // Gönderim sonrası panel sekmesinde sohbet otomatik açılır (background).
    showToast('ok', '✓ Gönderildi — ' + label, CLOSE_NONE);
    setTimeout(() => closeEditor(), 900);
  } else {
    const sent = (resp && resp.sent) || 0;
    showToast('err', '✕ ' + sent + '/' + list.length + ' gönderildi' + (resp && resp.error ? ' · ' + resp.error : ''), CLOSE_DISMISS);
  }
}

// "Sohbette onayla": görseli göndermeden panel composer'ına aktar (background yapar).
export async function handoffToComposer(id) {
  const content = buildContent();
  const fileName = imageFileName();
  showToast('', spinnerText('"' + nameOfId(id) + '" sohbetine aktarılıyor…'), CLOSE_NONE);
  const resp = await api.runtime.sendMessage({ type: MSG.STAGE_SHOT, channelId: id, content, dataUrl: shot.dataUrl, fileName });
  if (resp && resp.error === ERR_AUTH) { showLoginError(resp.needsPermission, () => handoffToComposer(id)); return; }
  if (resp && resp.ok) {
    await pushRecent(id, nameOfId(id));
    showToast('ok', '✓ Sohbete aktarıldı — panelde onaylayıp gönder', CLOSE_NONE);
    setTimeout(() => closeEditor(), 1100);
  } else {
    showToast('err', '✕ Aktarılamadı' + (resp && resp.error ? ' · ' + resp.error : ''), CLOSE_DISMISS);
  }
}
