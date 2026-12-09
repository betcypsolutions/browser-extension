# Ulak Ekran Görüntüsü — Dokümantasyon

> Bu uzantının ne olduğu, nasıl çalıştığı, nasıl geliştirilip yayınlandığı ve
> dağıtıldığı. Projeye yeni bakan biri bunu okuyarak tüm resmi anlayabilir.

---

## 1. Genel Bakış

**Ne yapar:** Tarayıcıda **herhangi bir sekmede/sayfada** ekran görüntüsü alır, üstüne
işaret koyar/blur'lar ve **destek sohbetine (channels)** gönderir — kullanıcının
**kendi oturum token'ıyla** (uzantıda gizli anahtar YOKTUR).

**Neden uzantı?** Web sayfası içindeki `getDisplayMedia` başka sekmeyi yakalayamaz /
başka sekmeden tetiklenemez. Uzantı bu sınırı aşar.

**Hesapsız kullanım:** sohbet hesabı olmayan biri de kullanır — yakala, işaretle, **indir**
(PNG, sayfa başlığı + yerel saatle adlandırılır) ya da **kopyala**. Oturum yoksa editörün ana
eylemi İndir olur.

**Nerede çalışır:** Chrome, Edge (MV3 service_worker) ve Firefox (MV3 event page).

**İki kullanım senaryosu:**
1. **Standalone panel:** kullanıcı `chat-panel.cypplus.com` panelinde girişli.
2. **Gömülü (embed):** chat, başka bir sisteme (ör. `bo.cyp.zone`) iframe olarak
   gömülü; kullanıcı oraya `messaging-sso` ile girmiş.

---

## 2. Depo & Konum

- **Konum:** `live-chat/browser-extension/`
- **Repo:** `github.com/betcypsolutions/browser-extension` (**public** — oto-güncelleme
  linkleri token istemesin diye public olmalı), dal: `main`.
- **Sunucuya deploy EDİLMEZ** (tarayıcıda çalışır). Sadece dosyaları release'e yüklenir.

---

## 3. Mimari

### 3.1 Klasör yapısı — kural: `src/` = pakete giren HER ŞEY, başka hiçbir şey

```
src/                      ← tarayıcıya doğrudan yüklenir, imzalanır, zip'lenir (build adımı YOK)
  manifest.json           TEK manifest: Chrome service_worker'ı, Firefox scripts'i kullanır (MDN kalıbı)
  shared/                 ES modülleri — her yerden import edilir
    contract.js           string bağlarının TEK kaynağı (panel anahtarları, mesaj tipleri, storage)
    origins.js            güvenilen panel origin'leri + API eşlemesi
    jwt.js · browser.js · shot-store.js (görsel aktarımı, IndexedDB)
  background/             arka plan (modül)
    main.js               yalnız bağlar: ikon/kısayol/menü + mesaj yönlendirme
    capture.js            bölge / tam sayfa yakalama → editörü açar
    auth.js · auth-rules.js   oturum çözümü (token + API), izinli origin kontrolü
    chat-api.js           backend çağrıları (kanal + kişi listesi, kendi DM'ini aç, yükle + gönder)
    handoff.js            panele teslim ("sohbette onayla"), sohbeti açma
    state.js · notify.js
  content/                içerik scriptleri (modül OLAMAZ — kendi kendine yeterli)
    token-relay.js        panel frame'inden token'ı arka plana iletir
    collector.js          MAIN dünya: console/hata/ağ tamponu ("Tanı bilgisi")
  editor/                 yakala sonrası kendi penceresinde açılan editör
    editor.html · main.js (giriş, kısayollar) · ui.js · state.js
    crop.js · crop-math.js · lightbox.js · output.js · diag.js · window-fit.js
    css/                  base · header · stage · annotate · picker · overlay (ekran ekran)
    fonts/                editörün yazı tipleri (woff2, latin + latin-ext, OFL.txt): her makinede
                          aynı görünsün diye eklentinin içinde; fonts.css ↔ shapes.js FONTS
    annotate/             işaretleme: annotate.js (araç + fare + seçim) · options.js (alt çubuk
                          ayarları, FOR tablosu, hatırlama) · view-zoom.js (fotoğrafı
                          yakınlaştırma; yalnız görünüm) · shapes.js (her şeklin
                          çizimi + yakalanması — yeni şekil tipi buraya) · history.js
                          (geri/ileri al) · text-input.js
    picker/               sohbete gönder: picker.js (ekran) · channels.js (sohbet verisi)
                          · send.js (gönderim)
  options/                ayarlar (API adresi + ek güvenilen panel adresleri)
  icons/
test/                     node --test (bağımlılık yok) — sözleşme, manifest, oturum, kırpma kilitleri
scripts/                  yayın araçları
docs/                     bu belge + kullanım kılavuzu
install.html · updates.json · README.md   ← KÖKTE KALIR: public adresleri var (Pages, update_url)
```

