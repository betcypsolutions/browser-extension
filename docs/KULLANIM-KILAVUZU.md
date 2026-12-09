# 📨 Ulak Ekran Görüntüsü — Kullanım Kılavuzu

Bu uzantı, **tarayıcıda hangi sayfada olursan ol** hızlıca ekran görüntüsü almanı,
üstüne işaret koymanı/hassas yerleri gizlemeni ve **doğrudan chat sohbetine**
göndermeni sağlar. Ayrı bir program açmana gerek yok.

> Gönderim senin chat hesabınla yapılır — uzantıda şifre/anahtar tutulmaz.
> Yakalanan görüntü ve bilgiler **yalnız sen "Gönder" dediğinde** sohbete gider.

---

## 1) İlk kurulum (bir kez)

**Chrome / Edge**
1. Uzantı zaten yüklüyse bu adımı atla. Değilse: `chrome://extensions` → sağ üst **Geliştirici modu** açık → **Paketlenmemiş öğe yükle** → uzantının `src` klasörünü seç.
2. Hazır.

**Firefox**
1. `about:debugging` → **Bu Firefox** → **Geçici Eklenti Yükle** → `src/manifest.json` dosyasını seç.
2. (Kalıcı kurulum için BT ekibine danış — imzalı sürüm gerekir.)

**Hassas veriler kendiliğinden gizlenir.** Yakaladığın sayfada IBAN, kart numarası,
TC kimlik, cep telefonu, e-posta ya da şifre alanı varsa editör açılırken üstleri siyah
kutuyla örtülür; altta "🛡 N hassas alan gizlendi" yazar. Göstermek istersen: hepsi için
**Ctrl+Z**, tek biri için **Gizle (B)** aracını seçip kutuya tıkla. Elle gizlemek için de
aynı araçla sürükle. (Bulanıklaştırma yerine düz kutu: bulanık yazı geri okunabiliyor.)

**Hesabın yok mu? Sorun değil.** Uzantı tek başına bir ekran görüntüsü aracı olarak da
çalışır: yakala → işaretle/gizle → **⭳ İndir** (bilgisayara PNG) ya da **⧉ Kopyala** (panoya).
Giriş yapmamışsan ana düğme (mavi, Enter) otomatik olarak **İndir** olur. Dosya adı sayfa
başlığından ve saatten oluşur: `Odeme-48213-BetPanel_2026-12-08_14-03-07.png`.

**Sohbete göndermek için — giriş:**
- Chat uygulamasına (panel) **giriş yapmış ol**. Uzantı, gönderirken senin oturumunu oradan kullanır.
- API adresi **otomatik** seçilir; normalde Ayarlar'a dokunman gerekmez.

---

## 2) Ekran görüntüsü alma

Üç yoldan biriyle başlat:

| Yol | Ne yapar |
|-----|----------|
| **Alt + Shift + S** | Sayfada **alan seçerek** yakala |
| Araç çubuğundaki **uzantı ikonu** | Aynı: alan seçerek yakala |
| Sayfada **sağ tık → "Ekran görüntüsü al (bölge)…"** | Aynı |
| **Alt + Shift + E** | **Tam sayfayı** (kaydırarak, uçtan uca) yakala |
| Sağ tık → **"Tam sayfa yakala…"** | Aynı: tam sayfa |

> Kısayol çalışmazsa sağ-tık menüsünü kullan; ya da tarayıcının "Eklenti kısayolları" ayarından değiştir.

**Bölge seçme:** Ekran kararır, imleç artıya döner → göndermek istediğin yeri **sürükleyerek** seç.
Hiç sürüklemezsen tüm görünür alan alınır. Vazgeçmek için **Esc**.

---

## 3) İşaretleme ve gizleme

Yakaladıktan sonra düzenleme ekranı açılır. Üstteki çubukta araçlar, hemen altındaki çubukta
**seçili aracın ayarları** durur (yalnız o araca uyanlar görünür).

