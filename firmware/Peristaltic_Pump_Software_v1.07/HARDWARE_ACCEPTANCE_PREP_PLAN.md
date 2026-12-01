# PerPompa v1.07 — En az donanımla fiziksel kabul hazırlığı

**Durum (1 Aralık 2026):** `PREPARATION_ONLY / PARTS_INVENTORY_REQUIRED / PHYSICAL_NOT_RUN / RELEASE_BLOCKED`. Kullanıcıda şu anda çalışan gerçek pompa prototipi, osiloskop/lojik analizör ve güvenli sıvı test düzeneği **bulunmuyor**. Bu belge bir bağlantı izni, geçerli devre şeması, fiziksel PASS veya ticari ürün kabulü değildir.

**Kapsam kararı:** 0–10 V / 4–20 mA analog akış çıkışı projesi **kullanıcı kararıyla rafa kaldırıldı**. MCP4922/OPA197/XTR111 ve ayrı analog AO parçaları satın alma listesinde **YOK**. Üretim firmware'i ve frozen sürümler değiştirilemez.

## 1. Gerçek v1.07 pin ve risk kilitleri

Kaynakta D2/D3/D4 encoder; D5 Remote Hold/Pulse; D6 motor DIR; D7 motor STEP; A0 RNG çalışma-komutu; A4/A5 I²C PCF8574 LCD; D0/D1 UART 9600; Timer1 1 ms encoder/D5 örnekleme var. D5'e PLC 24 V çıkışı doğrudan bağlama: yalnız uygun, ayrılmış kuru kontak/opto arabirim. A0 da doğrudan röle bobini sürmez. Dondurulmuş v1.06/v1.05/v1.04, P0-04 17 REVIEW+31 SERVICE_HOLD, G01–G10 NOT_RUN ve RELEASE_BLOCKED sabit.

## 2. Önce evdeki parçaları ayır

| Parça | Varsa yeniden değerlendirme | Fiziksel kabul sınırı |
|---|---|---|
| Arduino Pro Mini 5 V/16 MHz veya 3,3 V/8 MHz | **Hedef kart**; tam model, gerilim, bootloader, USB-TTL eşleştir. | Gerçek üretim testleri ancak Pro Mini üzerinde. 8 ve 16 MHz profilleri ayrı kabul. |
| Arduino Mega2560 + RAMPS | Sadece izole eğitim/stepper deneyi için. | AVR ATmega328P pin/Timer1/stack/FLASH kabulüne **eşdeğer değil**. |
| A4988/DRV8825 | Tipi, sense dirençleri, VMOT kondansatörü, soğutma ve akım limitini kontrol et. | Motor ve driver katalog sınırı bilinmeden güç verme; potu rastgele çevirme. |
| NEMA17, motor başlığı | Mevcutsa mekanik tutucu, bağlantı, hareket koruması ve güvenli akım limitini doğrula. | Gerçek stop/overrun kabulü mekanik ölçüm gerektirir. |
| 16x2 I²C LCD / PCF8574, encoder, anahtar | D2/D3/D4 ve D5 kademeli düşük gerilim test fikstürü. | TWI takılma/elektriksel EMI ayrı kabul. |
| Siemens S7-1211C veya röle modülü | **Varsa**, uygun kuru kontak çıkışı D5 senaryo üreticisi olabilir; 24 V doğrudan D5 yasak. | PLC 24 V ve MCU mantık alanları izole tutulmalı. |
| Multimetre, 12/24 V PSU, USB lojik analizör | Modelini, giriş sınırlarını, kalibrasyonunu ve akım limitlemesini kaydet. | Bilinmeyen güç kaynağı/ölçerle tehlikeli test yapılmaz. |

## 3. Fiziksel test için en az gerekliler ve alım sırası

**Aşama A — yalnız envanter, 0 TL yeni alım:** Fotoğraf/model/etiket listesi; kart, driver, motor, LCD, encoder, USB-TTL, uygun kablo, PSU, DMM ve ölçüm cihazı varsa listele. Eksik olması bugünkü işi bloke etmez; test başlatılmaz.

