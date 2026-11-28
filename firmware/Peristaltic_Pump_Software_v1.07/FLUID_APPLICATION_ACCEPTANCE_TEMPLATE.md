# PerPompa v1.06 — Sıvı/Uygulama Bazlı Fiziksel Doğrulama ve Kabul Kayıt Şablonu

**Belge türü:** G01/G02/G05/G06 fiziksel kabul öncesi boş kayıt formu (`TEMPLATE_ONLY`).  
**Oluşturma:** 28 Kasım 2026.  
**Başlangıç:** `NO_FLUID_QUALIFIED / PHYSICAL_NOT_RUN / G01–G10 NOT_RUN / RELEASE_BLOCKED`.  
**Aktif firmware kaynak referansı:** v1.06 I²C LCD `Peristaltic_Pump_Software_v1.06.ino` Git blob `957f963c1d4f59a04f18a896e9f6c92890061a49`. v1.05 kaynak blob `b737292fdf33eec5aa62dac662d698f0dc705c01` korunur.

Bu şablon **test planı/kanıt kayıt alanıdır**; çalışma talimatı, güvenli kurulum onayı, sertifika, firmware sıvı profil özelliği veya yapılmış test raporu değildir. **Gerçek deney yapıldığını göstermez.** Sıvı henüz seçilmedi; her farklı sıvı ve proses koşulu için bu formun ayrı kopyası ve onaylı uygulama kapsamı gerekir. Farklı sıvılar için tek cihaz/ortak hortum kullanımı varsayılmaz. Endüstriyel makine ve fiziksel proses değerlendirmesi yalnız yetkin ve yetkili kişilerce uygun güvenlik koşullarında yürütülmelidir.

## 1. Kayıt kimliği, yetki ve izlenebilirlik

| Alan | Kayıt |
|---|---|
| Kayıt ID / revizyon / tarih | BELİRLENMEDİ |
| Uygulama/makine/proses adı ve yeri | BELİRLENMEDİ |
| Sıvı/karışım kodu ve ayrı uygulama kapsamı | BELİRLENMEDİ |
| Ürün sorumlusu / risk analizi onaylayanı / ölçüm yetkilisi | ATANMADI |
| Cihaz seri no / kart ve PCB revizyonu | BELİRLENMEDİ |
| Kontrol kartı/gerilim/frekans: 5 V–16 MHz veya 3,3 V–8 MHz | FİZİKSEL DOĞRULAMA YOK |
| Sürücü/motor/mikro-adım ve gerçek bağlantı referansı | BELİRLENMEDİ |
| Firmware commit / .ino blob / derlenmiş binary hash | SHA BAĞI GEREK; yukarıdaki blob yalnız başlangıç referansı |
| LCD, USB, yerel/Remote komut kaynakları ve arayüz onayı | BELİRLENMEDİ |
| Ham kanıt dizini / cihaz kalibrasyon dosyası / bağımsız inceleme | YOK |
| Uygulama durumu | `REQUIREMENTS_REVIEW / NOT_RUN` |

Şablon kopyalandığında canlı `main` commit SHA, çalıştırılan binary SHA, ilgili 8/16 MHz donanım varyantı ve **uygulamada gerçekten kullanılan** sürüm ayrıca yazılmalıdır. Tarihsel 2026-11-03 AVR/native PASS kayıtları bu formun fiziksel ölçümleri değildir.

## 2. Sıvı ve ıslak hat nitelendirme kaydı — AC-FLD-01

| Sıvı/proses parametresi | Değer, birim, aralık ve kanıt |
|---|---|
| Sıvı adı, karışım konsantrasyonu ve üretici/parti | BELİRLENMEDİ |
| Güncel SDS/GBF revizyonu; tehlike, yanıcılık, aşındırıcılık, toksisite | BELİRLENMEDİ |
| Özel sektör/uygulama (gıda, tıbbi, patlayıcı ortam vb. varsa) | BELİRLENMEDİ |
| Sıvı sıcaklığı ve ortam koşulları | BELİRLENMEDİ |
| Viskozite ve ölçüm sıcaklığı; yoğunluk ve ölçüm sıcaklığı | BELİRLENMEDİ |
| Katı/partikül/tortu/çökelme özelliği | BELİRLENMEDİ |
| Giriş/çıkış basıncı, emiş yüksekliği ve statik sıvı seviyesi | BELİRLENMEDİ |
| Pompa hortumu: malzeme, ölçü, üretici, parti ve beklenen ömür | BELİRLENMEDİ |
| Diğer sıvı temas parçaları: bağlantı, conta, valf, tank | BELİRLENMEDİ |
| Gerçek sıvı/konsantrasyon/sıcaklık/basınç/temas süresinde malzeme uygunluğu | `REVIEW / BELGE YOK` |
| Ayrı ıslak hat mı? Aynı hat tekrar kullanılıyor mu? | KARAR YOK |
| Ortak hat uygulanırsa temizleme ve çapraz bulaşma kabul koşulları | `NOT_DEFINED / NOT_RUN` |
| Sızıntı, geri akış, sifon ve basınç tahliyesi için proses risk kararı | `G02 NOT_RUN` |
| Doğrulanan kullanılabilir koşul aralığı / yasak kullanım | BELİRLENMEDİ |

