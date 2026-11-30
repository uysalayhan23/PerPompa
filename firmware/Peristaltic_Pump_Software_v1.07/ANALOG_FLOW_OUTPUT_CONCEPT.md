# PerPompa v1.07 — Çift analog akış telemetrisi konsepti

**Durum:** `DESIGN_DRAFT / OWNER_REVIEW_REQUIRED / HARDWARE_ORACLE_REQUIRED / PHYSICAL_NOT_RUN / RELEASE_BLOCKED`
**Tarih:** 1 Aralık 2026 (Türkiye saati). **Kapsam:** Tasarım araştırması; üretim firmware'i, pin konfigürasyonu, EEPROM biçimi, elektrik bağlantısı ve fiziksel testler **değiştirilmedi**.

## 1. Amaç ve doğru ölçüm adı

PLC/veri kaydediciye aynı hesaplanan debiyi iki bağımsız endüstriyel analog telemetri kanalında vermek:

- **AO-V:** 0–10 V gerilim çıkışı.
- **AO-I:** 4–20 mA, tercihen üç telli **aktif kaynak** akım çıkışı (PLC analog girişinin aktif/pasif tipine göre yeniden seçilecek).

v1.07'de debimetre, mil enkoderi veya hacim geri beslemesi **yok**. Kalibrasyon hacmi ve adım komutuna dayanan değer **`Q_est` / `hesaplanan anlık debi`** olarak etiketlenecek; gerçek pompa çıkış debisi `Q_measured` değildir. Boru tıkanması, kuru çalışma, kayma veya hortum aşınması `Q_est` ile tespit edilemez. Analog çıkış **güvenlik geri beslemesi veya motor STOP kanıtı değildir**.

## 2. Gerçek pin ve zamanlayıcı envanteri (kaynak incelemesi)

| Kaynak | Aktif kullanım | Yeni özellikte karar |
|---|---|---|
| D2/D3/D4 | ClickEncoder button/A/B | Dokunma. |
| D5 | Remote Hold/Pulse ISR örneklemesi | Dokunma. |
| D6/D7 | Motor DIR/STEP | Dokunma. |
| A0 | RNG çalışıyor komut sinyali | Dokunma; gerçek akış sensörü değildir. |
| A4/A5 | LCD PCF8574 Wire/TWI SDA/SCL | Ortak I²C'ye yeni bağımlılık ekleme. |
| D0/D1 | 9600-baud USB/UART | Dokunma. |
| Timer1 | 1 ms encoder + D5 örnekleme | Timer1 PWM D9/D10'u analog amaçla yeniden yapılandırma. |
| D8/D9/D10/D11/D12/D13, A1/A2/A3 | Kaynakta pinMode/digitalWrite ile tahsis edilmiyor | **Aday**; kart başlığı, bootloader, SPI/ICSP, röle/kablo revizyonu fiziksel olarak teyit edilecek. |

**Kritik kısıt:** Arduino Pro Mini D11 haricinde mevcut işlevlere/Timer1'e dokunmadan iki ayrı serbest **donanım PWM** kanalı garanti edilemiyor. Arduino dijital pinleri doğrudan 10 V veya 20 mA endüstriyel analog çıkış sağlamaz. Kullanıcının "kanal başına bir boş pin" fikri **komut/enable pini** olarak değerlendirilebilir; hassas analog büyüklük mutlaka haricî dönüştürücü ve sürücüden üretilir. İki PWM + RC süzgeci ilk öneri değildir: zamanlayıcı çakışması, güç açılışı belirsizliği, ripple/hat yükü ve fail-safe doğrulaması daha zordur.

## 3. Önerilen mimari (Prototip A — tercih edilen)

1. **SPI çift 12-bit DAC: Microchip MCP4922.** D11 (MOSI), D13 (SCK), D10 (chip-select); gerekiyorsa D9 (LDAC) kullanımı. D12 (MISO) bu yazma işlemi için şart değil, ileride SPI'nin diğer aygıtları için rezerve. Ortak zamanlayıcı veya LCD'nin sınırlı TWI STOP yoluna bağımlı değil. MCP4922 iki bağımsız *alçak gerilim analog* kanal üretir; **doğrudan 0–10 V/4–20 mA değildir**.
2. **AO-V:** DAC-A → doğruluk/kararlılık açısından değerlendirilecek referans ve kazanç katı (OPA197 aday) → koruma/filtre/buffer → **0–10 V**, ayrı `AO_V+` ve `AO_COM`. 10 V'a ulaşacak pay bırakacak **kart dışı uygun analog besleme** gerekli; salt Pro Mini 5/3,3 V yeterli değil.
3. **AO-I:** DAC-B → ölçek/ofset → TI **XTR111** aday üç telli akım verici + haricî MOSFET → **4–20 mA aktif kaynak**, `AO_I+`, `AO_COM` ve ör. 24 V endüstriyel yardımcı besleme. PLC giriş tipi, izinli yük, compliance, galvanik izolasyon, aşırı gerilim/ESD, açık devre teşhisi **kart tasarımında ayrıca doğrulanacak**. İki telli loop-powered PLC gerektiriyorsa farklı verici mimarisi gerekir.
4. Bağımsız **donanımsal enable/disable ve reset default**: ör. D8 `AO_ENABLE` yalnız bir *istek* pinidir; açıkça tasarlanacak haricî pull/default OFF devresi reset, bootloader ve brownout sırasında her iki analog sürücüyü güvenli/teşhis edilebilir duruma almalıdır. İki ayrı kanal etkinleştirilecekse iki ayrı enable hattı seçilebilir; pinler kullanıcı onayı ve şema sonrası kesinleştirilecek. Güç kesildiğinde **0 mA davranışı fiziksel olarak henüz kanıtlanmadı**.

