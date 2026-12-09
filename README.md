# Ulak Ekran Görüntüsü Uzantısı

Herhangi bir sekmede/sayfada **ikon** veya **klavye kısayolu** ile ekran görüntüsü alır,
**kırpar** ve chat hesabınla seçtiğin bir kanala/DM'e gönderir. Chrome/Edge ve Firefox.

> Gönderim, chat web uygulamasında giriş yaptığın **kendi JWT** token'ınla yapılır.
> Uzantıda **hiçbir gizli anahtar yoktur** (MESSAGING_SSO_SECRET vb. ASLA bulunmaz).

## Nasıl çalışır
1. Bir sekmede `Alt+Shift+S`, araç çubuğundaki ikon, **veya sayfada sağ-tık → "Ekran görüntüsü al ve sohbete gönder"**.
2. Sayfa üstünde overlay açılır → **alanı sürükleyerek seç** (tıklarsan görünen ekranın tamamı).
3. **İşaretleme** ekranı: kalem / ok / dikdörtgen / **blur** (hassas veriyi gizle) → Devam.
4. Mod seç: **✏️ Sohbette onayla** (görsel panelin yazma kutusuna düşer, kullanıcı orada gönderir) veya **⚡ Direkt gönder** (anında). Çoklu seç (⊕) → birden fazla sohbete anında.
5. **Direkt:** mesaj web uygulamasında **canlı** görünür (`POST /api/channels/:id/messages` + gateway broadcast). **Onayla:** uzantı, panel sekmesinde `localStorage['ulak:pendingShot']`'a yazıp `ulak:pendingShot` event'i tetikler; panel (`channels.component` → `SharedMediaService`) ilgili sohbeti açıp dosyayı+notu composer'a **pending** olarak düşürür (gönderme kullanıcıya kalır). → **Onayla modu için panel (frontend) bu sürümle yeniden derlenip deploy edilmeli.**

**Güvenlik:** oturum yalnız güvenilen panel adreslerinden okunur ve görsel yalnız onlara teslim edilir (Ayarlar → Ek adresler ile genişletilir).

**API adresi otomatik:** Options boşsa, hangi panelde girişliysen (lokal `4200` → `3010`, prod `chat-panel.cypplus.com` → `chat-panel-api.cypplus.com`) o ortam otomatik seçilir. Token o panelden okunur (origin bazlı → lokal/prod karışmaz). Özel kurulumda Options'tan elle adres verilebilir.

## Kurulum (geliştirici modu)

Build adımı yok — **`src/` klasörü doğrudan yüklenir**, iki tarayıcı için tek manifest.

### Chrome / Edge / Brave (121+)
1. `chrome://extensions` → **Developer mode** açık.
2. **Load unpacked** → `src/` klasörünü seç.
3. (İsteğe bağlı) `chrome://extensions/shortcuts` → kısayolu doğrula/değiştir.