**Önkoşul:** Tehlike ve ıslak hat uyumu bilinmeyen/uyumsuz sıvı için `PASS` veya “desteklenir” kaydı girilmez. Bir sıvı/hortum kombinasyonunun kabulü başka kombinasyonlara taşınmaz. Sıvı değişimi ancak uygulanabilirlik, temizlik ve risk gerekleri ayrıca değerlendirilirse kabul edilebilir.

## 3. Mevcut dozaj hesaplarını koruma ve fiziksel performans kriterleri

**Kullanıcı kararı (`G01-CALC-LOCK`):** v1.06'da zaten bulunan dozaj hesaplama, ayar aralıkları, mevcut kalibrasyon, STEP/motor ve UI/USB/Remote davranışı **yeniden tasarlanmaz**. Bu form yalnız **hesaplanan/istenen hacim ile fiziksel verilen hacmi** uygulama şartlarında karşılaştırmak içindir. Sıvıya göre ayrı firmware hesaplama modu veya yeni parametre ekleme yetkisi vermez.

**Mevcut kaynak/arayüz izlenebilirliği:** [V106_FLUID_ACCEPTANCE_SOURCE_MAP.md](V106_FLUID_ACCEPTANCE_SOURCE_MAP.md), firmware ve USB/Remote girdilerinin bu formdaki ölçüm alanlarına **salt okunur kaynak eşlemesidir**; yeni test veya hesap değişikliği değildir.

| Önceden yetkili onay gerektiren sınır | Kaynak / değer / statü |
|---|---|
| Mevcut firmware ayarlarının referans dosyası/alanı | Kaynak eşleme BEKLENİYOR; mevcut sınırlar değiştirilmez |
| Ölçülecek mevcut doz/çalışma modları | Uygulama kapsamı BELİRLENMEDİ |
| Gerçek doz hacmi için mutlak/bağıl hata sınırı | `E_DOSE_MAX: NOT_DEFINED` |
| Tekrarlanabilirlik ve ölçüm belirsizliği üst sınırı | `U_DOSE_MAX: NOT_DEFINED` |
| STOP komutundan son STEP yükselen kenarına izinli süre | `T_STOP_MAX: NOT_DEFINED` |
| STOP sonrasında çıkışta istenmeyen ek hacim | `V_OVERRUN_MAX: NOT_DEFINED` |
| Geri akış/sifon için kabul edilebilir hacim veya yasak durumu | `V_BACKFLOW_MAX: NOT_DEFINED` |
| Kaçak, hortum ömrü ve basınç/koruma kabul kriterleri | `G02/G05/G06: NOT_DEFINED` |
| Minimum/nominal/maksimum temsil koşulları ve örnek sayısı | YETKİLİ ONAYI BEKLENİYOR |

**Ölçüm tanımları:** `V_TARGET` = mevcut firmware'e girilen komut hacmi; `V_DELIVERED` = çıkışta bağımsız olarak ölçülmüş gerçek hacim; `E_V = V_DELIVERED − V_TARGET`. `V_TARGET > 0` ise `E_% = 100 × E_V / V_TARGET` hesaplanabilir. Kütle ölçümünden hacme dönüştürme kullanılacaksa **aynı test sıcaklığında doğrulanmış yoğunluk** ve cihaz belirsizliği kayıt altına alınır; gram doğrudan mililitre kabul edilmez. `T_STOP` = STOP talebinden gözlenen son STEP yükselen kenarına kadar geçen süre; `V_OVERRUN` = STOP sonrasında çıkış yönündeki ek sıvı hacmi; ters yön akış `V_BACKFLOW` olarak ayrı kaydedilir. Motorun durması **sıvı akışının kesildiğini** kanıtlamaz.

Hiçbir sınır veya test örneklem sayısı varsayılan rakamla doldurulmaz. Kriterleri belirleyen/onaylayan yetkili ve ilgili G01/G02 risk gerekçesi kaydedilmeden `PASS` atanamaz.

## 4. Fiziksel kabul kanıt matrisi (boş)

