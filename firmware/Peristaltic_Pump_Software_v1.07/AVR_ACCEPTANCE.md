# PerPompa v1.06 I²C LCD — Windows AVR kabul kanıtı

**Kanıt kaynağı:** 2026-11-03 tarihinde Windows PowerShell'de çalıştırılan `Build-And-Compile-I2C.ps1` çıktısı kullanıcı tarafından paylaşıldı. Bu metin, gerçek cihaz üzerinde yapılan test değildir.

- `PINNED_V105_SHA=b737292fdf33eec5aa62dac662d698f0dc705c01`
- `V106_I2C_ONLY_SHA256=4FD0D926FBF622DDA9DA26A3FB3AD4306C4D2DF51474A0441927F185990D65BB`
- `V106_REVIEW_GIT_BLOB_SHA=7933e4fe697a8778603ba553eb620e7788dc5ede`
- `NON_LCD_DIFF=ZERO; FORBIDDEN_COMMUNICATION=NONE`
- `16MHz AVR PASS`: Sketch 27486 / 30720 bayt (Flash), global 1367 / 2048 bayt (SRAM), 681 bayt kalan
- `8MHz AVR PASS`: Sketch 27482 / 30720 bayt (Flash), global 1367 / 2048 bayt (SRAM), 681 bayt kalan
- `I2C_ONLY_AVR=2/2 PASS`, `AVR TEST CIKIS KODU: 0`

**Kaynak sürekliliği:** GitHub'a eklenen .ino blob'u kullanıcı Windows AVR çıktısındaki `7933e4fe...` değeriyle tam eşleşir; altı header v1.05'in değişmeyen Git bloblarıyla kopyalanmıştır.

**Bağımlılıklar:** Arduino CLI 1.5.2-rc.1; arduino:avr 1.8.8; hd44780 1.3.2; TimerOne 1.1.1; ClickEncoder. Derlemede LCD için `Wire` kullanılır.

**HOLD:** Gerçek I²C LCD pin eşlemesi, kontrast, açılış ve menü, USB/Remote/STEP ve EEPROM davranışı fiziksel cihazda doğrulanmadı. AVR derlemesi başarıyla tamamlandı, ancak bu güvenlik/ürün kabulü değildir. `PHYSICAL_NOT_RUN` / `RELEASE_BLOCKED`.

## 2026-11-03: LCD başlatma hatasında fail-closed düzeltmesi

**Kanıt kaynağı:** Kullanıcının Windows PowerShell üzerinden paylaştığı `Run-AVR-Preflight.ps1` gerçek Arduino CLI çıktısı.

- Önceki v1.06 kaynak Git blob: `7933e4fe697a8778603ba553eb620e7788dc5ede`
- Yeni AVR ölçümüyle birebir eşleşen kaynak blob: `55b19a8b1017bf1924dc568439f920ec9c90064f`
- `PATCH=THREE_LCD_ONLY_EDITS; INVERSE_DIFF=ZERO; NO_MODBUS_RS485=PASS`
- 16MHz AVR: Flash **27540 / 30720** bayt; statik SRAM **1368 / 2048**, boş **680** bayt — **PASS**
- 8MHz AVR: Flash **27536 / 30720** bayt; statik SRAM **1368 / 2048**, boş **680** bayt — **PASS**
- `NEW_LCD_FAILCLOSED_AVR=2/2`, çıkış kodu `0`

LCD'nin `begin()` çağrısı hata döndürürse açılış kodu motor çıkışlarını pasifleştirir; ana döngüde START/USB/Remote kontrolüne girilmeden motor pasif tutulur. Bu davranışın kaynak testi AVR derleme PASS değildir; motorun fiziksel olarak emniyetli duruma geçtiği **henüz ölçülmedi**. Fiziksel I²C veri yolu takılması, besleme ve gerçek EEPROM geçişi ayrıca inceleme gerektirir.

`PHYSICAL_NOT_RUN`, `SRAM_STACK_NOT_RUN`, `EEPROM_P004_REVIEW`, `RELEASE_BLOCKED` korunur.