**Aşama B — düşük gerilim lojik masası:** Gerçek hedef Pro Mini, seviyesine uygun USB-TTL, 16x2 I²C LCD, encoder, D5 için kuru anahtar/opto ve direnç, 8 kanal 24 MHz düşük gerilim USB lojik analizör, doğruluğu ve sigortası bilinen DMM; besleme akım limitli/fuse'lu. Motorun VMOT'u henüz enerjilendirilmez. USB lojik analizör **24 V PLC hattına veya şebekeye bağlanmaz**. 24 MHz klon analizör için görülen örnek fiyatlar yaklaşık **350–1.000 TL** (anlık ilan, kalite garantisi değil). DMM mevcut değilse ölçümde güvenilir cihaz önceliklidir.

**Aşama C — motorlu ama sıvısız masa:** Bir NEMA17, uygun driver, montaj, akım limitli 12/24 V DC güç, motor kablosu, VMOT yakın bypass, sigorta, fiziksel acil durdurma/enerji kesme ve koruma. Driver akım limiti motor etiketi/soğutmayla ayarlanmalı. Pololu A4988 teknik rehberi akım limitinin motor öncesi doğru belirlenmesini özellikle ister. Gerçek rotor hareketini ayrı kamera/enkoder/takometre ile gözlemlemeden yalnız D7 STEP LOW'dan **mekanik STOP** çıkartma.

**Aşama D — düşük riskli sıvı düzeneği:** Şeffaf silikon hortum ve uyumlu peristaltik kafa, kapalı/sağlam bağlantı, temiz su, düşük basınç, dökülme tepsisi, mezür veya doğrulanmış 0,01–0,1 g tartı, kronometre; kablo/elektronikten ayrı ıslak bölge. İnsan, gıda, ilaç, kimyasal veya proses yüküne bağlama; başlangıçta yalnız kontrollü temiz su. Kalibrasyon 30 dönüş ve 3 debi noktasında gerçek hacim/zamanı gözle.

**Aşama E — hata ve ürün kabulü:** Gerektiğinde kiralık/ödünç düzgün 2-kanal osiloskop, gerçek motor hareket ölçümü, D5 bounce/EMI uyaranı, TWI SDA/SCL gözlemi, 9600-baud RXD, kontrollü DC güç düşümü/brownout ve EEPROM reboot fikstürü. Bütün-yollar ISR stack, fiziksel STOP T_STOP_MAX, güç kesintisi ve G01–G10 için ayrı protokoller; ucuz lojik analizör bunların hepsini onaylayamaz.

## 4. Piyasa örnekleri ve satın alma stratejisi (1 Aralık 2026, kesin teklif değil)

| Parça/örnek | Gözlenen ilan aralığı | Alım tavsiyesi |
|---|---:|---|
| 8 kanal 24 MHz USB lojik analizör klonları | yaklaşık **350–1.000 TL** | Önce elinde yoksa, yalnız düşük voltaj sayısal zamanlama için; kalibrasyon/EMC ölçeri değil. |
| UNI-T UT61E+ DMM | yaklaşık **5.300 TL** | Ölçüm güvenliği ve yeterli DC doğruluk aranır; mevcut kaliteli DMM varsa tekrar alım yok. |
| KORAD KA3005D 0–30 V/5 A akım sınırlı PSU | yaklaşık **4.800–6.400 TL** | Mevcut güvenilir current-limit PSU varsa alma. |
| Pompa kafası, NEMA17, driver, motor tutucu, su tepsisi, tartı, e-stop, IEC/EMC ekipmanı | **MODELE GÖRE TEKLİF BEKLENİYOR** | Envanter görmeden toplam rakam uydurma. |

