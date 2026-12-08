# KONTRATLAR — Ulak Ekran Görüntüsü uzantısı

Bozulmaması gereken davranışlar. Bir değişiklik bunlardan birini bozuyorsa bilerek ve
yazılı onayla bozulur. Durum: ✅ tutuyor · ⚠️ kısmen · ❌ kırık.

| # | Söz | Durum | Kilit |
|---|---|---|---|
| E1 | **Panelle paylaşılan adlar değişmez:** `livechat:token`, `livechat.panel.user`, `livechat:apiBase`, `ulak:pendingShot` (anahtar + event), `window.LiveChatMessaging.open()`, pendingShot gövdesi `{dataUrl,fileName,channelId,caption,ts}`. Panel (livechat-frontend) bunları birebir okur; eski panel + yeni uzantı bir süre birlikte yaşar → yeniden adlandırma yerine yeni ad EKLENİR. Tek kaynak: `src/shared/contract.js`. | ✅ | `test/contract.test.js` |
| E2 | **Güvenilmeyen sayfa oturuma ve görsele dokunamaz.** Token yalnız güvenilen origin'lerden kabul edilir (`shared/origins.js` + Ayarlar), görsel yalnız güvenilen origin'deki AYNI hesabın frame'ine yazılır, `livechat:apiBase` yalnız güvenilen origin'den okunur. Göndericinin origin'i mesajdan değil tarayıcıdan (`sender`) alınır. Eski sürümde herhangi bir site sahte token yazarak "sohbette onayla" görselini kendine çekebiliyordu (8 Ara 2026, uçtan uca testte yeniden üretildi). | ✅ | `test/auth.test.js` (`senderOrigin`, origin listesi); uçtan uca senaryo `docs/DOKUMANTASYON.md` §3.2 |
| E3 | **Görüntü kalitesi korunur:** yakalamadan gönderime kadar KAYIPSIZ PNG; kırpma tam piksele oturur (yeniden örnekleme yok). Görsel arka plandan editöre IndexedDB ile taşınır — `storage.session` (10 MB) tam sayfayı JPEG'e zorluyordu. | ✅ | `test/crop-math.test.js` |
| E4 | **Firefox kimliği ve güncelleme adresi sabit:** `livechat-screenshot@cyp.world` + `raw.githubusercontent.com/betcypsolutions/browser-extension/main/updates.json`. Değişirse kurulu her uzantı güncellemeyi kaybeder. `updates.json` ve `install.html` kökte kalır (public adres). | ✅ | `test/manifest.test.js` |
| E5 | **Yeni chat sekmesi açılmaz:** gönderim/teslim yalnız açık sekmeleri kullanır (gömülü kullanıcıyı panel login'ine atıyordu). | ✅ | — (handoff.js yorumu) |
| E6 | **Eklenti hesapsız da tam bir araçtır:** yakala → işaretle → İndir/Kopyala oturum OLMADAN çalışır; işaretleme ekranında her zaman görünür, oturum yoksa ana eylem (Enter) İndir'dir. Gönderme bir seçenek, zorunluluk değil. Kanal listesi hatası overlay değil satır içi. | ✅ | uçtan uca: oturumsuz Enter → dosya indi (8 Ara 2026) |
| E7 | **Sunucudan/sayfadan gelen metin HTML olarak basılmaz** (hata mesajı, kanal adı). Biçimli sabit metinler `editor.html` `<template>`'lerinde. | ✅ | `npm run lint` (UNSAFE_VAR_ASSIGNMENT çıkmamalı) |
| E8 | **`src/` = paket.** Pakete giren her dosya `src/` altında, başka hiçbir şey; manifest tek. | ✅ | `test/manifest.test.js` (yollar mevcut) |