**Neden böyle:** eskiden "pakete ne girer" listesi üç scriptte ayrı ayrı tutuluyordu ve
iki manifest elle eşitleniyordu. Klasör = paket olunca liste ayrışamaz.

### 3.2 İzinler ve güvenilen origin'ler
- `permissions`: `activeTab, scripting, storage, notifications, tabs, contextMenus`
- `host_permissions`: **`<all_urls>`** — gömülü sohbet iframe'inden token okumak için şart.
- `content_scripts`: `content/token-relay.js` + `content/collector.js`, ikisi de `<all_urls>`.
- **Güvenilen origin listesi** (`shared/origins.js` + Ayarlar → "Ek adresler"): token YALNIZ
  bunlardan kabul edilir, görsel YALNIZ bunlara teslim edilir, `livechat:apiBase` YALNIZ
  bunlardan okunur. Mesajı gönderen frame'in origin'i mesajdan değil **tarayıcıdan**
  (`sender.origin`/`sender.url`) alınır.
  > Önceden token'ı olan her sayfa panel sayılıyordu: herhangi bir site sahte token + tahmin
  > edilen kullanıcı id'si yazıp "sohbette onayla" görselini kendine çekebiliyordu
  > (uçtan uca testte eski sürümde yeniden üretildi, yenisinde kapalı).

### 3.3 Backend bağımlılığı (livechat-backend, agent-api — yayında)
- **REST ucu:** `POST /api/channels/:id/messages` (`channels.controller.sendMessageRest`)
  — mesaj göndermek eskiden socket-only'di; uzantı düz fetch kullansın diye eklendi.
  Gönderir + `ChannelsGateway.broadcastNewMessage` ile **canlı yayına verir**.
- **CORS (main.ts):** `enableCors` origin fonksiyonu `moz-extension://` / `chrome-extension://`
  origin'lerine de izin verir (Firefox background fetch CORS'a takılmasın). Uçlar yine JWT ister.
- **Upload:** `POST /api/upload/file` (sadece `AuthGuard('jwt')`, rol istemez).

---

## 4. Çalışma Akışları

### 4.1 Token nasıl bulunur
1. `content/token-relay.js` her frame'de çalışır; `livechat:token` varsa (localStorage ve
   sessionStorage'dan exp'i geç olan) `{type:TOKEN, token, user, apiBase}` yollar.
2. Arka plan gönderen origin'i tarayıcıdan alır, **izinli değilse yok sayar**, origin-bazlı
   önbelleğe (`authByOrigin`, `storage.session`) yazar.
3. Her istekte izinli sekmelerin tüm frame'leri canlı da okunur (`auth.js readLiveAuth`).
   Önbellek kuralı tek: **aynı sekmeden gelen yeni kayıt kazanır, farklı sekmeden gelende
   exp'i geç olan** (`auth-rules.js pickEntry`, testli). Kapanan sekmenin kaydı atılır.