| Araç (kısayol) | İşlev |
|------|-------|
| Seç ve düzenle (**V**) | Bir şekle tıkla: **taşı**, köşesinden **boyutlandır** (metin, numara ve kalem dahil), rengini/kalınlığını/stilini değiştir. Üst üste binen şekillerde **aynı yere tekrar tıkla**: alttakini seçer. **[ / ]** arkaya/öne al · **Delete** sil · **Ctrl+D** çoğalt · **ok tuşları** kaydır (Shift ile 10×) · **Esc** seçimi bırak |
| Kalem (**P**) | Serbest çizim. 5 çeşit: **düz**, **fırça** (hızlı çizdiğin yer incelir), **keçeli**, **neon** (parlayan), **noktalı** |
| Fosforlu (**H**) | Yarı saydam vurgu |
| Ok (**A**) | Tek uçlu, çift uçlu ya da **eğri** ok (eğriyi ortadaki noktadan bükersin) |
| Düz çizgi (**L**) | Ok başı olmayan çizgi |
| Kutu (**R**) · Daire (**O**) | İçi boş, **yarı saydam** ya da dolu; düz ya da **kesik** çizgi; kutuda **keskin** ya da **yuvarlak** köşe |
| Metin (**T**) | Tıkla, yaz, **Enter** (vazgeç: Esc) — yazı, çizileceği yerde ve seçtiğin yazı tipi/boy/renkle yazılır. 8 yazı tipi (düz, zarif, daktilo, el yazısı, yuvarlak, başlık, süslü, samimi — menüde her biri kendi görünüşüyle), 4 boyut — ya da **köşesinden çekerek istediğin boyut**; **konturlu**, **etiket** (renkli zemin) ya da sade. **Çift tıkla: düzenle**, sürükle: taşı |
| Numaralı adım (**N**) | Tıkladıkça **1, 2, 3…** rozet bırakır |
| Gizle (**B**) | Alanı **düz kutuyla** örter — bulanık değil, geri okunamaz. Kutuya tıkla: kaldır |
| Spot ışığı (**S**) | Sürüklediğin alan net kalır, **gerisi kararır ya da bulanıklaşır**. Birden çok spot olabilir |
| Bulanıklaştır (**U**) | Sürüklediğin alanı **hafif, orta ya da güçlü** bulanıklaştırır — arka planı, dikkat dağıtan yerleri yumuşatmak için. **Hassas veri için değil:** bulanık yazı geri okunabilir, onun için **Gizle**'yi kullan |
| Büyüteç (**Z**) | Altındaki görüntüyü daire içinde **2×, 3× ya da 4×** büyütür; taşıyınca yeni yeri büyütür |

- **Renkler:** 8 hazır renk + **özel renk** (renk tekerleği).
- **Saydamlık:** kalem, ok, çizgi, kutu, daire, metin ve numarada **%100 / %70 / %40** Seçtiğin saydamlık o oturumda geçerlidir; editör her açılışta **%100** ile başlar (renk, kalınlık, yazı tipi gibi diğer ayarlar hatırlanır).
- Yeni çizdiğin şekil **seçili gelir**: köşesinden hemen büyütebilir, rengini değiştirebilirsin.
- **Fotoğrafı yakınlaştır:** **fare tekerleği** (imlecin olduğu yere), **Ctrl +** / **Ctrl −**, çubuktaki **− % +**; yüzdeye tıkla ya da **Ctrl+0**: sığdır. Tekerlek yakınlaştırdığı için **kaydırmak için Boşluk basılıyken sürükle** (ya da orta tuşla sürükle; Shift+tekerlek yana kaydırır). Çıktı görselin boyu değişmez.
- **Shift** basılıyken: kutu **kare**, daire **tam daire**, ok/çizgi **45°'lik açılar**.
- Seçtiğin araç ve ayarlar **hatırlanır**: bir sonraki ekran görüntüsünde hazır gelir.
- **Geri al** (Ctrl+Z) / **İleri al** (Ctrl+Shift+Z) her işlemi geri alır: çizme, taşıma, silme, renk değiştirme.
- Hiçbir şey çizmek zorunda değilsin → doğrudan **Sohbete gönder** ya da **İndir**.

---

## 4) Nereye göndereceğini seçme

**Devam →** dedikten sonra sohbet listesi gelir.

**Önce gönderim modunu seç** (listenin üstündeki anahtar):
- **✏️ Sohbette onayla** (varsayılan): bir sohbete tıklayınca görsel **gönderilmez**, o sohbetin **yazma kutusuna düşer**. Panel açılır, son hâlini görüp **sen "Gönder" dersin**. (Notun da kutuya yazılır.)
- **⚡ Direkt gönder:** bir sohbete tıklayınca **anında** iletilir (onay beklemez).

