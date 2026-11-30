# PerPompa

Arduino Pro Mini ile çalışan peristaltik pompa için yazılım, Türkçe kullanıcı kılavuzu ve Remote Pins/RNG devre notları.

## Zorunlu revizyon kontrolü

**28 Kasım 2026 kullanıcı onaylı POL-02:** Aktif **geliştirme hedefi v1.07 (I²C LCD)**. v1.06 **başlangıç `aa40a04f5563f0be61523bcac6c2e8daca1d5cce` dosya/blob durumuyla bütünüyle dondurulmuştur** (belgeler dahil değiştirilemez); v1.05 korunmuş referans, v1.04 kilitli arşivdir. v1.07 ilk firmware içeriği v1.06 ile aynıdır; yeni firmware işlevi veya yeni test PASS yoktur. `PHYSICAL_NOT_RUN`, G01–G10 `NOT_RUN`, `RELEASE_BLOCKED` korunur. Eski POL-01 v1.06 aktif hedef tanımı yalnız tarihsel kayıttır.

**Repo disiplini:** yalnız `main`; yeni branch yok; GitHub Actions/workflow oluşturma, çalıştırma veya yeniden başlatma kesinlikle yasak. STOP/EEPROM/reset kabul planı: [v1.07 kabul hazırlığı](firmware/Peristaltic_Pump_Software_v1.07/ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md). Bu plan fiziksel test PASS değildir.

Her oturumda önce [AGENTS.md](AGENTS.md), [kilitli v1.05 güvenlik manifestosu ve POL-02 eki](firmware/Peristaltic_Pump_Software_v1.05/REVISION_MANIFEST.md), [aktif v1.07 README](firmware/Peristaltic_Pump_Software_v1.07/README.md) ve [V107_TASKS](firmware/Peristaltic_Pump_Software_v1.07/V107_TASKS.md) okunur. v1.06 [donmuş README](firmware/Peristaltic_Pump_Software_v1.06/README.md)/[V106_TASKS](firmware/Peristaltic_Pump_Software_v1.06/V106_TASKS.md) ile v1.05 [NEXT_TASK](firmware/Peristaltic_Pump_Software_v1.05/NEXT_TASK.md)/[TEST_MATRIX](firmware/Peristaltic_Pump_Software_v1.05/TEST_MATRIX.md) geçmiş kayıtları değişmeden korunur. Canlı `main` HEAD, v1.07/v1.06/v1.05 kaynak blobları ve v1.06 başlangıç dosya ağacı doğrulanmadan işlem yapılmaz.

## Sürüm politikası

- **v1.04:** Arşiv; kaynak değiştirilemez.
- **v1.05:** Güncel blob'u `b737292fdf33eec5aa62dac662d698f0dc705c01` olan korunmuş referans. İlk başlangıçta v1.04'ten kopyalanmıştı; **şimdiki v1.05 kaynağı v1.04 ile bit-bit aynı değildir**.
- **v1.06:** [Dondurulmuş kaynak](firmware/Peristaltic_Pump_Software_v1.06/Peristaltic_Pump_Software_v1.06.ino), I²C PCF8574 LCD ve LCD init fail-closed; blob `957f963c1d4f59a04f18a896e9f6c92890061a49`. Başlangıç `aa40a04...` içindeki 29 dosya/blob korunur; burada artık hiçbir dosya değişmez.
- **v1.07:** [Aktif geliştirme kaynağı](firmware/Peristaltic_Pump_Software_v1.07/Peristaltic_Pump_Software_v1.07.ino), ilk içerik v1.06 ile birebir aynı Git blob `957f963c1d4f59a04f18a896e9f6c92890061a49`. Fark yalnız klasör/sketch adıdır; yeni AVR/ürün kabulü değildir.

## Dosyalar

| Dosya | İçerik |
|---|---|
| [Aktif geliştirme yazılımı v1.07](firmware/Peristaltic_Pump_Software_v1.07/Peristaltic_Pump_Software_v1.07.ino) | v1.06 ile bit-bit aynı kaynak; eski tarihsel AVR/native delilleri, **yeni test yok** |
| [Dondurulmuş v1.06](firmware/Peristaltic_Pump_Software_v1.06/Peristaltic_Pump_Software_v1.06.ino) | 28 Kasım başlangıç 29 dosya ve Git blob referansı |
| [Korunmuş referans v1.05](firmware/Peristaltic_Pump_Software_v1.05/Peristaltic_Pump_Software_v1.05.ino) | Önceki geliştirme ve güvenlik test geçmişi |
| [v1.07 README / görev](firmware/Peristaltic_Pump_Software_v1.07/README.md) | Geçerli geliştirme hedefi ve [V107_TASKS](firmware/Peristaltic_Pump_Software_v1.07/V107_TASKS.md) |
| [v1.06 README](firmware/Peristaltic_Pump_Software_v1.06/README.md) | Dondurulmuş tarihsel durum; eski 'aktif' ifadeleri POL-02 ile aşılmıştır |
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