4. **API adresi:** panelin bildirdiği `livechat:apiBase` > bilinen eşleme > aynı origin >
   varsayılan. Ayarlarda API elle girilmişse o kullanılır.
5. **Tüm API çağrıları arka planda** (Firefox'ta uzantı sayfalarından fetch CORS'a takılır).

### 4.2 Yakala → işaretle → gönder
1. Tetikleme: **Alt+Shift+S** (bölge) · **Alt+Shift+E** (tam sayfa) · ikon · sağ-tık menüsü.
2. Bölge = sayfada sürükle-seç (tıklama = görünen ekranın tamamı). Tam sayfa = kaydır-yakala-birleştir
   (≤16000 CSS px ve tuval sınırı için ≤32000 cihaz px).
   **Kalite:** görüntü her aşamada KAYIPSIZ PNG. Arka plandan editöre IndexedDB ile taşınır
   (`storage.session`'ın 10 MB kotası tam sayfayı JPEG'e zorluyordu). Kırpma tam piksele
   oturtulur (`crop-math.js`) → bire bir kopya, yeniden örnekleme bulanıklığı yok.
3. Editör penceresi (`editor/editor.html`; normal boyutta açılır; ekrana yaymak kullanıcının seçimi: başlıktaki düğme ya da M; boyut HATIRLANMAZ, her açılış normal — `editor/window-fit.js`): **işaretleme** (kalem/fosforlu/ok/dikdörtgen/daire/**metin
   "T"**/numaralı adım/**blur**) + renk + kalınlık + undo/redo. **Tam ekran** (gerçek tam ekran — Fullscreen API; görsele tıkla = 1:1 boyut) / **Kopyala** / **İndir**.
   Kısayollar: Ctrl+Z / Ctrl+Shift+Z · araç harfleri (P H A R O T N B) · F tam ekran ·
   Ctrl+C kopyala · Ctrl+S indir · Enter devam.
4. **Sohbet seç:**
   - Liste **checkbox'sız**; sağ üstte **⊕ Çoklu seç**.
   - Mod: **✏️ Sohbette onayla** (varsayılan, tekli) / **⚡ Direkt gönder** — son seçim hatırlanır. Çoklu hep direkt.
   - Bölümler: **Son · Kişiler · Gruplar · Şube hatları** (`picker/channels.js buildTargets`).

### 4.2b Gönderim hedefleri (KONTRATLAR E10)
`LIST_CHANNELS` = `GET /api/channels` + `GET /api/users` (paralel; kişi listesi alınamazsa `[]`).
- **DM yalnız üyesi olduğum** (`sendableChannels`): sunucu super_admin'e gözetim için BÜTÜN DM'leri
  döndürür; eklenti onları hedef yapmaz. Kim olduğum bilinmiyorsa hiç DM ve kişi yok.
- **Kişi** seçilince hedef **kendi DM'im**: varsa o kanal, yoksa `OPEN_DM` → `POST /api/channels/dm
  {otherUserId}` (sunucuda idempotent) → dönen kanal. Ben ve pasif kullanıcılar listede yok.
- Gözlemci olunan **gruplar ve şube hatları** listede kalır (kullanıcı kararı, 8 Ara 2026).
- **Tek uçuş:** yazışma açılırken ikinci tık yok sayılır (iki DM / iki gönderim olmasın).

### 4.3 Direkt gönder
`SEND_SHOT` → `POST /api/upload/file` → her kanala `POST /api/channels/:id/messages`
(`clientSentAt`). Sonra **`openEmbedWidget()`** çağrılır.

### 4.4 Sohbette onayla (handoff)
Uzantı GÖNDERMEZ. `STAGE_SHOT` → `stageToComposer()`:
- `ulak:pendingShot` (`{dataUrl,fileName,channelId,caption,ts}`) **gömülü panel iframe'ine**
  `executeScript({allFrames:true})` ile yazılır — yalnız **izinli origin'deki** ve kanal listesinin
  alındığı **aynı hesabın** frame'ine — + `window` event `ulak:pendingShot` tetiklenir.
- Aday sekmeler: `captureTabId` (ekran görüntüsünün alındığı sekme) + **`panelTabId`**
  (gömülü chat'in bulunduğu sekme — token-relay.js'den, `storage.session` yedekli)
  → başka sayfadan bile açık bo.cyp.zone sekmesine düşer.
- Panel (`channels.component.consumeExtensionShot`) bunu okuyup `SharedMediaService` ile
  görseli+notu composer'a **pending** düşürür; göndermeyi kullanıcı yapar.

### 4.5 Gönderim sonrası widget oto-açılış
`openEmbedWidget(tabId)` host sayfasındaki **`LiveChatMessaging.open()`'ı MAIN dünyada**
çağırır → gömülü mesajlaşma widget'ı otomatik açılır, kullanıcı sohbeti görür.

> **Önemli:** `openSentChat()` artık YENİ panel sekmesi AÇMAZ (gömülü kullanıcıda
> login'e atıyordu) — yalnız zaten açık standalone paneli odaklar.

---

## 5. Geliştirme / Yerel Test

Build adımı yok: `src/` klasörü doğrudan yüklenir.

```bash
# Chrome/Edge: chrome://extensions → Geliştirici modu → Paketlenmemiş öğe yükle → src/
# Firefox:     about:debugging → Bu Firefox → Geçici Eklenti Yükle → src/manifest.json
# Değişiklikten sonra: uzantı sayfasında Reload (⟳).

npm test            # sözleşme, manifest, oturum kuralları, kırpma — bağımlılık yok
npm run lint        # Mozilla web-ext lint (AMO'nun imzadan önce yaptığı denetim)
npm run start:firefox   # temiz profille Firefox açar, kaydedince yeniden yükler
```

Gereksinim: Chrome/Edge **121+**, Firefox **128+** (`world: "MAIN"` içerik scripti).

---

## 6. Yayınlama (sürüm çıkarma)

```bash
gh auth login                                            # bir kez
export AMO_JWT_ISSUER="user:..." AMO_JWT_SECRET="..."    # addons.mozilla.org → Manage API Keys
npm run release -- --dry-run     # yalnız kontrol
npm run release                  # patch | minor | major | 1.2.3
```
**Yayından önce Firefox'ta elle dene (5 dk):** e2e yalnız Chrome'da koşar; Firefox kurulumları `updates.json`
canlıya çıktığı an kendiliğinden güncellenir ve AMO imzası geri alınamaz (hata = yeni sürüm). `about:debugging` →
"Geçici eklenti yükle" → `src/manifest.json`; sırayla: yakala → kalem/yazı/yazı tipi menüsü → bulanıklaştır + gizle →
tekerlekle yakınlaştır → kişiye gönder.

`scripts/release.mjs` sırası:
1. **Ön kontrol** (hiçbir şey değişmeden): `main` dalı, temiz ağaç, `origin`'le güncel, etiket yok,
   `gh` oturumu, AMO anahtarı → `npm run check` (test + lint).
2. Sürüm `src/manifest.json`'a yazılır → AMO'da imzalanır (`web-ext sign --source-dir src --channel=unlisted`);
   imza düşerse sürüm geri alınır.
3. `publish/`: sürümlü xpi + **sabit adlı** `ulak-ekran-goruntusu.xpi` & `ulak-chrome.zip` (`install.html` bunları bekler).
4. `updates.json` yazılır; yalnız manifest + `updates.json` commit → `vX.Y.Z` etiketi itilir.
5. `gh release create` (dosyalar yüklenir) → **en son** `main` itilir.

**Neden bu sıra:** `updates.json` canlıya çıktığı an kurulu Firefox'lar o adresten indirir; dosya
henüz yoksa güncelleme düşer. Bu yüzden önce release, sonra `main`.
**İmzadan sonra hata:** AMO o sürümü tüketmiştir (yeniden imzalanamaz); betik `publish/`'deki
dosyalarla kaldığı yerden devam komutunu yazar.

**Oto-güncelleme:** `src/manifest.json` → `gecko.update_url` = `raw.githubusercontent.com/.../main/updates.json`
(SABİT, KONTRATLAR E4) · `updates.json` → Release asset xpi · Firefox periyodik kontrol eder.

---

## 7. Dağıtım (son kullanıcı kurulumu)

**Tek link:** `https://betcypsolutions.github.io/browser-extension/install.html`
(GitHub Pages — repo Settings → Pages → main/root). Sayfa tarayıcı algılar:

| Tarayıcı | Kurulum |
|---|---|
| **Firefox** | "Yükle" → tek tık (imzalı .xpi) → **oto-güncellenir** |
| **Chrome/Edge** | ".zip indir" → Geliştirici modu → Paketlenmemiş yükle (oto-güncelleme YOK) |

**Sabit linkler** (sürümle değişmez):
- Firefox: `releases/latest/download/ulak-ekran-goruntusu.xpi`
- Chrome: `releases/latest/download/ulak-chrome.zip`

### Chrome/Edge tek-tık + oto-güncelleme (önemli sınır)
Chrome/Edge, **mağaza-dışı** eklentiyi script/policy ile zorla kurmayı yalnız **yönetilen
(domain/admin) cihazda** kabul eder. Normal kullanıcı + admin yok → **mümkün değil**.
Non-admin için tek-tık + oto-güncelleme yolu = **mağaza (unlisted)**:
- **Edge Add-ons: ÜCRETSİZ**, **Chrome Web Store: ~5$** (tek seferlik). Paket = `ulak-chrome.zip`.
- Mağazasız: load-unpacked çalışır ama her sürümde elle güncelleme + "geliştirici modu" uyarısı.

---

## 8. Gömülü (embed) Entegrasyonu

Chat, `messaging-loader.js` + iframe ile başka sisteme gömülür:
```html
<script src="https://chat-panel.cypplus.com/messaging-loader.js"></script>
<script>
  LiveChatMessaging.init({
    token: '<casiyer JWT — host SUNUCUSU messaging-sso ile üretir>',
    container: '#mesaj',
    onTokenExpired: function () {          // 8h token kesintisiz yenilensin
      fetch('/api/livechat-token').then(r => r.text()).then(t => LiveChatMessaging.setToken(t));
    },
  });
</script>
```
- **Token kaynağı:** host'un SUNUCUSU `POST https://chat-panel-api.cypplus.com/api/auth/messaging-sso`'yu
  `X-Messaging-Sso-Key` ile çağırır. **`MESSAGING_SSO_SECRET` ASLA tarayıcıya inmez.**
- Üçüncü-taraf iframe → storage **partitioned**; embed token'ı **sessionStorage**'da tutulur
  (panel `localStorage`'ıyla çakışmaz).

### Panel embed-auth (livechat-frontend, `/embed/*` moduna özel)
Embed'in login sayfası + refresh cookie'si YOK → tek 401 oturumu öldürmemeli:
- `auth.interceptor.ts`: embed'de 401 → cookie-refresh/clear/login YOK.
- `token-storage.service.ts` / `session.service.ts`: embed'de `sessionStorage`; 401'de
  `/login` yerine parent'a `lc-msg-token-expired` postMessage (host taze token verir).
- `app.config.ts`: embed'de **Service Worker kaydedilmez** (partitioned'da stale shell + 504).

---

## 9. Roller

Uzantı **rol-agnostik** — rol mantığı YOK. Erişim kararı tamamen backend'de:
- `GET /api/channels` → kullanıcının görebildiği sohbetler (rol + üyelik). super_admin'e başkalarının
  DM'leri de gelir (gözetim) — eklenti bunları hedef YAPMAZ (§4.2b, E10).
- `GET /api/users` → kişi listesi (`@Roles admin, agent, casiyer`; super_admin hepsini kapsar).
- `POST /api/channels/dm` → iki kişilik DM'i bul ya da aç (idempotent).
- `POST /api/channels/:id/messages` → RolesGuard izin verir/403.

Backend'de mesajlaşmaya izinli roller: `casiyer, admin, super_admin, agent`
(`auth.service.MESSAGING_ALLOWED_ROLES` / env `MESSAGING_SSO_ALLOWED_ROLES`).
Yeni LIVECHAT rolü eklerken: (A) `user.entity.ts` enum + migration, (B) MESSAGING_ALLOWED_ROLES,
(C) `channels.controller.ts` `@Roles` listeleri. Upload + uzantı + embed kendiliğinden uyumlu.

---

## 10. Sorun Giderme / Bilinen Tuzaklar

| Belirti | Sebep / Çözüm |
|---|---|
| Chrome'da uzantı kırık (service worker yok) | `src/` klasörünü yükle (kök değil). Chrome 121 altı tek-manifest kalıbını desteklemez |
| "Oturum bulunamadı" ama panelde girişliyim | Panel adresi güvenilen listede değil → Ayarlar → Ek adresler'e ekle |
| "Bağlanamadı." | Chat oturumu açık değil → panel/embed'de girişli ol |
| Gönderince login'e atıyordu | (Çözüldü) `openSentChat` artık panel sekmesi açmıyor |
| "T" metin aracı işlevsiz | (Çözüldü) input blur'u erteleme ile düzeltildi |
| Firefox eski izinler görünüyor | Eklentiyi tamamen Kaldır + restart + yeni .xpi |
| `--release` "kırık release" | (Çözüldü) ön-kontrol: yetki yoksa sürüm artmadan durur |
| 504 Gateway Timeout | Backend/nginx tarafı (frontend değil) |
| `latest/download/...` 404 (yeni release sonrası) | GitHub CDN eski 404'ü kısa süre cache'ler → birkaç dk'da düzelir |
| `npm run release` imzada 403 "accept … Distribution Agreement" | Kod değil hesap: AMO'ya anahtarın sahibi hesapla gir → [API key sayfası](https://addons.mozilla.org/en-US/developers/addon/api/key/) → sözleşmeyi onayla → tekrar `npm run release`. **Revoke/regenerate'e basma** (eski anahtar çalışır). Script imza düşünce manifesti geri alır, yarım yayın kalmaz |
| `install.html` 404 | GitHub Pages kapalı → Settings → Pages → main / root (ya da `gh api -X POST repos/betcypsolutions/browser-extension/pages -f 'source[branch]=main' -f 'source[path]=/'`) |
| lint uyarısı `MISSING_DATA_COLLECTION_PERMISSIONS` | Açık iş: Mozilla ileride zorunlu kılacak. Görüntü sunucuya gittiği için `["none"]` yanlış beyan olabilir — kategoriler bilinçli seçilmeli. İmza bu yüzden düşerse öncelik |

---

## 11. Hızlı Komut Referansı

```bash
npm test && npm run lint           # her değişiklikten sonra
npm run test:e2e                   # gerçek Chrome'da uçtan uca (google-chrome ≥126; 4200/8796/8797/8798/3010/3999 boş)
                                   # 3010 = lokal agent-api'nin de portu: açıksa test "3010 portu dolu" der — sunucuyu kapat ya da işin bitince koştur
npm run build                      # dist/ altına src/'nin zip'i
npm run release -- --dry-run       # yayına hazır mı? (hiçbir şey değiştirmez)
npm run release                    # sürüm + imza + GitHub release + push (patch | minor | major | 1.2.3)
gh auth login                      # GitHub yetkisi (bir kez)
```

İlgili dosyalar: `DEPLOY.txt` (kişisel adım adım), `README.md` (kısa kurulum),
`docs/KULLANIM-KILAVUZU.md` (son kullanıcı).