## 2026-11-28 POL-01 kaynak bağı — tarihsel kanıt ek notu

Aktif geliştirme hedefi kullanıcı onayıyla **v1.06 I²C LCD** olmuştur; v1.05 korunmuş referanstır. Yukarıdaki `7933e4fe...` ve `55b19a8...` tabloları, **yalnız ilgili önceki `.ino` blob'larının tarihsel AVR kanıtıdır**. Canlı `main` üzerinde güncel `.ino` Git blob'u `957f963c1d4f59a04f18a896e9f6c92890061a49` olarak doğrulandı.

Bu güncel RAM-only blob için [RAM_20261103_AVR_SOURCE_QA.md](RAM_20261103_AVR_SOURCE_QA.md) tarihsel 16/8 MHz AVR **2/2 PASS** (26.760/26.756 Flash, 1.362 statik SRAM), tam özgün `setup()/loop()` native **8/8 PASS** (her koşuda 106/106), negatif mutant **2/2 yakalandı** sonuçlarını belgeliyor. **Bu ek not yeni AVR/natif çalıştırması değildir.** Statik boş 686 bayt gerçek stack tepesi değildir; EEPROM/STOP/reset/I²C fiziksel kabul NOT_RUN, ISR tüm yollar REVIEW, G01–G10 NOT_RUN ve RELEASE_BLOCKED korunur.

## 2026-11-28 — v1.07 yeni ve bağımsız yerel AVR derleme kanıtı (SOFT-04)

**Bu bölüm yukarıdaki tarihsel 3 Kasım sonuçlarından ayrı, 28 Kasım'da yeniden çalıştırılmış gerçek AVR derleyicisi kanıtıdır.** Başlangıç remote `main` HEAD: `13c48dce67bdbe381731b6200c600dccc4ce7355`. Üretim v1.07 `.ino` Git blob SHA: `957f963c1d4f59a04f18a896e9f6c92890061a49`; v1.06 .ino ile ve altı özgün header'la aynıdır. Firmware'de hiçbir bayt değişmedi.

**Yalıtılmış araçlar (repo ve kullanıcı Arduino kurulumuna yazılmadı):** Arduino CLI `1.6.0`, resmî `arduino:avr 1.8.8`, AVR-GCC `7.3.0-atmel3.6.1-arduino7`, hd44780 `1.3.2`, TimerOne `1.1.1`, 0xPIT/encoder `ClickEncoder` Git commit `25bf194ddf88131f6f62a370527e0e7da2c5197d` (header SHA256 `975c74c3...`, `.cpp` SHA256 `680aa659...`), Arduino çekirdeğinin yerleşik `Wire` kütüphanesi. ClickEncoder sürümü Library Manager'dan gelmedi; özgün upstream'in SHA ile sabitlenmiş kaynakları kullanıldı. Kaynak/bağımlılık doğrulaması ve iki profilin tek komutla yeniden derlenmesi: [tests/v107-avr-compile-gate.cjs](tests/v107-avr-compile-gate.cjs).

| Yeni çalışma | Tam kart profili | Derleme/çıkış | Flash | Statik SRAM | Statik boş alan |
|---|---|---|---|---|---|
| 16 MHz | `arduino:avr:pro:cpu=16MHzatmega328` | `PASS / exit 0` | `26760/30720` | `1362/2048` | `686` |
| 8 MHz | `arduino:avr:pro:cpu=8MHzatmega328` | `PASS / exit 0` | `26756/30720` | `1362/2048` | `686` |

**Yeni AVR_COMPILE=2/2 PASS**. Bu kez kaynak blob ve bellek sayıları 3 Kasım tarihsel RAM-only kayıtla eşleşti, ancak bağımsız derleme sonucu bugüne aittir. Gerçek AVR CPU kodu derlendi; gerçek kartta yürütüm **NOT_RUN**. `--warnings all` ile her hedefte **22 uyarı** üretildi: ağırlıkla ClickEncoder tür/sıra ve Arduino core uyarıları; ayrıca firmware `loop()` içinde `ClickEncoder::Closed` enum öğesi `switch` içinde açıkça ele alınmamış (`-Wswitch`). **WARNINGS=REVIEW**; tek başına kanıtlanmış motor kusuru sayılmaz, gizlenmez.

