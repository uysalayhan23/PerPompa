# PerPompa

Arduino Pro Mini ile çalışan peristaltik pompa için yazılım, Türkçe kullanıcı kılavuzu ve Remote Pins/RNG devre notları.

## Zorunlu revizyon kontrolü

**28 Kasım 2026 kullanıcı onaylı POL-01:** Aktif **geliştirme hedefi v1.06 (I²C LCD)**, v1.05 **korunmuş referans**, v1.04 **değiştirilemez arşiv**. Bu değişim üretim onayı değildir; `PHYSICAL_NOT_RUN`, G01–G10 `NOT_RUN`, `RELEASE_BLOCKED` korunur.

**Repo disiplini:** yalnız `main`; yeni branch yok; GitHub Actions/workflow oluşturma, çalıştırma veya yeniden başlatma kesinlikle yasak. STOP/EEPROM/reset kabul planı: [v1.06 kabul hazırlığı](firmware/Peristaltic_Pump_Software_v1.06/ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md). Bu plan fiziksel test PASS değildir.

Her oturumda önce [AGENTS.md](AGENTS.md), [kilitli v1.05 güvenlik manifestosu ve POL-01 eki](firmware/Peristaltic_Pump_Software_v1.05/REVISION_MANIFEST.md), [v1.06 geliştirme/kanıt durumu](firmware/Peristaltic_Pump_Software_v1.06/README.md) ve [v1.06 görev kaydı](firmware/Peristaltic_Pump_Software_v1.06/V106_TASKS.md) okunur; v1.05 [NEXT_TASK](firmware/Peristaltic_Pump_Software_v1.05/NEXT_TASK.md) ve [TEST_MATRIX](firmware/Peristaltic_Pump_Software_v1.05/TEST_MATRIX.md) geçmiş kayıtları korunur. Canlı `main` HEAD ve iki .ino blob'u yeniden doğrulanmadan işlem yapılmaz.

## Sürüm politikası

- **v1.04:** Arşiv; kaynak değiştirilemez.
- **v1.05:** Güncel blob'u `b737292fdf33eec5aa62dac662d698f0dc705c01` olan korunmuş referans. İlk başlangıçta v1.04'ten kopyalanmıştı; **şimdiki v1.05 kaynağı v1.04 ile bit-bit aynı değildir**.
- **v1.06:** [Aktif geliştirme kaynağı](firmware/Peristaltic_Pump_Software_v1.06/Peristaltic_Pump_Software_v1.06.ino), I²C PCF8574 LCD ve LCD init fail-closed; güncel blob `957f963c1d4f59a04f18a896e9f6c92890061a49`. Bu bir çalışma hedefi, fiziksel ya da ticari kabul değildir.

## Dosyalar

| Dosya | İçerik |
|---|---|
| [Aktif geliştirme yazılımı v1.06](firmware/Peristaltic_Pump_Software_v1.06/Peristaltic_Pump_Software_v1.06.ino) | I²C LCD ve kaynak SHA'ya bağlı tarihsel AVR/native kanıtları |
| [Korunmuş referans v1.05](firmware/Peristaltic_Pump_Software_v1.05/Peristaltic_Pump_Software_v1.05.ino) | Önceki geliştirme ve güvenlik test geçmişi |
| [v1.06 README](firmware/Peristaltic_Pump_Software_v1.06/README.md) | Geçerli geliştirme hedefi, tarihsel kanıt ve fiziksel HOLD |
| [Arşivlenen v1.04](firmware/archive/Peristaltic_Pump_Software_v1.04/Peristaltic_Pump_Software_v1.04.ino) | Pompa kontrolü, Remote Pins start/stop, RNG çalışma sinyali ve iyileştirilmiş encoder/menü kullanımı |
| [v1.04 arşiv notları](firmware/archive/Peristaltic_Pump_Software_v1.04/README.md) | Değişiklikler, test edilen davranışlar ve henüz doğrulanmayan noktalar |
| [Türkçe kullanıcı kılavuzu](docs/Peristaltik_Pompa_Kullanici_Kilavuzu_v1.04.pdf) | Ürün, ilk start, menüler, çalışma modları, kalibrasyon, Remote Pins ve RNG kuru kontak anlatımı |
| [Teknik bağlantı README](docs/README_Remote_Pins_RNG_Devre.md) | D5 Remote Pins girişi, A0 RNG sinyali, iç röle sürücüsü ve PLC bağlantı notları |
| [Teknik devre şeması](docs/Remote_Pins_RNG_Devre_Semasi.pdf) | Remote Pins ve RNG bağlantılarının iki sayfalık çizimi |
| [Kılavuz kapak görseli](docs/assets/cover_no_text.png) | Yan panel yazısı kaldırılmış ürün fotoğrafı |
| [Önceki yazılımlar](firmware/archive) | v1.01–v1.04 önceki sürümleri |