1. Aktif [v1.07 `.ino`](firmware/Peristaltic_Pump_Software_v1.07/Peristaltic_Pump_Software_v1.07.ino) dosyasını kendi klasöründeki altı header ile açın; donmuş v1.06, v1.05 ve v1.04 dosyalarını değiştirmeyin.
2. Kartın gerçek Pro Mini 5 V/16 MHz veya 3,3 V/8 MHz varyantını ve bağlı A4988/DRV8825 sürücüyü ayrı doğrulayın; menü yazılımı fiziksel saat/mikro-adımı değiştirmez.
3. v1.07'nin devraldığı I²C LCD için `Wire` ve `hd44780_I2Cexp`, ayrıca `ClickEncoder`, `TimerOne` ve `EEPROM` bağımlılıkları gerekir; SDA=A4, SCL=A5, eski D8–D13 paralel LCD değil.
4. Tarihsel AVR derleme PASS kartı çalıştırma/ürün yükleme onayı değildir. Fiziksel güvenlik kapıları `NOT_RUN`, ürün `RELEASE_BLOCKED`.

## Sürüm durumu

**SOFT-49 QA-only (30 Kasım 2026):** Resmî 8/16 MHz AVR firmware FLASH SHA256 (`369f16b9…` / `477c4fe4…`) ve aynı mutlak build yolunda simavr archive SHA256 `62b13a…` yeniden eşleşti. SHA-kilitli eski SOFT34/47 fixture byte'larını değiştirmeyen `v107-avr-soft49-epoch-timeline.h` / `v107-avr-soft49-epoch-timeline-gate.cjs` ile 8 gerçek AVR izinde **15.263.084** `avr_run` adımı, **65.376** `menu[10] != remote_mode_seen` örneği ve gerçek `handle_remote_input` karşılaştırma PC'sinde **20.244** ziyaret ölçüldü. Ancak karşılaştırma noktasında fark **0**, satır 800 `IN SREG/CLI` **0**: bu fixture'da operatör-epoch atomik yolu **NOT_RUN**. Mode byte'ın 10 gözlenen değişimi yalnız başlangıç `__do_copy_data` `PC=0x025a→0x025c`, `2 cycle`, `SREG.I=0` zamanındadır; firmware epoch değişimi değildir. SOFT48'in 18 sentetik müdahalesinden sonra, gerçek encoder değişiminden sonraki guard-PC'ye bağlanan yeni QA karşıtı da **RED/NOT_RUN** verdi; bu RED firmware kusuru kanıtı değildir. Satır 336'da önceki 2 sağdan-sansürlü olayın **ikisi de fixture bitişi**, çakışan atomik giriş **0**; gerçek OUT SREG görülmediği için **REVIEW** sürer. Yeni zaman çizelgesi sınıflandırıcı mutantları **3/3 expected RED**; taze native **304/304**, mutant **76/76**, EEPROM host **128/128 MODEL_PASS**. Tarihsel AVR586/586 ve SREG144/144 bu tur yeniden koşulmadı. Gerçek motor STOP, PLC/D5 EMI, SDA/SCL, USART iki RXB+shift/DOR/FE/UPE, EEPROM power-cut/brownout, tüm-yollar ISR stack ve G01–G10 **NOT_RUN/REVIEW**; P0-04 **17 REVIEW +31 SERVICE_HOLD**, **RELEASE_BLOCKED**. Aktif firmware `.ino` değişmedi.

**SOFT-48 QA-only (30 Kasım 2026):** Geçici çalışma ortamı yeniden kurularak resmî Arduino CLI 1.6.0, AVR core 1.8.8, AVR-GCC 7.3.0-atmel3.6.1-arduino7, hd44780 1.3.2, TimerOne 1.1.1 ve ClickEncoder kaynak SHA'ları doğrulandı. Taze 8/16 MHz compile **2/2 PASS**, beklenen FLASH SHA256 **369f16b9…/477c4fe4…**; native **304/304 PASS**, mutant **76/76 yakalandı**, EEPROM host **128/128 MODEL_PASS**. Orijinal SOFT47 gerçek AVR fixture **8/8 iz ve 4/4 negatif** ile yeniden aynı sayıları verdi (atomik satır 336: 20250/20248 +2 sansürlü REVIEW; 800: 0 NOT_RUN; 817: 16050; 841: 4194). SOFT48'in gerçek D2/D3/D4 mod değişikliği sonrasında sentetik RAM epoch bozma karşıtı **18 kez enjekte edildi**, ancak 800 PC yine **0**: ilk ve ikinci karşıt koşuları beklenen **RED/NOT_RUN**, gerçek yol kabulü yok. Aynı kaynak commit'inden eski kesin derleme yolunda yeniden üretilen simavr arşivi SHA256 **62b13a…** ile eşleşti; yeni arşiv/FLASH pin kapısı **4/4 PASS ve 4/4 expected-RED mutant**. Bu araç/fixture kanıtı fiziksel STOP, USART DOR/FE/UPE, EEPROM güç kesme veya tüm ISR/SREG yolları kabulü değildir. v1.06/v1.05/v1.04 kilitleri, P0-04 **17 REVIEW +31 SERVICE_HOLD**, G01–G10 **NOT_RUN**, **RELEASE_BLOCKED** korunur. SOFT44 AVR586/586 ve SOFT42 SREG144/144 bu tur yeniden koşulmadı.

