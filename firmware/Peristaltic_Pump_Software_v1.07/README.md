# PerPompa v1.07 — Aktif geliştirme (I²C LCD)

**POL-02 (28 Kasım 2026, kullanıcı onaylı):** Aktif çalışma klasörü **v1.07**; dondurulmuş **v1.06'nın hiçbir dosyası (belgeler dahil) değiştirilmez**. v1.06, başlangıç `aa40a04f5563f0be61523bcac6c2e8daca1d5cce` commit'inin **29 dosya/blob** durumuna geri alınmış korunmuş referanstır. v1.05 korunmuş önceki referans, v1.04 arşivdir.

## v1.07 kaynak başlangıcı — yeni firmware işlevi yok

- **Aktif Arduino sketch:** [Peristaltic_Pump_Software_v1.07.ino](Peristaltic_Pump_Software_v1.07.ino). İçeriği dondurulmuş [v1.06 .ino](../Peristaltic_Pump_Software_v1.06/Peristaltic_Pump_Software_v1.06.ino) ile **bayt düzeyinde aynıdır**: Git blob `957f963c1d4f59a04f18a896e9f6c92890061a49`. Yalnız dosya/klasör yolu v1.07 olmuştur.
- Altı header'ın Git blob'ları v1.06 ile aynıdır. LCD `Wire + hd44780_I2Cexp` I²C PCF8574 (SDA=A4, SCL=A5); mevcut STEP/DIR, dozaj hesapları, kalibrasyon, USB V2, Remote, RNG, EEPROM ve restart davranışı değiştirilmedi.
- **Yeni v1.07 yazılım QA (28 Kasım):** [SHA-kilitli gerçek-kaynak host güvenlik kapısı](tests/v107-safety-gate.cjs) GCC altında 8/16 MHz `F_CPU` makroları × `-O0/-O2` ile **208/208 yeni HOST_CPP PASS** (80 temel kaynak ve sabit tohumlu USB/Remote STOP stres senaryosu +128 EEPROM anlık-yazım kesinti modeli) ve **16/16 beklenen negatif mutant yakalaması** verdi. Host modeli fiziksel STOP/EEPROM yazma süresi/güç kesintisi/stack veya ürün onayı değildir. Tekrar: `node firmware/Peristaltic_Pump_Software_v1.07/tests/v107-safety-gate.cjs` (repo kökünden).
- **SOFT-04 — yeni gerçek AVR 8/16 MHz DERLEME 2/2 PASS (28 Kasım):** Değişmeyen `957f963...` üretim kaynağı [bağımsız SHA/bağımlılık kilitli derleme kapısıyla](tests/v107-avr-compile-gate.cjs) `arduino-cli 1.6.0`, `arduino:avr 1.8.8`, hd44780 1.3.2, TimerOne 1.1.1 ve 0xPIT ClickEncoder revizyonu `25bf194...` altında derlendi. 16 MHz **26.760 Flash / 1.362 statik SRAM**, 8 MHz **26.756 Flash / 1.362 statik SRAM**; her iki profil **2/2 PASS**. Her profildeki **22 derleyici uyarısı REVIEW** durumundadır; 686 bayt statik boş SRAM yığın tepe garantisi değildir. Ayrıntı: [AVR_ACCEPTANCE.md](AVR_ACCEPTANCE.md).
- **SOFT-05/06 — sınırlı gerçek-AVR kaynaklı kesme/stack QA:** [ELF kesme envanteri](tests/v107-avr-isr-inventory.cjs) 8/16 MHz için **2/2 PASS**; [yerel simavr stack/ISR kapısı](tests/v107-avr-stack-gate.cjs) aynı SHA-kilitli gerçek AVR binary üzerinden her profilde 2 milyon komut ve 20 UART RX olayı içeren **2/2 sınırlı simülasyon PASS** verdi. Kısmi `SPH/SPL` çiftlerini dışlayınca her ikisinde en düşük *gözlenen simüle* SP `0x07fc`. UART UDRE `0` gözlem, `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, **gerçek stack tepe `NOT_RUN`**. [AVR_ACCEPTANCE.md](AVR_ACCEPTANCE.md) kapsamı ve koşulları açıklar.
- **SOFT-07 — yalnız sanal I²C/LCD başarı yolu karşılaştırması:** Aynı [AVR simülasyon QA aracı](tests/v107-avr-stack-gate.cjs), 0x27 adresli PCF8574-benzeri ACK/latch stand-in ile 8/16 MHz × 4 milyon komutta **2/2 sınırlı LCD yazılım açılışı PASS**, ACK yokluğu **2/2 negatif kontrol yakalandı**; UART UDRE doğal kaynakta gönderim çağrısı olmadığından `NOT_RUN`, EEPROM kaydetme-yazma yolu `NOT_RUN`. Gözlenen SP/heap sayıları yalnız sanal senaryoya ait; fiziksel kabul değildir. [AVR_ACCEPTANCE.md](AVR_ACCEPTANCE.md).
- **Ayrı tarihsel kanıt:** 2026-11-03 kaynak blob'a bağlı AVR 8/16 MHz **2/2 PASS**, tam `setup()/loop()` native **8/8 PASS** (her koşuda 106/106) ve negatif mutant **2/2 yakalandı**, [RAM_20261103_AVR_SOURCE_QA.md](RAM_20261103_AVR_SOURCE_QA.md) içindedir. Bunlar yeni v1.07 AVR çalışması veya ürün kabulü değildir.

## Korunan 28 Kasım hazırlıkları (önceki v1.06 dosyalarından taşındı)

- [ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md](ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md) — STOP, EEPROM, reset ve proses kabul önkoşulları.
- [FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md) — sıvı/hortum/gerçek doz için boş fiziksel kanıt formu.
- [V106_FLUID_ACCEPTANCE_SOURCE_MAP.md](V106_FLUID_ACCEPTANCE_SOURCE_MAP.md) — aynı `957f963...` kaynak için önceki statik izlenebilirlik; başlığındaki v1.06 tarihsel kaynak bağıdır, yeni kod testi değildir.
- [AVR_ACCEPTANCE.md](AVR_ACCEPTANCE.md) — 2026-11-03 tarihsel AVR kanıtları ve ayrı 2026-11-28 yeni v1.07 2/2 AVR derleme kaydı.
- [V106_TASKS.md](V106_TASKS.md) ve [V106_PREPOL02_README.md](V106_PREPOL02_README.md) — POL-02 öncesindeki **değiştirilmeden aktarılan tarihsel devir kayıtları**. Yeni iş buraya değil, [V107_TASKS.md](V107_TASKS.md) dosyasına yazılır.
- Eski P0-04/ISR/LCD QA dosyaları referans amacıyla aynı blob SHA'larıyla bu klasöre kopyalandı; önceki sonuçlar yeniden test sayılmaz.

## Sınırlar ve çalışma yöntemi

- **Tek `main`; yeni branch, force-push, GitHub Actions (workflow/run/re-run/dispatch/schedule), Work/Codex ve mevcut otomasyonları değiştirmek yasak.** Her commit `[skip ci]`; canlı HEAD ve kaynak/blob SHA doğrulaması zorunlu.
- **Mevcut dozaj hesapları, birim/aralıklar ve kalibrasyon aynen korunur.** Yeni ve kanıtlanmış bir kaynak kusuru olmadan firmware yaması/refactoring yok; düzeltme gerektiğinde minimal pozitif/negatif/regresyon ve gerçek AVR 8/16 MHz kapıları uygulanır.
- **Reset Seçenek 1**: elektrik geri geldiğinde önceki doz otomatik devam etmez; yeni geçerli START beklenir. Bu, fiziksel güvenlik PASS değildir.
- **G01–G10 NOT_RUN**, **PHYSICAL_NOT_RUN**, **RELEASE_BLOCKED**. EEPROM **17/48 REVIEW + 31/48 SERVICE_HOLD**, eski **48/48 DO_NOT_PROMOTE**; gerçek EEPROM kesintisi, bütün ISR ve stack tepe hâlâ açık. Sıvı/hortum uyumu, gerçek motor/akış/STOP/PLC ve makine güvenliği fiziksel kabul olmadan PASS olamaz.

**Fiziksel kabul aşaması ertelendi:** G06 kabul formu yalnız belge hazırlığıdır; gerçek test ve sayısal kabul limiti yoktur. Kullanıcı kararıyla önce yazılım-doğrulama ilerletilir. SOFT-04/05/06 ve SOFT-07'nin sınırlı yazılım QA kanıtları tamamlandı; **sıradaki tek güvenli iş SOFT-08**: meşru EEPROM kayıt yolunun kaynak-kilitli AVR simülasyonunda incelenebilirliğini belirleme. Fiziksel kabul ve G05 elektriksel kabul hazırlığı bekler. Aktif kayıt: [V107_TASKS.md](V107_TASKS.md).