**Sohbet seçme:**
- **Tek sohbete:** sohbetin **üstüne tıkla** (moda göre onaya düşer ya da anında gider).
- **Birden çok sohbete:** sağ üstteki **⊕ Çoklu seç**'e bas → sohbetlere tıklayarak işaretle (**Ctrl/Shift + tık** da olur) → **"Seçilenlere gönder (N)"**. Çoklu gönderim her zaman **anında** iletilir.
- Liste dört bölümdür: **Son** (en son gönderdiklerin) · **Kişiler** (yazabileceğin herkes, şubesiyle) · **Gruplar** · **Şube hatları**. Üstteki kutudan ada, e-postaya ya da **şube adına** göre arayabilirsin.
- Bir **kişiye** tıklamak görseli **seninle o kişi arasındaki** yazışmaya gönderir; daha önce yazışmadıysanız yazışma o an açılır.
- Başkalarının birebir yazışmaları (süper admin panelde görebilir) bu listede **hiç yer almaz**: ekran görüntüsü yanlışlıkla başkasının özel yazışmasına düşmesin.

**Görsele ek olarak:**
- **Not** kutusuna yazdığın mesaj görselle birlikte gider (onayla modunda kutuya önceden yazılır).
- **Tanı bilgisi ekle** (varsayılan kapalı): açarsan sayfanın **adresi, tarayıcı bilgisi ve son hata/log kayıtları** mesaja eklenir — bir sorunu bildirirken çok işe yarar.
- **⛶ Tam ekran** (veya küçük önizlemeye tıkla) ile görseli büyütüp inceleyebilirsin.
- **⧉ Kopyala** / **⭳ İndir** ile göndermeden panoya kopyalayabilir veya bilgisayara kaydedebilirsin.

**Gönderdikten sonra:** chat paneli otomatik açılır ve gönderdiğin sohbete gider; yanlışlık olduysa oradan görüp mesajı silebilirsin.

---

## 5) İpuçları
- **Hassas veri varsa** göndermeden önce mutlaka 🌫️ **Blur** ile kapat.
- Adım adım anlatım için **① Adım** rozetlerini kullan: "1'e tıkla, sonra 2'ye…".
- Uzun bir form/sayfanın tamamını göndereceksen **Alt+Shift+E (tam sayfa)**.
- Aynı görseli birden çok ekibe atacaksan **⊕ Çoklu seç** — tek seferde hepsine gider.
- **Kısayollar (işaretleme ekranı):** `Ctrl+Z` geri · `Ctrl+Shift+Z` ileri · `V` seç · `P` kalem · `H` fosforlu · `A` ok · `L` çizgi · `R` kutu · `O` daire · `T` metin · `N` adım · `B` gizle · `S` spot ışığı · `Z` büyüteç · `Delete` sil · `Ctrl+D` çoğalt · `[` `]` arkaya/öne · `Ctrl +` `Ctrl −` `Ctrl 0` yakınlaştır/sığdır · `F` tam ekran · `M` pencereyi büyüt/küçült (her açılış normal boyutta) · `Ctrl+C` kopyala · `Ctrl+S` indir · `Enter` devam.
- **Tam ekran** önizlemede görsele tıkla → gerçek boyut (küçük yazıları kontrol etmek için); tekrar tıkla → sığdır.

---

## 6) Sık karşılaşılanlar

| Sorun | Çözüm |
|-------|-------|
| **Kısayol çalışmıyor** | Sağ-tık menüsünü kullan; ya da tarayıcı eklenti-kısayolları ayarından farklı tuş ata. |
| **"Oturum bulunamadı"** | Chat panelinde (sekmesinde) giriş yapmış ol; panel sekmesini bir kez yenile. Sohbet başka bir siteye gömülüyse o sitenin adresini **Ayarlar → Ek adresler**'e ekle. |
| **`chrome://` / `about:` sayfası yakalanmıyor** | Tarayıcı iç sayfaları yakalanamaz (güvenlik kuralı). Normal bir web sayfasında dene. |
| **DevTools / Konsol paneli görüntüye girmiyor** | Uzantı yalnız sayfa içeriğini alır; konsolu da istiyorsan işletim sistemi ekran-görüntü aracını kullan. |
| **Tam sayfada başlık tekrar ediyor / yavaş** | Sabit (fixed) başlıklar her dilimde görünebilir; çok uzun sayfalar bir noktada kesilir; işlem birkaç saniye sürer (normal). |

---

## 7) Gizlilik
- Uzantı, ekran görüntüsünü ve (açtıysan) tanı bilgisini **yalnız sen gönderince** chat sunucusuna iletir; başka hiçbir yere göndermez.
- Giriş için **kendi oturum token'ını** kullanır; uzantıda gizli anahtar saklanmaz.
- "Tanı bilgisi" kapalıyken sayfa adresi/log bilgisi **eklenmez**.
