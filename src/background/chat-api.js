// Sohbet backend'ine (agent-api) yapılan çağrılar.
// BACKGROUND'tan yapılır: Firefox'ta uzantı sayfasından fetch CORS'a takılıyor,
// background host_permissions ile geçer.

async function apiCall(apiBase, token, path, opts) {
  const res = await fetch(apiBase + path, {
    ...opts,
    headers: { Authorization: 'Bearer ' + token, ...(opts && opts.headers) },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) throw new Error('Oturum geçersiz. Chat uygulamasında yeniden giriş yapın.');
    throw new Error((json && json.message) || ('Hata ' + res.status));
  }
  return json ? json.data : null;
}

function dataUrlToBlob(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const mime = (dataUrl.slice(0, comma).match(/data:(.*?);base64/) || [])[1] || 'image/png';
  const bin = atob(dataUrl.slice(comma + 1));
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export async function listChannels(apiBase, token) {
  return (await apiCall(apiBase, token, '/api/channels', { method: 'GET' })) || [];
}

/** Yazılabilecek kişiler — panelin "yeni mesaj" penceresiyle aynı liste (GET /api/users). */
export async function listUsers(apiBase, token) {
  return (await apiCall(apiBase, token, '/api/users', { method: 'GET' })) || [];
}

/**
 * Kişiyle KENDİ birebir yazışmamı aç (POST /api/channels/dm). Sunucu idempotent: varsa
 * var olanı döndürür. Başkalarının yazışmasına asla düşmez — iki üye ben + o kişi.
 */
export async function openDm(apiBase, token, otherUserId) {
  return apiCall(apiBase, token, '/api/channels/dm', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ otherUserId }),
  });
}

/**
 * Görseli BİR KEZ yükler, aynı dosyayı seçili her sohbete mesaj olarak ekler.
 * Bir sohbet başarısız olsa da diğerleri denenir. → {sent, total, error?}
 */
export async function sendShot({ apiBase, token, channelIds, dataUrl, fileName, content }) {
  const fd = new FormData();
  fd.append('file', dataUrlToBlob(dataUrl), fileName || 'ekran.png');
  const up = await apiCall(apiBase, token, '/api/upload/file', { method: 'POST', body: fd });
  if (!up || !up.fileUrl) throw new Error('Yükleme başarısız');

  const note = (content || '').trim().slice(0, 8000);
  let sent = 0;
  let error;
  for (const id of channelIds) {
    const body = {
      fileUrl: up.fileUrl, fileName: up.fileName, fileType: up.fileType,
      fileSize: up.fileSize, clientSentAt: new Date().toISOString(),
    };
    if (note) body.content = note;
    try {
      await apiCall(apiBase, token, '/api/channels/' + id + '/messages', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      sent += 1;
    } catch (e) {
      error = String((e && e.message) || e);
    }
  }
  return { sent, total: channelIds.length, error };
}