*Fiyat kontrol kaynakları:* [24 MHz analizör](https://www.direnc.net), [UNI-T UT61E+](https://uni-tturkiye.com/kategori/43564-dijital-multimetreler.aspx), [KORAD KA3005D piyasa listesi](https://blue0.akakce.com/voltaj-regulatoru/en-ucuz-korad-ka3005d-power-supply-30v-5a-dc-guc-kaynagi-fiyati%2C758141618.html). İlanlar değişebilir, klon donanım fiyatı endüstriyel güvenlik kanıtı değildir.

DMM + PSU + analizörün **üçü de sıfırdan alınırsa yalnız bu üç alet için yaklaşık 10.500–12.700 TL** örnek bütçe çıkar; pompa/motor/bağlantı/izolasyon hariç. Eğer DMM ve akım limitli PSU zaten varsa ilk ek tutar sadece analizör düzeyinde olabilir. Tam osiloskop satın alımını ilk aşamada zorunlu tutma; kritik son kapılarda ödünç/kurumsal laboratuvar daha ekonomik olabilir.

## 5. Güvenli test sırası ve açık kabul

1. **OFFLINE:** Fotoğraf ve parça kimlikleri; 5/16 veya 3,3/8 MHz, MCU ve güç izolasyonu, driver rating, sigorta/akım limitini kayıt altına al. Çıplak 24 V'u D5'e bağlama.
2. **LOGIC_ONLY / motor enerjisiz:** Encoder gerçek D2/D3/D4, LCD A4/A5, 9600 UART ve D5 kuru kontak Hold/Pulse; 4+ geçerli LOW/HIGH ISR birikimi overflow→STOP/idle; stale replay yokluğu, yalnız yeni LOW arming; Timer0 rollover, I²C 1000 µs sıkışma, reboot kilitli kalır. Bunlar da **henüz NOT_RUN**.
3. **DRY_MOTOR:** Akım limiti belirlenmiş, sabitlenmiş düşük DC motor; ilk START, STOP, acil DC enerji kesme, adım sayısı, sürücü sıcaklığı; gerçek rotor hareketi ayrı doğrulanır. Sıkışma/elle durdurma gibi tehlikeli denemelere geçme.
4. **WATER_ONLY:** Düşük devir → orta → üst seçilmiş güvenli devir, temiz su ve ölçülü hacim; yavaşlama, yük/hortum kayması, gerçek stop zamanını ölç. Koruyucu tepsi ve düşük basınç zorunlu.
5. **FAULT / CONTROLLED:** Güvenli düzenek ve bağımsız gözlemle D5 kontak zıplama, PLC EMI, gerçek SDA/SCL, USART, kontrollü DC brownout/EEPROM power-cut; kayıt/yeniden START kuralları; fiziksel G01–G10 bütün kabul dokümanına göre ayrı.
6. **RELEASE:** Tüm gerekli bağımsız fiziksel kanıt onaylanmadıkça **RELEASE_BLOCKED**; motor gerçek T_STOP_MAX, EEPROM torn-write/brownout, bütün-yollar stack, fiziksel USART, PLC/D5 EMI, SDA/SCL **NOT_RUN/REVIEW** kalır.

## 6. Kaynaklar ve karar kapısı

- Pololu [A4988 Current Limit FAQ](https://www.pololu.com/product/1182/faqs) — motor bağlamadan önce driver akım sınırı.
- Siemens [S7-1211C 6ES7211-1AE40-0XB0](https://sieportal.siemens.com/en-gb/products-services/10046882) — bu varyantın entegre **iki 0–10 V AI** kanalı vardır; bu **kullanıcının PLC'ye sahip olduğu kanıtı değildir**, iptal edilmiş AO özelliğini geri açmaz.
- Microchip [ATmega328P](https://www.microchip.com/en-us/product/ATmega328P) — pin elektriksel sınırları.
- Kanonik PerPompa [ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md](ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md) ve V107_TASKS.md.

**Kullanıcıya tek sonraki adım:** Bir gün zamanı olduğunda *yalnız* sahip olduğu 1) Arduino kartlarını, 2) sürücü+motor+pump head'i, 3) DMM/PSU/analizör modellerini fotoğraf/ad ile bildirmesi yeterli. Bugün satın alma veya fiziksel test isteme. Böylece zorunlu eksikler ve maliyet sırası yeniden netleşir.