**SOFT-47 taze host regresyonu:** native 8/16 MHz × O0/O2 **304/304 PASS**, negatif mutant **76/76 yakalandı**, EEPROM host **128/128 MODEL_PASS** (gerçek power-cut değildir). SOFT44 tarihsel AVR586/586 ve SOFT42 SREG144/144 bu tur yeniden koşulmuş sayılmaz.

**SOFT-47 QA-only (30 Kasım 2026):** SHA-kilitli gerçek 8/16 MHz AVR firmware SOFT34 LCD/TWI/encoder/D5 fixture üzerinde disposable `v107-avr-soft47-atomic-overlay.h` ve `v107-avr-soft47-atomic-path-gate.cjs` ile atomik kaynak yolları izlenmiştir. 8 fixture izinde sırasıyla satır 336: **20250 giriş/20248 doğrulanmış restore, 2 sansürlü REVIEW**; satır 800: **0 ziyaret NOT_RUN**; satır 817: **16050 restore OBSERVED**; satır 841: **4194 restore OBSERVED**. İz sınıflandırıcısının bozuk callback/restore/bad/kayıp kayıt mutantları **4/4 expected RED**. `AVR_INT_ANY=17302`, per-vector IRQ_RUNNING `8651 giriş+8651 çıkış`; aynı `avr_run()` içinde yeniden giriş 0 gözlendi ancak görünmeyen kesme/SREG olaylarının yokluğu kanıtlanmadı. Aynı simavr kaynak commit'inden (`13d4ed3…`) farklı derleme yollarında iki arşiv SHA256 (`62b13a…` ve `f50641…`) ayrışır; tarihsel SOFT43 arşiv SHA pinini gevşetmek için gerekçe değildir. Bu, firmware bütün-yollar kesme-maskesi veya fiziksel ürün kabulü değildir. Üretim `.ino` değiştirilmedi; P0-04 **17 REVIEW+31 SERVICE_HOLD**, fiziksel G01–G10 **NOT_RUN**, **RELEASE_BLOCKED**. Geçmiş AVR586/SREG144 kanıtları bu tur otomatik olarak taze PASS sayılmaz.

**v1.07 POL-02 açılışı:** v1.06 kaynak içeriği ve altı header birebir korundu; yalnız yeni v1.07 dosya/klasör adı açıldı. Bu yeni çalışma dalı değildir, **yeni AVR/native veya fiziksel test yapılmadı**. Eski POL-01 sonrası kabul belgeleri v1.07'ye taşındı; v1.06 klasörü ilk devralma blob'larına döndü.

**Tarihsel v1.06:** v1.06 kaynağında RAM-only iki kullanılmayan satır çıkarılmıştır. [RAM-only QA kaydı](firmware/Peristaltic_Pump_Software_v1.06/RAM_20261103_AVR_SOURCE_QA.md) mevcut `957f963c...` blob'u için tarihsel AVR 8/16 MHz 2/2 PASS, tam native 8/8 (her koşuda 106/106) PASS ve 2/2 negatif mutant kanıtı içerir. Bu testler bugün yeniden çalıştırılmadı; gerçek LCD, EEPROM kesintisi, STOP, motor, bütün ISR/stack ve G01–G10 kabulü hâlâ açık. USB V2 CRC16-CCITT-FALSE kullanır; RS485/Modbus RTU yoktur.

## Kaynak ve kütüphaneler

Yazılımın başlangıç noktası [iGEM Aachen Open-Source-Peristaltic-Pump](https://github.com/iGEM-Aachen/Open-Source-Peristaltic-Pump) projesinin v1.01 dosyasıdır. Projede kullanılan encoder kütüphanesi [0xPIT/encoder](https://github.com/0xPIT/encoder), zamanlayıcı kütüphanesi [TimerOne](https://github.com/PaulStoffregen/TimerOne) projesidir. Bu depoda orijinal kaynak için yeni bir lisans beyanı eklenmemiştir.