**Tekrarlanabilirlik:** Repo kökünden Node.js ile `node firmware/Peristaltic_Pump_Software_v1.07/tests/v107-avr-compile-gate.cjs` çalıştırılır. Önden `PERPOMPA_ARDUINO_CLI` (Arduino CLI 1.6.0 yolu), gerekirse `PERPOMPA_ARDUINO_CONFIG_DIR` (yalıtılmış Arduino veri dizini) ve zorunlu `PERPOMPA_CLICKENCODER_DIR` (yukarıdaki SHA'ları sağlayan kütüphane klasörü) ortam değişkenleri tanımlanır. Araç gerçek kodu değiştirmez; iki geçici derleme dizinini işlem sonunda kaldırır; araca/kütüphaneye ulaşılamazsa veya SHA/version tutmazsa **PASS üretmeden durur**. Eksik ClickEncoder yolu negatif önkoşul denemesinde beklendiği üzere `exit 2 / NOT_RUN` verdi; bu firmware mutantı değildir.

**Açık kilitler:** 686 bayt statik alan yığın tepe ölçümü değildir; `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, gerçek EEPROM power-cut ve `T_STOP` fiziksel kabul `NOT_RUN`, P0-04 `17/48 REVIEW +31/48 SERVICE_HOLD`, eski `48/48 DO_NOT_PROMOTE`, G01–G10 `NOT_RUN`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`. **Actions, branch, cihaz upload veya fiziksel test kullanılmadı.**

## 2026-11-28 — v1.07 AVR ELF kesme envanteri ve stack kanıt değerlendirmesi (SOFT-05)

**Yeni yerel kanıt; derleme PASS'inden ayrı kapsam:** SOFT-04'te aynı gün üretilmiş gerçek AVR 16/8 MHz ELF dosyaları üzerinde `avr-nm`, `avr-size`, `avr-objdump` çalıştırıldı. Üretim `.ino` Git blob'u `957f963c1d4f59a04f18a896e9f6c92890061a49`, v1.06 donmuş `.ino` ve altı header ile değişmeden eşleşti. ELF'ler derlenmiş artefaktlardır; Git kaynak blob'u değildir.

| Hedef | Derlenmiş ELF SHA256 | Yeni kesme envanteri | Statik SRAM |
|---|---|---|---|
| 16 MHz | `243b35b05d5509b3a0b4d4c0ab3bfae5ca4d4f49d773e1a8049737655f96eecd` | `PASS` | `1362/2048` |
| 8 MHz | `482d7f0cbfc99f87ac30dd360d80b7f3ffd139124919aa1d5c54baae763cbdca` | `PASS` | `1362/2048` |

Her iki profilde ATmega328P'nin derlenmiş kesme tablosu aynı sınıflandırmayı veriyor:

| Vektör | Derlenmiş işleyici | Kesişim açısından anlamı |
|---|---|---|
| `13` | `TIMER1_OVF_vect` (güçlü) | TimerOne üzerinden dolaylı `icall`; encoder callback/çağrı ağı statik sembolle tamamlanamaz. |
| `16` | `TIMER0_OVF_vect` (güçlü) | Arduino zamanlayıcı (`millis` vb.) kesmesi. |
| `18` | `USART_RX_vect` (güçlü) | Seri veri alım tamponu yolu. |
| `19` | `USART_UDRE_vect` (güçlü) | Seri gönderim veri-yazma boş kesmesi. |
| `24` | `TWI_vect` (güçlü) | `Wire` üzerinden I²C/TWI kesme durum makinesi; LCD işlemleriyle ilişkili. |
| `22` | `EE_READY_vect` (zayıf varsayılan alias) | Ayrı EEPROM Ready ISR derlenmemiştir; **EEPROM yazma sırasında diğer ISR'ler devre dışıdır** sonucu çıkarılamaz. |

**Tekrarlanabilir kontrol:** [tests/v107-avr-isr-inventory.cjs](tests/v107-avr-isr-inventory.cjs) yalnız **önceden derlenmiş iki AVR ELF** alır. Repo kökünden `node firmware/Peristaltic_Pump_Software_v1.07/tests/v107-avr-isr-inventory.cjs --self-test` komutu kaynak SHA kilidini ve sınıflandırıcıyı doğrular; ELF kontrolü için `PERPOMPA_AVR_NM`, `PERPOMPA_AVR_SIZE`, `PERPOMPA_AVR_OBJDUMP` ortam değişkenleri yalıtılmış AVR binutils yollarına işaret eder ve komutun sonuna **önce 16 MHz ELF, sonra 8 MHz ELF'nin tam yolları** eklenir. Dosya kimliği ve profil/Flash/SRAM/25 vektör tutarlılığı uyuşmazsa PASS verilmez. Yeni kontrol `ELF_ISR_INVENTORY=2/2 PASS` verdi; öz-denetim pozitif `1/1 PASS`, vektör sınıflandırıcısının üç kasıtlı bozulması `3/3` beklenen FAIL ile yakalandı. Yanlış profil ELF girişleri de beklenen `exit 2 / ELF_SHA256_MISMATCH` verdi. İlk denemede QA betiğinin Timer1 assembly bölümü ayıklama hatası yüzünden `FAIL` alındı; betik düzeltildikten sonra iki profilde yeniden PASS elde edildi. Bunlar **firmware mutantları, gerçek kart veya çalışma zamanı ISR izleri değildir**.

**Stack teşhisi:** Arduino CLI derlemesi her iki kart profili için ilave `compiler.cpp.extra_flags=-fstack-usage` ve `compiler.c.extra_flags=-fstack-usage` ile ayrıca başarıyla tekrarlandı. Her tanı ELF'sinin SHA256 değeri aynı profildeki yukarıdaki ELF ile birebir aynı kaldı; ancak LTO'lu derleme sırasında ortaya çıkan gözlenen `.su` dosyalarının tamamı **0 bayttı**. Bu, derleyici raporundan güvenilir fonksiyon-başına stack hesabı çıkarılamadığı anlamına gelir. İki profil için **686 bayt yalnız statik boş SRAM**; canlı stack yüksekliği, kesme anındaki tepe, `malloc/free` kaynaklı heap davranışı veya yığın–heap marjı ölçülmedi. `avr-objdump` Timer1 ISR'de **dolaylı `icall`** gösterir; tek bir doğrudan çağrı grafiğiyle tüm yolların kapandığı iddia edilemez. `SPH/SPL` düşük/üst register'larının tek tek okunması da kendi başına tutarlı bir stack anlık görüntüsü ve kapsam kanıtı değildir.

**Kabul kararı:** `ELF_ISR_INVENTORY=2/2 PASS` yalnız bu iki kaynağa kilitli ELF'nin *sembol/vektör envanteridir*. `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, `REAL_STACK_PEAK=NOT_RUN`, UART/TWI/EEPROM gerçek zamanlama ve stack kesişimi `NOT_RUN`; 17/48 `REVIEW`, 31/48 `SERVICE_HOLD`, eski 48/48 `DO_NOT_PROMOTE`; `G01–G10 NOT_RUN`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED` değişmez. SOFT-06 için bir sonraki güvenli yaklaşım, firmware baytlarını değiştirmeden gerçek AVR ELF üstünde komut düzeyinde SP/ISR gözlemlemenin uygulanabilirliğini test etmektir. Bu bile gerçek donanım ve tüm-yollar kabulü değildir. **Actions, branch, force-push, firmware yaması veya fiziksel test yapılmadı.**