**Alternatif B:** I²C DAC, fiziksel data pini tasarrufu sağlar ama mevcut LCD/TWI, 1000 µs stuck-STOP bütçesi ve bus-hang durumlarını ortaklaştırır. **Alternatif C:** Haricî endüstriyel çift AO modülü; en az özel analog tasarım riski ama maliyet/izolasyon/arayüz bağımlılığı var. Her alternatif için PLC yükü ve güç beslemesi bilinmeden kesin BOM veya şema onayı yok.

## 4. Ölçek ve davranış — kullanıcı onayına sunulan varsayılan

`Q_FS > 0`: yapılandırılabilir, kalibrasyonla uyumlu **mL/dak tam ölçek**. Sabit fabrika değeri önermiyoruz; güvenle belirlenmesi için hortum, kalibrasyon ve kullanılacak proses aralığı gerekir. `r = clamp(Q_est / Q_FS, 0, 1)`.

- Geçerli çalışmada: `V_AO = 10 × r V`; `I_AO = 4 + 16 × r mA`.
- Normal, **geçerli STOP/idle**: `Q_est=0`, `V_AO=0 V`, `I_AO=4 mA`; akım kanalındaki 4 mA **normal sıfır**, “pompa çalışıyor” kanıtı değil.
- Hazır olmayan donanım, yanlış/boş kalibrasyon, bozuk aralık, watchdog, brownout, analog kat arızası, boot sırasında **geçersiz** durum: iki kanalı *geçerli sıfır gibi göstermemek* için donanım destekli `AO_VALID`/alarm ve sürücü inhibit tasarlanacak. **0 mA / 0 V hata durumuna adaydır**, fakat fail-safe elektriksel sonuç donanım doğrulamasına ve PLC diagnostik kabulüne kadar `REVIEW`. İleride 3,6 mA altı/21 mA üstü diagnostik aralığı ayrıca endüstri girişine göre kararlaştırılabilir; standart uyumu iddiası yok.
- Yüksek debi / range aşıldığında iki kanal 100% saturasyon, ayrıca bağımsız **range alarmı** gerekir; sessiz ölçek kaybı yok.
- Yön: tek-kutuplu analog çıkış **debi büyüklüğünü** bildirir; CW/CCW işareti bu iki çıkıştan anlaşılmaz. PLC'nin yön bilgisi ihtiyacı açık karar maddesidir.

**Yalnız ölçek örneği, onaylı Q_FS değil:** `Q_FS = 100 mL/dak` ise:

| `Q_est` (mL/dak) | AO-V | AO-I |
|---:|---:|---:|
| 0 | 0 V | 4 mA |
| 25 | 2,5 V | 8 mA |
| 50 | 5 V | 12 mA |
| 75 | 7,5 V | 16 mA |
| 100 | 10 V | 20 mA |

Örnek 12-bit DAC ideal adımı: `10/4095 ≈ 2,44 mV`, `(20−4)/4095 ≈ 3,91 µA`; **analog hassasiyet/ısıl drift/kalibrasyon/tüm sistem doğruluğu değildir**.

## 5. `Q_est` hesabı ve dinamik davranış