| ID / kapı | Kaydedilecek kanıt | Geçme koşulu | Başlangıç |
|---|---|---|---|
| `AC-FLD-01 / G01-G02-G05` | Sıvı kimliği, SDS/GBF, hortum ve tüm ıslak parçaların gerçek koşula uygunluk delilleri | Onaylı uygulama ve malzeme uyumu; açıklanmamış kritik tehlike yok | `REVIEW / NOT_RUN` |
| `AC-FLD-02 / G06` | Mevcut komut hacmi ve bağımsız gerçek hacim; farklı tanımlı akış/sıcaklık/viskozite/basınç/hortum koşulları; tekrarlar ve ham veri | Önceden onaylı doz hatası, belirsizlik ve tekrar sınırları | `NOT_RUN` |
| `AC-PRO-01 / G02-G04-G06` | STOP→son STEP zaman izi ve STOP sonrası `V_OVERRUN`, `V_BACKFLOW`; sıvı ve hat koşulu eşlemesi | `T_STOP_MAX`, `V_OVERRUN_MAX` ve gerekiyorsa `V_BACKFLOW_MAX` sınırları sağlanır | `NOT_RUN` |
| `AC-PRO-02 / G02-G05-G06` | Tıkanma, kuru çalışma, adım kaybı, sızıntı/sifon riskleri; gerekli bağımsız proses korumalarının tanımlanması ve doğrulanmış kayıtları | Yetkili risk azaltma kabul kriterleri | `NOT_RUN` |
| `AC-FLD-03 / G02-G05-G06` | Sıvı değişimi gerekiyorsa çapraz bulaşma/temizleme/kalıntı; ayrı hat kararı; basınç/sızıntı kanıtı | Onaylı süreç ve temizleme/kaçak sınırları | `NOT_RUN` |
| `AC-PRO-03 / G02-G05` | PLC/Remote kontak-izolasyon, yanlış komut ve makine güvenli durum kanıtı | Ayrı yetkili makine güvenlik kabulü | `NOT_RUN` |

Ölçüm kaydı her senaryoda: test/ürün/sıvı/hortum ID, yetkili onayı, kaynak ve binary SHA, cihaz ve ölçüm cihazı/kalibrasyon ID, tarih, sıcaklık/viskozite/basınç, seçilmiş mevcut firmware ayarları, `V_TARGET`/`V_DELIVERED`, hata/belirsizlik, `T_STOP`/`V_OVERRUN`/`V_BACKFLOW` (ilgiliyse), ham zaman izi/veri bağlantısı, sapma, tekrar sayısı, risk ID ve bağımsız inceleyen. Boş veya eksik ölçüm `NOT_RUN` / `REVIEW` olarak kalır.

## 5. Her koşu için tekrar kullanılabilir boş ölçüm satırı

| Test ID | Sıvı/hortum/koşul ID | Mevcut komut değeri | Gerçek hacim ve belirsizlik | STOP zamanı/ek hacim/geri akış | Ham veri / cihaz kalibrasyonu | İnceleme |
|---|---|---|---|---|---|---|
| BELİRLENMEDİ | BELİRLENMEDİ | ÖLÇÜLMEDİ | ÖLÇÜLMEDİ | ÖLÇÜLMEDİ | YOK | `NOT_RUN` |

**Sonuç kaydı:** Onaylı gereksinim/kriter sürümü: **YOK**. Toplam gerçekleştirilen fiziksel test: **0**. Bu şablon için yeni yazılım/AVR/native testi: **0**. G01–G10: **NOT_RUN**. Ürün durumu: **RELEASE_BLOCKED**.

## 6. Korunan bağımsız güvenlik kilitleri

- Kaynak v1.06 korunur; v1.05 referans ve v1.04 arşiv değiştirilmez. Yalnız `main`, GitHub Actions kesin yasak, force-push/branch/Work/Codex yok.
- Kullanıcı reset tercihi **Seçenek 1**: güç dönüşü/reset sonrası eski doz otomatik sürmez; yeni geçerli START gereklidir. Bu tercih makine çapında yeniden başlatma emniyeti `G04 PASS` değildir.
- EEPROM P0-04: **17/48 REVIEW**, **31/48 SERVICE_HOLD**; eski güvensiz **48/48 DO_NOT_PROMOTE**. Fiziksel güç kesme/geri kazanım delili yoktur. Nominal simülasyon fiziksel EEPROM güvenliği kanıtı değildir.
- ISR bütün yollar ve gerçek stack tepe ölçümü `REVIEW / NOT_RUN`. 2026-11-03 gerçek kaynak SHA'ya bağlı AVR/native başarıları yalnız **tarihsel** kayıt; bu forma yeni test olarak taşınmaz.
- `RELEASE_BLOCKED` yalnız gerekli G01–G10 kapıları, sıvı uygulama profili ve bağımsız delil onayları sonrasında yetkili kararla değerlendirilir. Risk değerlendirmesi için [ISO 12100:2010](https://www.iso.org/standard/51528.html) yöntem referansıdır; uygunluk/sertifika iddiası değildir.

**Bu belge tamamlandı = yalnız boş form hazır. Hiçbir sıvı, hortum veya fiziksel test PASS değildir.**