## Pompanın çalışma şekli

- **Dose:** Ayarlanan miktara ulaşınca durur.
- **Pump:** Seçilen hızda, stop verilene kadar çalışır.
- **Cal.:** 30 dönüşlük kalibrasyon çevrimi yapar. Ölçülen toplam sıvı miktarı `7|Cal.` menüsüne girilir.

`Remote Pins` yalnızca start/stop komutu verir. Hangi işlemin yapılacağını `6|Mode:` seçimi ve ilgili hacim/hız ayarları belirler. **Hold** seçildiğinde kontak kapanması start, uzaktan başlatılmış çalışma sırasında açılması stop verir. **Pulse** seçildiğinde her yeni kontak kapanışı, pompa durmuşsa start, çalışıyorsa stop verir. Ayrıntılı örnekler kullanıcı kılavuzundadır.

`RNG` çalışma çıkışı, ürün içine röle eklendiğinde dışarıya **normalde açık, potansiyelsiz kuru kontak** olarak verilir. Bu kontak yazılımın motoru çalıştırma komutunu bildirir; gerçek sıvı akışını ölçmez. Röle montajı tamamlanmadan kartın A0 pini kuru kontak değildir. Elektriksel bağlantı için teknik README ve şemaya bakın.

## Yazılımı açma

1. Güncel [v1.06 `.ino`](firmware/Peristaltic_Pump_Software_v1.06/Peristaltic_Pump_Software_v1.06.ino) dosyasını kendi klasöründeki altı header ile açın; v1.05 ve v1.04 dosyalarını değiştirmeyin.
2. Kartın gerçek Pro Mini 5 V/16 MHz veya 3,3 V/8 MHz varyantını ve bağlı A4988/DRV8825 sürücüyü ayrı doğrulayın; menü yazılımı fiziksel saat/mikro-adımı değiştirmez.
3. v1.06 LCD için `Wire` ve `hd44780_I2Cexp`, ayrıca `ClickEncoder`, `TimerOne` ve `EEPROM` bağımlılıkları gerekir; SDA=A4, SCL=A5, eski D8–D13 paralel LCD değil.
4. Tarihsel AVR derleme PASS kartı çalıştırma/ürün yükleme onayı değildir. Fiziksel güvenlik kapıları `NOT_RUN`, ürün `RELEASE_BLOCKED`.

## Sürüm durumu

v1.06 kaynağında RAM-only iki kullanılmayan satır çıkarılmıştır. [RAM-only QA kaydı](firmware/Peristaltic_Pump_Software_v1.06/RAM_20261103_AVR_SOURCE_QA.md) mevcut `957f963c...` blob'u için tarihsel AVR 8/16 MHz 2/2 PASS, tam native 8/8 (her koşuda 106/106) PASS ve 2/2 negatif mutant kanıtı içerir. Bu testler bugün yeniden çalıştırılmadı; gerçek LCD, EEPROM kesintisi, STOP, motor, bütün ISR/stack ve G01–G10 kabulü hâlâ açık. USB V2 CRC16-CCITT-FALSE kullanır; RS485/Modbus RTU yoktur.

## Kaynak ve kütüphaneler

Yazılımın başlangıç noktası [iGEM Aachen Open-Source-Peristaltic-Pump](https://github.com/iGEM-Aachen/Open-Source-Peristaltic-Pump) projesinin v1.01 dosyasıdır. Projede kullanılan encoder kütüphanesi [0xPIT/encoder](https://github.com/0xPIT/encoder), zamanlayıcı kütüphanesi [TimerOne](https://github.com/PaulStoffregen/TimerOne) projesidir. Bu depoda orijinal kaynak için yeni bir lisans beyanı eklenmemiştir.