- Komutlanan adım frekansı ve `Cal.` menü7 hacmi kullanılabilir: 30 dönüş kalibrasyon, 200 tam-adım/dönüş, quarter-step (`STEP_MODE=4`) → ideal 800 mikro-adım/dönüş. Bir adımın üst-alt darbe gecikmesi `delay_us` olduğundan nominal `f_step ≈ 1 000 000/(2×delay_us)` adım/sn. **Gerçek GPIO darbe aralıkları, loop gecikmesi, interrupt/TWI jitter ve mekanik kayıp henüz ölçülmedi**; bu formül yalnız *komut tahminidir*.
- `Q_est (mL/dak) = f_step × (Cal_mL/30) × (60/800)`, yalnız **geçerli `hwMotorAllowed`, RNG komut durumu ve taze adım emri** koşuluyla; kaynak geçersizse `INVALID`, otomatik sıfır yerine diagnostik. `Dose`, `Pump`, `Cal.` ve `USB` ayrı senaryolar; özellikle menü8 Save ile menü9 USB aynı fiziksel operatör testi değildir.
- İlk tasarım hedefi (garanti değil): en çok **100 ms güncelleme periyodu** ve isteğe bağlı **200–500 ms görüntü amaçlı filtrasyon**. STOP/remote fail-closed/ISR overflow durumunda filtre bekletilmeden bir sonraki servis fırsatında sıfıra çekme + analog `VALID` davranışı. Yalnız yazılımsal güncelleme ile **fiziksel T_STOP_MAX** veya açılış güvenliği kanıtlanmaz.
- DAC yazımı, motor STEP yüksek/düşük yarım-periyotlarında ve Timer1/USART/TWI kritik bölgelerinde bloke olmayan, bütçelenmiş görev olmalı. `SPI.transfer` worst-case, interrupt-off ve EEPROM yazısı boyunca çıkışın tutacağı son seviye için ayrı tehlike analizi gerekir. EEPROM biçimi/politika manifestoları **taslak aşamasında değişmeyecek**.

## 6. Gelecek test kapıları — hiçbirisi bugün PASS değil

1. **Kaynak/host test-first:** 0/25/50/75/100%, tam ölçek sıfır veya taşma, yanlış kalibrasyon, menü birimi, yön değişimi, servis geçikmesi, dosed volume sonlandırma, kısa D5 negatif, 4+ D5 overflow ve stale START olumsuzları; ayrı negatif mutantlar.
2. **Gerçek 8/16 MHz AVR:** FLASH/SRAM ve Timer1/D5/encoder/UI/USB/EEPROM regresyonu; SPI transferini `avr_run` opcode/IRQ ve STOP yarı-açık sınırlarla doğrulama; 100 ms hedefi yalnız ölçülürse kabul.
3. **Elektriksel tezgâh (DONANIM_YOK, NOT_RUN):** 0–10 V ve 4–20 mA 0/25/50/75/100%; yük uçları/loop compliance, 24 V kaynak, reset/boot, brownout, floating/open circuit, EMC, sahte 4 mA 'geçerli sıfır', sıcaklık drift ve galvanik izolasyon. Multimetre/ayarlanabilir yük/osiloskop/PLC ölçümü gerekir. **Donanım bağlantısını taslak şemadan doğrudan yapmayın.**
4. **Akış laboratuvarı (DONANIM_YOK, NOT_RUN):** Kalibre edilmiş ölçüm kabıyla en az düşük/orta/yüksek hız, gerçek debi ile `Q_est` farkı, hortum geri basıncı, çalışma/STOP geçişleri, `T_STOP_MAX`. G01–G10 fiziksel kabul `NOT_RUN`; `RELEASE_BLOCKED` değişmez.

## 7. Sabah kararları (sahip onayı bekleniyor)

1. İstenen telemetri **hesaplanan/komutlanan debi** olarak kabul ediliyor mu? Gerçek ölçüm için ayrıca debimetre planlanacak mı?
2. Çıkışlar **eşzamanlı ve aynı debiyi** mi temsil edecek; PLC analog girişi 4–20 mA için **pasif/alıcı** mı, aktif/loop-powered mı?
3. Sistem beslemesi **12 V/24 V**, PCB alanı, galvanik izolasyon ve AI yük aralığı nedir? 5 V/16 MHz ve 3,3 V/8 MHz desteğinin ikisi de gerekli mi?
4. Tam ölçek `Q_FS`, birim (mL/dak veya L/saat), yön, zero/invalid diagnostik ve update hızı için tercih?
5. **Önerilen SPI DAC + 2 analog sürücü** mimarisi ve özel pin planı kabul mü? "İki MCU pini doğrudan analog çıkış" donanımsal olarak karşılanamaz.

**Karar kapısı:** Bu beş madde kullanıcı tarafından değerlendirilmeden **üretim `.ino`, elektrik şeması/BOM nihai onayı veya fiziksel kabullere geçilmez**. Saatlik otomasyon yalnız araştırma/kavramı olgunlaştırır; test, simülasyon ve fiziksel kabul ayrımı korunur.

### Resmî teknik kaynaklar (ilk tarama)

- Microchip, [ATmega328P ürün/datasheet bilgisi](https://www.microchip.com/en-us/product/ATmega328P).
- Microchip, [MCP4922 çift kanallı 12-bit SPI DAC](https://www.microchip.com/en-us/product/MCP4922), [üretici datasheet PDF](https://ww1.microchip.com/downloads/en/devicedoc/22250a.pdf).
- Texas Instruments, [OPA197 hassas 36 V op-amp](https://www.ti.com/product/OPA197).
- Texas Instruments, [XTR111 0/4–20 mA kaynak vericisi](https://www.ti.com/product/XTR111), üç telli ve harici MOSFET'li mimari; kart tasarımı doğrulaması gerekir.