### Firefox (128+)
1. `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on**.
2. `src/manifest.json` dosyasını seç.

Kaynağı düzenledikten sonra tarayıcıda **Reload** yeter.

```bash
npm test          # sözleşme / manifest / oturum / kırpma testleri (bağımlılık yok)
npm run lint      # Mozilla web-ext lint
```

Mimari ve klasör yapısı: [`docs/DOKUMANTASYON.md`](docs/DOKUMANTASYON.md) §3.

## Kalıcı kurulum & paketleme

Paket = `src/` klasörü (tek manifest, Chrome ve Firefox ortak).

```bash
npm run build      # dist/ altına zip (Chrome "Load unpacked" yerine zip / Web Store için)
```

### Chrome / Edge
- **Load unpacked kalıcıdır** (yeniden başlatmada kalır) — `src/` klasörünü seç.
- Yaymak için: release'teki `ulak-chrome.zip`, **Chrome Web Store** (unlisted) ya da kurumsal **policy**.

### Firefox (kalıcı = imzalı .xpi şart)
Firefox imzasız eklentiyi kalıcı yüklemez. İmzayı (AMO **unlisted**, ücretsiz, mağazada listelenmez)
yayın komutu yapar; imzalı `.xpi` → `about:addons` → dişli → "Install Add-on From File".
Alternatif: Firefox **ESR/Developer Edition** + `xpinstall.signatures.required=false`.

## Sürüm çıkarma — `npm run release`

```bash
gh auth login                                   # bir kez
export AMO_JWT_ISSUER="user:..." AMO_JWT_SECRET="..."   # addons.mozilla.org → Manage API Keys
npm run release -- --dry-run                    # yalnız kontrol: neyin eksik olduğunu listeler
npm run release                                 # patch (1.0.14 → 1.0.15); minor | major | 1.4.2
```

**Önce Firefox'ta elle dene** (e2e yalnız Chrome'da; Firefox oto-güncellenir, AMO imzası geri alınmaz) — adımlar: `docs/DOKUMANTASYON.md` §6.

Sıra (`scripts/release.mjs`):
1. **Ön kontrol** — `main` dalı, temiz ağaç, `origin`'le güncel, etiket boş, `gh` oturumu, AMO anahtarı;
   sonra `npm run check` (test + lint). Biri tutmazsa **hiçbir şey değişmeden** durur.
2. `src/manifest.json` sürümü yazılır → AMO'da imzalanır (düşerse sürüm geri alınır).
3. `publish/` → `ulak-ekran-goruntusu-X.Y.Z.xpi`, sabit adlı `ulak-ekran-goruntusu.xpi` + `ulak-chrome.zip`.
4. `updates.json` yazılır; **yalnız** manifest + `updates.json` commit edilir, `vX.Y.Z` etiketi itilir.
5. GitHub release + dosyalar → **en son** `main` itilir: `updates.json` ancak dosyalar yayındayken canlıya çıkar.

Depo/dal/eklenti kimliği ayrıca ayarlanmaz — `src/manifest.json` → `gecko.update_url` ve `gecko.id`'den okunur.
AMO aynı sürümü iki kez imzalamaz: imzadan sonra bir adım düşerse betik kaldığı yerden devam komutunu yazar.

## Oto-güncelleme (GitHub Releases)
`gecko.update_url` imzalı `.xpi`'ye gömülüdür ve **sabittir** (KONTRATLAR E4):
`updates.json` repo `main`'inden (raw), `.xpi` Release asset'i olarak servis edilir. Firefox
`updates.json`'ı periyodik kontrol eder → yeni sürümü kendisi kurar. Repo **public** olmalı.
`install.html` `releases/latest/download/` altındaki sabit adları bekler — asset adlarını değiştirme.

## Gereksinimler
- Chat backend (agent-api) erişilebilir olmalı (lokal: `localhost:3010`).
- Chat panelinde giriş yapmış ol (token oradan okunur).
- Rolün `admin` / `agent` / `casiyer` olmalı (kanal mesajı gönderme yetkisi).

## Yakalama modları
- **Bölge** (varsayılan): `Alt+Shift+S` / ikon / sağ-tık → sayfada alan seç.
- **Tam sayfa (scroll)**: `Alt+Shift+E` / sağ-tık "Tam sayfa yakala…" → sayfa kaydırılıp parça parça yakalanır, tek uzun görselde birleştirilir.

## Sınırlar
- **Tam sayfa:** sabit/yapışkan (fixed/sticky) başlıklar her dilimde tekrar görünebilir; çok uzun sayfalar ~16000px'de kırpılır (görüntü kayıpsız PNG); oran sınırı nedeniyle birkaç saniye sürer.
- `chrome://`, `about:`, eklenti-mağaza sayfaları yakalanamaz (tarayıcı engeli).
- Kırpma yalnız **fotoğraf** içindir; video/ekran-kaydı bu uzantının kapsamında değil
  (app-içi ekran kaydı özelliği ayrı).

## Dosyalar
| Yol | Görev |
|---|---|
| `src/` | Pakete giren her şey (yüklenen/imzalanan klasör) — ayrıntı: `docs/DOKUMANTASYON.md` §3.1 |
| `test/` | `node --test` kilitleri |
| `scripts/` | Yayın araçları |
| `docs/` | Dokümantasyon + kullanım kılavuzu |
| `install.html`, `updates.json` | Kökte kalır: public adresleri var (GitHub Pages, Firefox `update_url`) |
