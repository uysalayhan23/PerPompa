# PerPompa v1.06 I²C LCD — Windows AVR kabul kanıtı

**TARİHSEL BELGE BAŞLIĞI:** Aşağıdaki 3 Kasım v1.06, 28 Kasım SOFT-04–14 kayıtları kendi kaynak/ELF SHA'larına bağlı kanıtlardır. **Güncel aktif v1.07 SOFT-14R** Git blob `47eb6bfe5ac265771249f363426494f2e589dfa6`; **önceki SOFT-14 başarısız kaynak** `42ee8972a71a08c810d5e67ef7ab039053ba32a6`; **eski SOFT-09** `cd270a9d0652d272970cc9d5fa791946990a355f`; **donmuş v1.06** `.ino` `957f963c1d4f59a04f18a896e9f6c92890061a49`. Tarihsel SOFT-14 10/60 REVIEW_FAIL sonuçları korunur; güncel SOFT-14R yeniden derleme ve kaynak düzeltme kanıtı belgenin yeni alt bölümündedir. Önceki bölümlerin SHA ve ölçümleri geçmiş kaynak bağlarıyla değiştirilmeden tutulur.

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

## 2026-11-28 — v1.07 gerçek AVR komut görüntüsünde sınırlı stack/ISR simülasyonu (SOFT-06)

**Yeni yerel simülasyon kanıtı, fiziksel/gerçek stack kabulü değil:** SOFT-04/05'in gerçek 16 MHz ELF SHA256 `243b35b05d5509b3a0b4d4c0ab3bfae5ca4d4f49d773e1a8049737655f96eecd` ve 8 MHz ELF SHA256 `482d7f0cbfc99f87ac30dd360d80b7f3ffd139124919aa1d5c54baae763cbdca` dosyaları tekrar doğrulandı. Üretim `.ino` Git blob'u `957f963c1d4f59a04f18a896e9f6c92890061a49` ve altı header v1.06 ile bit-bit aynı kaldı. İzole geçici ortamda upstream [simavr](https://github.com/buserror/simavr) commit `13d4ed32433ad7a37bb757b7e0f7dbb5373396c0` statik kütüphanesi derlendi; `avr-objcopy` ile ELF'nin **gerçek `.text + .data` AVR binary** görüntüsü çıkarılıp ATmega328P komut emülatöründe çalıştırıldı. Repo bağımlılıkları veya üretim firmware'i değiştirilmedi.

| Sınırlı, yeni simülasyon | 16 MHz | 8 MHz |
|---|---:|---:|
| Adımlanan AVR komutu | `2.000.000` | `2.000.000` |
| Timer1 ISR vektör giriş gözlemi | `346` | `783` |
| Timer0 ISR vektör giriş gözlemi | `170` | `192` |
| UART RX ISR (20 boş satır-sonu girişi) | `20/20` | `20/20` |
| TWI/I²C ISR vektör giriş gözlemi | `64` | `64` |
| UART UDRE/TX ISR | `0` — **NOT_RUN** | `0` — **NOT_RUN** |
| En düşük gözlenen *tamamlanmış* simüle SP | `0x07FC` | `0x07FC` |
| Aynı koşuda gözlenen minimum SP–simüle heap üstü farkı | `426 bayt` | `426 bayt` |
| `SPH→SPL` tamamlanmış çift / arada reddedilen örnek | `12/12` / `11` | `12/12` / `11` |
| Sonuç | `BOUNDED_SIM PASS` | `BOUNDED_SIM PASS` |

**Yöntemde yakalanan kritik ölçüm tuzağı:** İlk ham SP denemesi `0x071C` minimumunu gösterdi; disassembly'de `SPH`, ardından `SREG`, daha sonra `SPL` yazıldığı anlaşıldı. `SPH` güncellendiğinde hâlâ eski `SPL` mevcut olduğundan o geçici birleşik değer tam stack adresi değildir. Yeni [v107-avr-stack-probe.c](tests/v107-avr-stack-probe.c) **SPH yazımı sonrası SPL tamamlanana dek örnek almaz** ve açık çifti hata sayar. Gözlenen en düşük tutarlı `0x07FC`, yalnız test edilen çalışma yolundaki *minimum örnek* olup **tüm mümkün durumların stack tepe değeri değildir**. Simüle heap `__brkval` en fazla `0x066B` görüldü; o koşuda stack–heap çakışması gözlenmemesi, SRAM'in fiziksel/ürün için yeterli olduğunun ispatı değildir.

**Otomatik yerel QA tekrar yöntemi:** [v107-avr-stack-gate.cjs](tests/v107-avr-stack-gate.cjs) önce v1.06/v1.07 kaynak ve header Git blob SHA'larını, ardından iki ELF SHA256'sını doğrular. `PERPOMPA_SIMAVR_DIR` yukarıdaki commit'te duran ayrı simavr kaynak klasörüne; `PERPOMPA_AVR_OBJCOPY` ve `PERPOMPA_AVR_NM` mevcut AVR binutils yürütülebilir dosyalarına yönlendirilir. Repo kökünden şu komut yalnız **önceden yerel derlenmiş** gerçek AVR ELF'ler için çalıştırılır:

`node firmware/Peristaltic_Pump_Software_v1.07/tests/v107-avr-stack-gate.cjs /tam/yol/16MHz.elf /tam/yol/8MHz.elf`

Araç, ayrı simavr checkout'unda gerekiyorsa `make libsimavr` çalıştırır; kendi geçici dizininde C probunu host `gcc` ile derler, gerçek AVR görüntülerini simüle eder ve temp dosyalarını kaldırır. **GitHub Actions, kart upload veya fiziksel donanım çağrısı yapmaz.** SP tutarlılığı için `SP_SAMPLER_CLASSIFIER=PASS`, yarım SPH/SPL çifti ve ikinci SPH negatifleri **2/2 yakalandı**; kasıtlı ters ELF profil sırası `exit 2 / ELF_PROFILE_OR_SHA_MISMATCH` ile durduruldu. Her iki profil için bağımsız `BOUNDED_AVR_SIM=2/2 PASS` alındı. Ayrı gerçek-kaynak host regresyonu bu iş sırasında yeniden çalıştırıldı: **208/208 HOST_CPP PASS** ve **16/16 mutant yakalandı**. Bu son tekrar **AVR_COMPILE PASS'i değildir**; SOFT-04 gerçek AVR derleme kanıtı ayrıca korunur.

**Açık kapsam:** 20 UART RX olayı tetiklendi ancak TX/UDRE gerçek kaynak-akışı tetiklenmedi; gerçek I²C cihaz davranışı ve LCD normal başarı yolu, tüm olası kesme sıraları, EEPROM gerçek programlama süresi/power-cut, fiziksel STOP ve motor akışı sınanmadı. `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, `REAL_STACK_PEAK=NOT_RUN`, `EEPROM 17/48 REVIEW + 31/48 SERVICE_HOLD`, eski `48/48 DO_NOT_PROMOTE`, `G01–G10 NOT_RUN`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED` aynen. SOFT-07 yalnız bu açık simülasyon kesişimini dar QA düzeyinde araştırır; firmware mimarisi veya dozaj hesabı değişmez.

## 2026-11-28 — doğal UART TX yolu ve sanal LCD'nin karşılaştırmalı AVR simülasyonu (SOFT-07)

**Yeni, önceki SOFT-06 örneğinden ayrı sınırlı QA:** Aynı aktif `.ino` Git blob `957f963c1d4f59a04f18a896e9f6c92890061a49` ile SOFT-06'nın tam ELF SHA256 kilitleri ve upstream simavr `13d4ed32433ad7a37bb757b7e0f7dbb5373396c0` korunarak [v107-avr-stack-gate.cjs](tests/v107-avr-stack-gate.cjs) ve [v107-avr-stack-probe.c](tests/v107-avr-stack-probe.c) genişletildi. `.ino` kaynakta doğrudan `Serial` çağrıları yalnız `begin`, `available`, `read` olarak doğrulandı; `Serial.write/print/println` ve doğal gönderim olayı yok. Derlenmiş UART UDRE ISR sembolü mevcut olsa da gözlenen simülasyonlarda bu ISR **0 kez** devreye girdi. Kaynakta bulunmayan TX davranışı veya register zorlaması üretilmedi; `UART_UDRE_RUNTIME_COVERAGE=NOT_RUN`.

**SOFT-07 pozitif/negatif izolasyonu:** Önceki sanal I²C aygıtı olmayan iki milyon-komut örneğinden farklı olarak, bu kez `0x27` adresli **PCF8574-benzeri yalnız ACK ve çıkış-latch okuma stand-in** kullanıldı. Bu sanal çevre aygıtı **gerçek PCF8574 I/O elektriği, HD44780 LCD, LCD kontrastı veya bütün pin eşlemelerini taklit etmez**. Yine de gerçek derlenmiş AVR firmware'i 4 milyon komut boyunca çalıştırıldığında `lcd_init_ok=1` yazılım durumu, I²C'de 83 adres ACK + 291 veri ACK + 3 okuma ve 474 TWI kesmesi iki profilde de gözlendi. Karşıt negatif koşulda sanal ACK kapatıldığında `lcd_init_ok=0`, 2/2 beklenen `exit 2` yakalandı.

| Sınırlı SOFT-07 simülasyon gözlemi | 16 MHz | 8 MHz |
|---|---:|---:|
| İşlenen AVR komutu | `4.000.000` | `4.000.000` |
| I²C sanal-aygıt ACK ve LCD yazılım açılışı | `PASS / lcd_init_ok=1` | `PASS / lcd_init_ok=1` |
| TWI ISR giriş sayısı | `474` | `474` |
| UART RX | `20/20` | `20/20` |
| UART UDRE/TX | `0 / NOT_RUN` | `0 / NOT_RUN` |
| Gözlenen en düşük tamamlanmış simüle SP | `0x07CE` | `0x07C4` |
| Eşzamanlı örneklerde gözlenen minimum simüle SP–heap üstü uzaklık | `355 bayt` | `345 bayt` |
| Tamamlanan `SPH→SPL` çiftleri / reddedilen kısmi örnekler | `30` / `29` | `30` / `29` |
| Başlangıca göre değişen simavr EEPROM bayt sayısı | `0` | `0` |
| ACK-kesme negatif kontrolü | `FAIL yakalandı` | `FAIL yakalandı` |

Yalnız *bu daha uzun simülasyon yolu* için `VIRTUAL_LCD_SIM=2/2 PASS` ve `LCD_NACK_NEGATIVES=2/2 CAUGHT`. Önceki kısa senaryonun `0x07FC` SP değeriyle çelişki yoktur; yeni yol daha fazla fonksiyon ve ISR çağrısına girdi. **Bunun hiçbir sayısı tüm olası yolların gerçek stack tepesini, gerçek elektriksel LCD kabulünü veya güvenlik marjını ispatlamaz.** Sanal EEPROM'da değişiklik olmaması kaydetme işlevinin PASS olduğu değil, **EEPROM yazma-kesişimi `NOT_RUN`** olduğu anlamındadır. `17/48 REVIEW`, `31/48 SERVICE_HOLD`, `48/48 DO_NOT_PROMOTE`, `G01–G10 NOT_RUN`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED` kilitleri değişmedi. SOFT-08, yalnız meşru operatör kaydetme yolunun kaynak-kilitli simülasyonunu açmayı hedefler; firmware değişikliği yok.

## 2026-11-28 — gerçek AVR kaynağında operatör-encoder EEPROM save izleme (SOFT-08)

**Yeni sonuç, SOFT-07'den ayrı:** [v107-avr-eeprom-gate.cjs](tests/v107-avr-eeprom-gate.cjs) aynı v1.07/v1.06 `.ino` blob'u `957f963c1d4f59a04f18a896e9f6c92890061a49`, aynı kaynak-kilitli altı header, **16 MHz** ELF SHA256 `243b35b05d5509b3a0b4d4c0ab3bfae5ca4d4f49d773e1a8049737655f96eecd`, **8 MHz** ELF SHA256 `482d7f0cbfc99f87ac30dd360d80b7f3ffd139124919aa1d5c54baae763cbdca`, upstream simavr `13d4ed32433ad7a37bb757b7e0f7dbb5373396c0` ile çalıştırıldı. AVR kaynağı, `.ino` veya header değişmedi; yalnız host araçları ve simüle girişler genişletildi. Fixture [v107-avr-eeprom-fixture.cpp](tests/v107-avr-eeprom-fixture.cpp), üretimin **gerçek `Gate::save` ve `Gate::boot`** koduyla hazırlandı; 1.024 baytlık geçerli (`kNewReady`) başlangıç kayıt görüntüsünde `Cal.=1000` ve meşru ikinci kaydın beklenen görüntüsünde `Cal.=1001` kullanıldı.

**Doğal uygulama rotası:** Simüle **D4/D3 rotary fazları ve D2 button**, gerçek AVR `ClickEncoder::service()`/`getButton()` ve menü akışını çalıştırdı. `Cal.` index `7` üzerine `7` detent, Clicked → `Cal.+1`, Clicked → çıkış, `Save Sett.` index `8` üzerine `1` detent, Clicked → gerçek `saveSettingsAtomic()` → `migrationGate.save()` gözlendi. LCD için yalnız PCF8574-benzeri ACK/latch yazılım stand-in'i vardı; gerçek cihaz davranışı değil. Kayıt sonunda her iki profilde B yuvasının commit baytı `0xA5`, **30 baytlık EEPROM değişimi**, beklenen kaynak-oraklı son görüntüyle **1.024/1.024 bayt birebir eşleşme** doğrulandı. Simavr EEPROM görüntüsü yazma sonucunu gösterir; gerçek programlama süresi veya hold-up güvencesi değildir.

| Kaynak-kilitli SOFT-08 senaryosu | 16 MHz | 8 MHz |
|---|---:|---:|
| Cal. düzenle → Save Sett. → ikinci committed EEPROM slot | `PASS`, `1024/1024` | `PASS`, `1024/1024` |
| Save klik yok, Cal. SRAM'de değişti | `NEGATIVE CAUGHT`, EEPROM aynı | `NEGATIVE CAUGHT`, EEPROM aynı |
| Witness A bozuk, `migrationBoot=kLocked`, Save klik var | `NEGATIVE CAUGHT`, EEPROM aynı | `NEGATIVE CAUGHT`, EEPROM aynı |
| Kaydetmede gözlenen AVR komutu | `47.415.373` | `23.641.663` |
| Toplam Timer1 ISR / TWI ISR / UART RX ISR | `9042 / 3534 / 20` | `9044 / 3534 / 20` |
| UART UDRE ISR | `0 / NOT_RUN` | `0 / NOT_RUN` |
| Tamamlanmış SPH→SPL minimumu / model SP–heap min farkı | `0x0763 / 248 bayt` | `0x0763 / 248 bayt` |
| SPH→SPL tam çift / elenen kısmi ara örnek | `250 / 249` | `250 / 249` |
| Her 1024 komutta kontrol edilen EEPROM değişim kümeleri | `3` | `3` |
| İlk/son EEPROM değişim örneği arasındaki TWI/Timer1/UART RX ISR delta | `0 / 1 / 0` | `0 / 0 / 0` |

**Negatif kanıt kapsamı:** Aynı geçerli başlangıç görüntüsünde son Save klik kaldırılınca EEPROM'un **1.024/1.024** baytı korundu (2/2). `Gate::boot` ile `kLocked` olduğu doğrulanan kasıtlı bozuk witness A görüntüsünde Save kliki verildi; kayıt **reddedildi**, EEPROM'un **1.024/1.024** baytı korundu (2/2). Negatifler yalnız dijital yazılım simülasyonu ve kaynak-doğrulama kanıtıdır; eski 48/48 güvensiz recovery adayı **DO_NOT_PROMOTE** kalır.

**Güvenlik sınırı ve açık kesişim:** İlk/son EEPROM farkı, her **1024 AVR komutundaki** anlık simavr EEPROM görüntüsünden çıkarılır. Bu dar örnekleme, EEPROM'un gerçek **EEPE zamanlamasını**, brownout/güç kesmesi sırasını veya gerçek zamanlı TWI kesme eşzamanlılığını vermez. Kayıt aralığında TWI ISR delta **0** gözlendi; o kesişim için **PASS YOK**, `NOT_OBSERVED` olarak tutuldu. Timer1 ISR aralıktaki delta 16/8 MHz `1/0`, UART RX `0/0`; 20 RX daha önce tamamlanmıştı. `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, `REAL_STACK_PEAK=NOT_RUN`, `EEPROM_REAL_WRITE_TIMING=NOT_RUN`, `EEPROM_POWER_CUT=NOT_RUN`, `17/48 REVIEW`, `31/48 SERVICE_HOLD`, eski `48/48 DO_NOT_PROMOTE`, `G01–G10 NOT_RUN`, `PHYSICAL_NOT_RUN` ve **`RELEASE_BLOCKED`** aynı kaldı. SOFT-09 yalnız yazılım simülasyonunda gözlenmeyen TWI/Timer1 kayıt-kesişiminin hedefli uyaran/izlenebilirlik çalışmasıdır.

## 2026-11-28 — SOFT-09 yeni aktif v1.07: Timer1/encoder tıklama yarışının kanıtı ve atomik onarım

**Başlangıçta başarısızlık — saklanmadı:** SOFT-08'de kullanılan eski üretim kaynak Git blob'u `957f963c1d4f59a04f18a896e9f6c92890061a49` ve onun **8 MHz** ELF SHA256'sı `482d7f0cbfc99f87ac30dd360d80b7f3ffd139124919aa1d5c54baae763cbdca` kullanılarak, meşru son `Save Sett.` düğme basma zamanının 25 farklı fazı denendi. **9/25 fazda SAVE başarısız**: Timer1 ISR `ClickEncoder::service()` içinde `Clicked=5` ürettiği sırada `getButton()` ilk okuması `Open=0` görmüş, ikinci `button` kontrolü `Held` olmadığı için yeni `Clicked` olayını `Open` ile silmişti. `avr-objdump` ana kodunda `0x3e02` ilk `ld`, `0x3e06` ikinci `ld`, devamında `std` temizleme yolunu gösterdi. Gerçek GPIO giriş dizisi/Cal. `1000→1001`/menü `8` doğruydu. Eski 8 MHz kaynak **faz 0** Save ve beklenen committed görüntüyü verdi; **faz 11** geçerli tıklamayı kaybetti, `in_action=0`, EEPROM görüntüsü **1024/1024 başlangıçla aynı** kaldı. Bu tarihsel kaynak negatifi **yeni PASS olarak yeniden adlandırılmadı**.

**Dar düzeltme:** Yalnız [aktif v1.07 `.ino`](Peristaltic_Pump_Software_v1.07.ino) içinde `#ifdef __AVR__` ile `util/atomic.h` ve `ATOMIC_BLOCK(ATOMIC_RESTORESTATE) { b = encoder->getButton(); }` kullanıldı. Host şubesinde mevcut `getButton()` çağrısı korundu. Timer1 ISR, encoder kütüphanesi, EEPROM kayıt kodu/formatı, dozaj matematiği, LCD, motor pinleri ve v1.06'nın **29 donmuş dosyası** değiştirilmedi. Yeni kaynak Git blob SHA **`cd270a9d0652d272970cc9d5fa791946990a355f`**; eski `957f963...` bundan sonra **güncel v1.07** olarak anılmaz.

| Güncel SOFT-09 AVR derleme/analiz | 16 MHz | 8 MHz |
|---|---|---|
| Gerçek yeni AVR derleme | `PASS` | `PASS` |
| ELF SHA256 | `dad1aa54ef30b29d5347ac86a85a2957eeb05f418383d3e3c684ddaa39691905` | `6bf2f24f607c2218d74027568e5a704ddd2deef9363bf9923bce3d613d03bd09` |
| Flash / 30.720 | `26.768` | `26.764` |
| Statik SRAM / 2.048 | `1.362` | `1.362` |
| Derleyici uyarısı | `22 / REVIEW` | `22 / REVIEW` |
| Operatör EEPROM kayıt faz taraması | `25/25 SIM PASS` | `25/25 SIM PASS` |
| Her başarılı fazda EEPROM oraklı görüntü | `1.024/1.024` | `1.024/1.024` |
| Görünür geçici EEPROM bayt geçişi / son görüntü bayt farkı | `31 / 30` | `31 / 30` |
| EEPROM bayt geçişleri arasında TWI ISR | `0/25 faz / NOT_OBSERVED` | `0/25 faz / NOT_OBSERVED` |
| EEPROM bayt geçişleri arasında Timer1 ISR gözlenen faz | `15/25` | `25/25` |

**Yeni testin tekrar üretimi:** [v107-avr-compile-gate.cjs](tests/v107-avr-compile-gate.cjs) yeni `.ino` blob'unu ve değişmemiş v1.06'yı **ayrı** doğrular; 8/16 MHz gerçek AVR yeniden derlemesi **2/2 PASS**. [v107-avr-isr-inventory.cjs](tests/v107-avr-isr-inventory.cjs) güncel ELF için **2/2 PASS**, EEPROM READY yine varsayılan zayıf alias; tüm ISR yolları hâlâ açık. [v107-avr-stack-gate.cjs](tests/v107-avr-stack-gate.cjs) aynı ELF'lerde sınırlı 2 milyon-komut ISR/stack ve 4 milyon-komut sanal LCD pozitif/negatif regresyon **2/2 PASS**; bunlar gerçek kartın stack tepe kanıtı değildir. Host [v107-safety-gate.cjs](tests/v107-safety-gate.cjs) gerçek `setup()/loop()` üzerinden **208/208 HOST_CPP PASS** ve **16/16 kasıtlı mutant yakalandı**. Yeni derlemelerde eskiye göre **8 bayt Flash artışı**, statik SRAM aynı.

[v107-avr-eeprom-gate.cjs](tests/v107-avr-eeprom-gate.cjs) ile güncel AVR ELF 16 MHz ve 8 MHz verilerek önce SOFT-08'in **6 kayıt/no-save/bozuk-witness senaryosu** yeniden PASS alındı. Üçüncü opsiyonel argüman olarak **yalnız SHA-kilitli eski 8 MHz ELF** sağlandığında `--soft09-timing` probu 25 faz ×2 profil = **50/50 yeni sınırlı AVR simülasyonu PASS** yaptı. Eski 8 MHz ELF'de de **25/25 zaman fazı tekrar çalıştırıldı**: **16 Save, 9 Clicked kaybı** beklendiği gibi yeniden üretildi (faz `0` Save / `11` kayıp); bu **negatif yakalama**, eski firmware için PASS değildir. Üçüncü ELF verilmezse SOFT-09 faz taraması `NOT_RUN` bildirilir. Bu QA aracı `.ino`/header'ları yeniden yazmaz; donmuş v1.06 firmware'i hiçbir yerde yürürlükteki sürüm diye sunmaz.

**Kanıtın ölçüm sınırı:** SOFT-09 simavr EEPROM görüntüsünü komut adımlarında yoklar; **31 görünür geçiş, gerçek ATmega328P `EEPE` programlama zamanının 31 ölçümü değildir**. İlk/son bayt geçişleri arasında TWI ISR `0` gözlemi, gerçek TWI/EEPROM çakışması veya bütün olası kesme sıraları için PASS vermez. Timer1 olayı bazı simülasyon fazlarında gözlenmiştir; yalnız `getButton()` tüketim yarışı için ispatlanan karşıt örnek giderilmiştir. Güç kesintisi/brownout, motor/STOP fiziksel gecikmesi, tüm ISR yolları, gerçek stack tepe, G01–G10 ve ekipman fiziksel kabulü **NOT_RUN/REVIEW** kalır. **EEPROM P0-04: 17/48 REVIEW, 31/48 SERVICE_HOLD; güvensiz eski 48/48 DO_NOT_PROMOTE; PHYSICAL_NOT_RUN; RELEASE_BLOCKED.** GitHub Actions/branch/force-push kullanılmaz. Bir sonraki tek yazılım işi **SOFT-10 STOP/encoder ortak-olay AVR regresyon QA**; yeni kaynak kusuru olmadan ek firmware yaması yok.

## 2026-11-28 — SOFT-10 güncel v1.07 Remote STOP/encoder çakışması: kusur, onarım ve yeniden kabul kapıları

**Tarihsel negatif önce kanıtlandı:** SOFT-09 kaynak blob `cd270a9d0652d272970cc9d5fa791946990a355f` (16 MHz ELF SHA256 `dad1aa54ef30b29d5347ac86a85a2957eeb05f418383d3e3c684ddaa39691905`; 8 MHz `6bf2f24f607c2218d74027568e5a704ddd2deef9363bf9923bce3d613d03bd09`) üzerinde, Remote Hold D5 LOW ile çalışan pump'a D2 encoder düğmesi basıldı. D5 HIGH debounced STOP geldiğinde `in_action=0`, `remote_started=0`, RNG LOW olsa da, eski basışın `Clicked` olayı gerçek AVR `ClickEncoder::service()` tarafından *daha sonra* döndürüldü ve menü 0 işlemine `in_action=true` olarak geri döndü. 16 MHz ve 8 MHz × beş zaman fazında eski firmware **10/10 istenmeyen yeniden START kusuru** gösterdi: **NEGATIVES_CAUGHT**, eski yazılım PASS değil. Modelde STOP'daki STEP yükselişi ile sonda tekrar artan STEP sayısı ve RNG tekrar HIGH gözlendi. Simavr ilk giriş denemelerinde D2 pull-up sürümü input durumunu motor STEP geçişinde bozduğu için GPIO fiziksel temasını **AVR external input pull** (`mask=0x3c`, D2–D5) ile kalıcı olarak modelleme düzeltmesi yapıldı; ilk yanlış pozitif ölçüm kanıt sayılmadı.

**En dar v1.07 üretim düzeltmesi:** Yeni aktif kaynak Git blob `42ee8972a71a08c810d5e67ef7ab039053ba32a6` (yalnız [v1.07 `.ino`](Peristaltic_Pump_Software_v1.07.ino)); `encoder_button_press_start_ms`, `last_start_action_stop_ms` ve `start_action_stop_seen` ile gerçek D2 basış başlangıcı ve menu0 STOP/`exit_action_menu` zamanı izleniyor. `getButton()` SOFT-09 atomik AVR korumasından **sonra**, yalnız bekleyen STOP-öncesi basışa ait `Clicked` ve 1.000 ms sınırlı STOP penceresi filtreleniyor; STOP sonrası gerçekten yeni D2 basışı **engellenmiyor**. Mevcut `getButton()`/Timer1 kütüphanesi, dose/pump hesabı, step/dir/rng pinleri, EEPROM layout'u, donmuş v1.06 29 dosyası ve v1.05/v1.04 referansları değişmedi.

| Güncel SOFT-10 SHA-kilitli gerçek AVR ikilisi | 16 MHz | 8 MHz |
|---|---|---|
| AVR derleme / 30.720 bayt Flash | `PASS / 26.992` | `PASS / 26.988` |
| ELF SHA256 | `6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f` | `e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c` |
| Statik SRAM / 2.048; statik boş | `1.371; 677` | `1.371; 677` |
| Derleyici uyarısı | `22 / REVIEW` | `22 / REVIEW` |
| `LOCAL` STOP, beş faz | `5/5 SIM PASS` | `5/5 SIM PASS` |
| `REMOTE_ONLY` STOP, beş faz | `5/5 SIM PASS` | `5/5 SIM PASS` |
| `REMOTE` STOP + eski encoder, beş faz | `5/5 SIM PASS` | `5/5 SIM PASS` |
| `USB` STOP/encoder ortak olay, beş faz | `5/5 SIM PASS` | `5/5 SIM PASS` |
| `REMOTE_FRESH` yeni D2 basışı, beş faz | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Eski `cd270...` beklenmedik START negatifi | `5/5 CAUGHT` | `5/5 CAUGHT` |

**Yeni 50/50 pozitif ve 10/10 tarihsel negatif ayrımı:** [v107-avr-stop-gate.cjs](tests/v107-avr-stop-gate.cjs), gerçek AVR ikililerini kaynak Git blob'u/ELF SHA256'sı ile sınırlar. [v107-avr-stop-fixture.cpp](tests/v107-avr-stop-fixture.cpp) gerçek header `Gate::save` ve `SafeSetup.confirmAndSave` uygulamalarından yalnız sentetik test EEPROM görüntüsü üretir; testin fiziksel kullanıcı/elektriksel onayının yerine **geçmez**. [v107-avr-stop-probe.c](tests/v107-avr-stop-probe.c) gerçek AVR kodunu upstream simavr `13d4ed32433ad7a37bb757b7e0f7dbb5373396c0` üzerinde sanal PCF8574 ACK/latch, UART seri protokolü ve D2–D5 kalıcı GPIO kontakları ile yürütür; STEP D7, RNG A0, RAM flag'leri ve EEPROM değişimini sınırlar. Beş olay fazı × beş ayrı test modu × iki frekans **50/50 SOFT10_AVR_STOP_ENCODER_COOCCURRENCE SIM PASS**; eski ikililer üzerinde beş faz × iki frekans **10/10 beklenen istenmeyen START negatif yakalandı**. Gerçek STOP gecikmesi, sargı/driver elektriksel durumu ve motor dönmesi bu testin kapsamına girmez.

**Kaynak ve eski testlere dönüş kontrolü:** [v107-safety-gate.cjs](tests/v107-safety-gate.cjs) güncel kaynak SHA ile 8/16 MHz × `-O0/-O2`, **212/212 HOST_CPP PASS** (21 pozitif senaryo ×4 profil =84, ayrıca 32 EEPROM ani-yazma model kesiti ×4 =128) ve **20/20 beklenen mutant FAIL** (5 mutant ×4) verdi. Yeni `remote_stale_click` host senaryosu eski START'ı reddedip yeni START'ı serbest bırakır; `STALE_PRE_STOP_CLICK_UNFILTERED` mutantı bunu yakalayarak testin duyarlı olduğunu gösterdi. SOFT-09 tarihsel **208/208 +16/16** korunur. Güncel v1.07 SHA ile AVR 8/16 MHz derleme **2/2**, ELF ISR envanteri **2/2**, SOFT-06/07 sınırlı simavr ISR/SP ve sanal LCD **2/2**, SOFT-08 doğal EEPROM Save/no-save/bozuk-witness **2/2**, SOFT-09 25 faz ×2 **50/50 yeniden SIM PASS**; eski non-atomic 8 MHz **9/25 Clicked kayıp** tarihsel negatifi yine görüldü. EEPROM son görünüm kaynak oraklıyla **1.024/1.024 bayt** eşleşti, 31 ara görünür geçiş/30 nihai bayt farkı gözlendi. **Bunlar EEPE gerçek yazma süresi veya güç kesintisi kanıtı değil.**

**Sınırlı stack gözlemleri ve dürüst FAIL geçmişi:** Yeni ikilinin statik SRAM'i önceki SOFT-09'a göre **+9 bayt**, Flash **+224 bayt**. Önceki SHA ve SRAM sabitlerini kullanan ilk kapı `STATIC_SRAM_CHANGED` ve daha önceki simavr/heap sınırlarını kullanan kapı `BOUNDED_SIM_OBSERVATION_CHANGED` olarak durdu; **yeni 1.371 bayt SRAM ve gerçek yeni ELF sınırlı SP/heap gözlemi doğrulanarak** yalnız SHA-kilitli yeni beklentiler kayda geçirildi. SOFT-06 2 milyon komut örneğinde her iki frekansta tamamlanmış en düşük simüle SP `0x07fc` ve model SP–heap farkı **417 bayt**; SOFT-07 4 milyon komut sanal LCD yolunda sırasıyla `0x07ce`/`0x07c4` ve model farkı **346/336 bayt**. Bunlar gerçek stack zirvesi, tüm olası ISR yolları, EEPROM ISR overlap, güvenli stack marjı veya fiziksel ürün kabulü değildir. İlk kaynak müdahalesinde `start_action_stop_seen && encoder_button_pending` koşulları yokken mevcut host maketinin ikinci gerçek Clicked START'ı yanlış bastırıldı (**başarısız host ön denemesi**); koşullar eklendikten sonra host ve gerçek AVR regresyonları güncel son kaynakta baştan yeniden geçti.

**Durum ayrımı:** `SOFT10_SIM_PASS=50/50`, `HISTORIC_BUG_NEGATIVE_CAUGHT=10/10`, `HOST_CPP=212/212`, `MUTANTS_CAUGHT=20/20`, `AVR_COMPILE=2/2`, `SOFT09_PHASE_REGRESSION=50/50` **yalnız bu yeni kaynaklı yazılım/derleme kanıtıdır**. `WARNINGS=REVIEW (22/22)`, `EEPROM_P004=17/48 REVIEW + 31/48 SERVICE_HOLD`, eski `48/48 DO_NOT_PROMOTE`; `EEPROM_REAL_EEPE=NOT_RUN`, `POWER_CUT=NOT_RUN`, `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, `REAL_STACK_PEAK=NOT_RUN`, `G01–G10 NOT_RUN`, `PHYSICAL_NOT_RUN`, **`RELEASE_BLOCKED`**. GitHub Actions, yeni branch, force-push veya fiziksel test yapılmadı. **Sıradaki tek güvenli yazılım işi SOFT-11:** v1.07 üretim kaynağına yama yapmadan otomatik `Dose` bitimi ile eşzamanlı eski/yeni encoder ve Remote STOP/START olaylarını hedefli AVR yazılım regresyonuyla ayrıştırmak.

## 2026-11-28 — SOFT-11: otomatik Dose sonu / eski ve yeni encoder / Remote ortak olayları

**Yeni testin kaynak ve sınır tanımı:** Firmware'de hiçbir değişiklik yapılmadı. Aktif v1.07 Git blob `42ee8972a71a08c810d5e67ef7ab039053ba32a6`; önceden SOFT-10'da gerçek AVR derleyicisiyle üretilmiş 16 MHz ELF SHA256 `6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f` ve 8 MHz `e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c` **tekrar doğrulanıp bu oturumda yeniden simüle edildi**. Bu oturumda *yeni AVR derlemesi yapılmadı*; SOFT-10'un önceki `2/2 AVR_COMPILE PASS` kanıtı yalnız tarihsel bağlı kanıttır. Karşıt negatifte SOFT-09 Git blob `cd270a9d...` için eski 16 MHz ELF `dad1aa54ef30b29d5347ac86a85a2957eeb05f418383d3e3c684ddaa39691905`, 8 MHz `6bf2f24f607c2218d74027568e5a704ddd2deef9363bf9923bce3d613d03bd09` kullanıldı. Altı kaynak header ve donmuş v1.06 aynı SHA'larda korundu.

**QA donanım modeli, gerçek sistem değildir:** [v107-avr-dose-fixture.cpp](tests/v107-avr-dose-fixture.cpp) gerçek `Gate::save`, `Gate::boot`, `SafeSetup.confirmAndSave`/`permit` kodlarıyla sentetik dört EEPROM görüntüsü oluşturdu: 8/16 MHz ve Remote Hold/Pulse. Mevcut kaynak hesaplarının sonuç verdiği, kalibrasyon sınırları dahilindeki küçük sayılar (`Volume=2 µL`, `Speed=99,9 mL/min`, `Cal.=20,000 mL/30 tur`) **test için** seçildi; mevcut dozaj/kalibrasyon hesapları değiştirilmedi ve proses sıvısı gerçek hayatta belirsizdir. [Yeni v107-avr-dose-gate.cjs](tests/v107-avr-dose-gate.cjs) aynı simavr `13d4ed32433ad7a37bb757b7e0f7dbb5373396c0` sürümünü, 0x27 sanal I²C ACK/latch, persist D2–D5 GPIO temasını ve gerçek AVR `loop()`/Timer1 olaylarını [genişletilmiş ortak prob](tests/v107-avr-stop-probe.c) üzerinden çalıştırır. Her başarılı Dose tam **2 STEP** sonra, modelde 16 MHz yaklaşık **236 ms**, 8 MHz yaklaşık **239 ms** anında `in_action=0`, `rng_running=0`, fiziksel STEP/RNG port bitleri LOW ve EEPROM bayt farkı `0` olarak kaydedildi. Bunlar simülasyon zamanlarıdır, **T_STOP veya motor gerçek gecikmesi değildir**.

| Yeni SOFT-11 kaynak-kilitli, gerçek AVR komut simülasyonu | 16 MHz | 8 MHz |
|---|---:|---:|
| Remote Hold LOW, tek Dose tamamlanır; yeni temas yok | `1/1 SIM PASS` | `1/1 SIM PASS` |
| D2 basışı Dose bitmeden başladı, `Clicked` sonra geldi; izinsiz tekrar yok | `5/5 SIM PASS` | `5/5 SIM PASS` |
| D5 HIGH teması Dose bitiş sınırında; eski D2 basışı ikinci START yapmaz | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Dose bitiminden sonra **gerçek yeni D2 basışı**, ikinci tam Dose | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Remote Hold bırakıldı ve sonradan yeniden kapandı, ikinci tam Dose | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Remote Pulse yeni kapama kenarı, ikinci tam Dose | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Eski SOFT-09 kodunda bekleyen D2'nin hatalı ikinci Dose negatifi | `10/10 CAUGHT` | `10/10 CAUGHT` |

**Yeni ve eski PASS ayrımı:** 2 adet idle + 10×5 hedefli yeni olay = **`SOFT11_AUTOMATIC_DOSE_COOCCURRENCE=52/52 SIM_PASS`**. Eski SOFT-09 AVR binary'de iki eski-click modu × beş faz × iki frekans = **`HISTORIC_UNWANTED_SECOND_DOSE=20/20 NEGATIVES_CAUGHT`**: ilk Dose 2 STEP ile bittiği halde yeni fiziksel D2 basışı olmadan eski `Clicked` ikinci Dose'u tetikliyor, toplam STEP `2→4` oluyor. Bunlar kaynakta kusurun *varlığını kanıtlayan negatif* testlerdir, eski binary için PASS değildir. Aynı gün SOFT-10 AVR stop kapısı da güncel aynı kaynak/ELF ile **50/50 yeniden SIM_PASS**, eski stop kusuru **10/10 NEGATIVES_CAUGHT**; host gerçek-kaynak regresyon **212/212 PASS**, **20/20 kaynak mutantı yakalandı**. Yeni firmware yaması veya yeni AVR derlemesi yapılmadı.

**İlk keşif yaklaşımı ve sınırlamalar:** İlk dar faz taramasında D2 basışının bazı fazlarda Dose otomatik kapanışından **sonra** başladığı görüldü; yeni basışın ikinci Dose başlatması **doğru/izinli davranıştır**, kusur diye etiketlenmedi. Remote HIGH denemesinin erken fazı, 30 ms debounce geçilmeden ilk Remote kapanışını bozdu; gerçek Dose başlamayan bu deneme nihai kanıt sayılmadı. Nihai olay çizelgesi bu iki belirsizliği ayırır. Remote Hold LOW iken otomatik Dose sonrasında **`remote_started=1` fakat `in_action=0`, STEP/RNG LOW** gözlendi; bu tek başına motorun çalışması veya kusur anlamına gelmez. Yalnız farklı yerel/Remote HW izin profillerinin yorumlanması için `REVIEW`; kapsamı genişletmeden SOFT-12'ye taşınır.

**Açık güvenlik kilitleri değişmedi:** Simavr EEPROM görüntüsü gerçek EEPE yazma süresi/güç kesme/yırtık bayt kanıtı değildir. Sanal LCD gerçek I²C elektrik, driver STEP darbe genişliği, servo/motor, hortum/sıvı ve PLC kabulü değildir. `EEPROM P0-04=17/48 REVIEW +31/48 SERVICE_HOLD`, eski `48/48 DO_NOT_PROMOTE`, `EEPROM_EEPE_REAL=NOT_RUN`, `POWER_CUT=NOT_RUN`, `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, `REAL_STACK_PEAK=NOT_RUN`, `G01–G10 NOT_RUN`, `PHYSICAL_NOT_RUN`, **`RELEASE_BLOCKED`**. `WARNINGS=22/22 REVIEW` önceki AVR derlemesi kanıtıdır, burada yeni derlenmedi. Actions, yeni branch, force-push, gerçek ekipman testi veya mevcut otomasyon değişikliği yapılmadı. **Sonraki tek güvenli yazılım işi SOFT-12:** Hold LOW kalırken Dose tamamlanması sonrası `remote_started` durumunun farklı izin profilleri ve yerel/Remote START/STOP sıralarıyla ilişkisini yeni negatif/pozitif AVR QA ile incelemek; kanıtlanmış yeni kusur olmadan firmware'e dokunmamak.

## 2026-11-28 — SOFT-12: Remote Hold latch ve EEPROM/HW permit kapısı (yalnız yazılım)

**İnceleme sonucu ve gerçek kod sınırı:** `hw-setup-runtime.h` içindeki `SafeSetup<Eeprom>::permit(StartPath path,bool stopRequested)` mevcut hâliyle bütün geçerli `kLocalDose/Pump/Cal`, `kRemoteDose/Pump/Cal`, `kUsbDose/Pump/Cal` türleri için **aynı** koşulları kullanır: `stopRequested=false`, `editing_=false`, `blocked_=false`, EEPROM `kSetupArmAddress=64` için `kSetupArmed=0x6C`, doğrulanmış kayıt ve saat/board uyumu. Birbirinden bağımsız yerel/Remote izinleri **mevcut kodda tanımlı değildir**; hayali ayrı izin profilinde PASS raporlanmadı. `hwMotorAllowed()` `remote_started=true` iken `kRemoteDose` yolunu seçse de bunun `permit` katında ayrı yetki atlaması olduğu **kanıtlanmadı**. Remote Hold LOW kaldığında otomatik Dose tamamlanırken ilk STOP kesitinde `remote_started=1`, `in_action=0`, STEP/RNG LOW gözlemi gerçek-kodun sınırlı simülasyonudur; bu tek başına motor hareketi değildir.

**Kaynak/AVR tekrar kilidi:** Üretim v1.07 `.ino` **değişmedi**, Git blob `42ee8972a71a08c810d5e67ef7ab039053ba32a6`; donmuş v1.06 29/29 dosya ve v1.05/v1.04 korunur. Kullanılan **önceki derlenmiş** gerçek AVR ELF SHA256: 16 MHz `6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f`, 8 MHz `e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c`. Aynı simavr commit'i `13d4ed32433ad7a37bb757b7e0f7dbb5373396c0`. **Bu oturumda AVR yeniden derlenmedi**; eski ELF'ler üzerinde yeni yürütüm ve kaynak-kilitli yeni QA yapıldı.

| Yeni SOFT-12 AVR komut simülasyonu (8/16 MHz) | 16 MHz | 8 MHz |
|---|---:|---:|
| İlk Remote Hold Dose iki STEP'te kapanır; ilk bitişte Hold latch gözlenir | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Sonraki **taze** yerel Clicked ikinci tam 2 STEP Dose yapar; D5 HIGH bırakılınca latch temizlenir | `5/5 SIM PASS` | `5/5 SIM PASS` |
| İki STEP'lik ilk Dose ardından QA-model HW arm baytı `0x6C→0x00` ile geçersizleşir | `5/5 INJECTION OBSERVED` | `5/5 INJECTION OBSERVED` |
| HW izin geçersizken yerel Clicked, ardından D5 HIGH→LOW yeni Remote kapanışı **ek STEP yapmaz** | `5/5 SIM PASS` | `5/5 SIM PASS` |

**Yeni otomatik kapı ve ayırt edici negatif:** [v107-avr-hold-permit-gate.cjs](tests/v107-avr-hold-permit-gate.cjs) aktif/frozen kaynak Git SHA, altı header SHA, gerçek AVR ELF SHA256, simavr ve sentetik [Dose fixture](tests/v107-avr-dose-fixture.cpp) kilitleriyle [ortak AVR probunu](tests/v107-avr-stop-probe.c) çalıştırır. 8/16 MHz × beş faz: **`SOFT12_HOLD_LATCH_FRESH_START=10/10 SIM_PASS`**, **`SOFT12_HW_INHIBIT_DENIES_STEP=10/10 SIM_PASS`**. İkinci grupta 1.024 bayt sanal EEPROM'da yalnız **bir bayt** (HW arm `64`) QA aracı tarafından değiştirilir; hiçbir fiziksel EEPROM yazma kesintisi veya gerçek akım/gerilim testi yapılmaz. Yerel Clicked işleyicisi kısa süreli `in_action=true` durumuna girse bile `hwMotorAllowed()` kontrolü yeni STEP üretilmeden eylemi kapatır; toplam STEP ilk Dose'a ait **iki** olarak kalır. İzni kaldıran QA injeksiyonunu gerçek güç kesme kurtarmasının yerine koyma.

**Kaynak-kilitli host regresyonu:** İki ek `remote_dose_hold_latch` ve `remote_dose_hw_inhibit` pozitif durumuyla 8/16 MHz `F_CPU` × `-O0/-O2` altında **`HOST_CPP=220/220 PASS`** (92 normal kaynak senaryosu +128 yalnız anlık-yazım EEPROM mock sınırı). Altı hedefli kaynak-mutantı ×4 = **`MUTANTS=24/24 CAUGHT`**. Yeni `STALE_REMOTE_LATCH_BYPASSES_HW_INHIBIT` kasıtlı mutantı, `remote_started` bayrağını HW permit çağrısından önceleyerek modelde geçersiz HW arm ile hareket izni açar; `remote_dose_hw_inhibit` testi **4/4 beklenen FAIL** vererek korumanın ayırt ediciliğini gösterdi. Bu mutant **firmware dosyasına yazılmadı**. Önceki SOFT-10 **212/212+20/20**, SOFT-11 **52/52** tarihsel kapsamları değiştirilmedi. Ortak simavr probundaki ek modların regresyonu olarak SOFT-10 **50/50 PASS +10/10 eski negatif**, SOFT-11 **52/52 PASS +20/20 eski negatif** bu oturumda yeniden yürütüldü.

**Karar:** Söz konusu `remote_started` latch durumu, sınanan olaylarda ve mevcut ortak HW permit politikasıyla **yetkisiz STEP oluşturan yeni bir kaynak kusuru göstermedi**. Bu sonuç bütün gelecekteki farklı izin mimarileri veya fiziksel kontakt güvenliğinin onayı değildir; firmware'e hiçbir yama yapılmadı. `P0-04 17/48 REVIEW +31/48 SERVICE_HOLD`, eski güvensiz `48/48 DO_NOT_PROMOTE`, `WARNINGS=REVIEW (önceki AVR derlemesinde 22/profil)`, `EEPROM_REAL_EEPE=NOT_RUN`, `POWER_CUT=NOT_RUN`, `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, `REAL_STACK_PEAK=NOT_RUN`, `G01–G10 NOT_RUN`, `PHYSICAL_NOT_RUN`, **`RELEASE_BLOCKED`** aynen. GitHub Actions, branch, force-push, mevcut otomasyon veya fiziksel test yapılmadı. **Bir sonraki tek güvenli iş SOFT-13:** `millis()` 32-bit sarma sınırında STOP/encoder süresi ve Remote debounce mantığının kaynak-kilitli negatif/pozitif host/AVR QA'sı; kanıt olmadan firmware yaması yok.

## 2026-11-28 — SOFT-13: gerçek AVR komutlarında `millis()` 32-bit sarma testi (QA-only)

**Ayrı yeni yürütüm / eski derleme ayrımı:** Güncel aktif v1.07 `.ino` SHA `42ee8972a71a08c810d5e67ef7ab039053ba32a6`; donmuş v1.06 `.ino` `957f963c1d4f59a04f18a896e9f6c92890061a49` ve 29 dosya korunur. Kullanılan **daha önce SOFT-10'da derlenmiş, burada SHA256 ile yeniden doğrulanmış** iki gerçek AVR ELF: 16 MHz `6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f`, 8 MHz `e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c`. Bu SOFT-13 koşusunda **yeni firmware derlemesi yapılmadı**; AVR komut yürütümü yenidir. Simavr `13d4ed32433ad7a37bb757b7e0f7dbb5373396c0`, gerçek kaynak altı header SHA kilidi ve sentetik `Gate::save`/HW-confirm EEPROM fixture'ları yeniden kullanılır.

**Sarma üretiminin yöntemi:** SOFT-13 [yeni kapısı](tests/v107-avr-millis-rollover-gate.cjs) ve [ortak AVR probu](tests/v107-avr-stop-probe.c) içinde, simüle LCD açılışından 100 ms sonra gerçek Arduino Timer0'nun `timer0_millis` SRAM adresine (ELF `avr-nm` sembolünden doğrulanır) yalnız test kapsamında `UINT32_MAX - (hedefMs-100)` yüklenir. Bu 32-bit RAM değişimi **firmware dosyasına, gerçek EEPROM'a veya gerçek karta yazılmaz**. Timer0 ISR doğal AVR komutlarıyla sayacı artırıp `0`'a sardı; sarma anı araçta her simüle milisaniyede denetlendi. Çok daha sık okuma sırasında ISR'nin 32 bit yazmasının **ara bayt değerleri** ilk gözlemciyi yanıltmıştı (`rollover_observed_ms=0` / ilk kapı `FAIL`); prob örnekleme yöntemi düzeltilip tüm hedefler yeniden doğrulandı. İlk ölçüm başarısızlığı **firmware kusuru veya PASS olarak gösterilmez**.

| Yeni SOFT-13, 5 sarma fazı × saat başına olay modeli | 16 MHz | 8 MHz |
|---|---:|---:|
| Remote STOP + bekleyen eski D2 Clicked (yeni START yok) | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Remote-only STOP, eski Clicked yok | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Remote STOP sonrası gerçek taze D2 Clicked (izinli START) | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Otomatik Dose bitişi öncesi eski D2 Clicked (izinsiz ikinci doz yok) | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Dose bitişi / Remote HIGH ortak-olayı | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Dose bitişi sonrası gerçek yeni D2 Clicked (ikinci tam Dose) | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Dose bitişi sonrası Remote Hold HIGH→LOW (ikinci tam Dose) | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Dose bitişi sonrası Remote Pulse HIGH→LOW (ikinci tam Dose) | `5/5 SIM PASS` | `5/5 SIM PASS` |
| SOFT-09 **eski hatalı** AVR binary'de `remote` + `dose_hold_stale` kasıtlı karşıt negatifleri | `10/10 NEGATIVES CAUGHT` | `10/10 NEGATIVES CAUGHT` |

**Yeni SOFT-13 sonucu:** 2 saat × 8 mod × 5 faz = **`80/80 SIM_PASS`**. İki ayrı eski kusur modu × 5 faz ×2 saat = **`20/20 NEGATIVES_CAUGHT`**, eski `cd270a9d...` kaynağı PASS sayılmaz. Remote taşma hedefleri `1555/1575/1600/1625/1850` model-ms, Dose hedefleri `225/235/245/900/1100`; bütün koşularda gözlenen sarma hedefin ±5 ms içindedir, giriş olaylarının tümü ile sanal LCD I²C ACK'leri görülür ve 1.024 baytlık sentetik EEPROM görüntüsü değişmez. Sınanan STOP sonrası RNG/STEP durdu; gecikmiş eski tıklama yeniden START yapmadı. Gerçek yeni START'ta ikinci Dose yalnız iki STEP daha üretti. `millis()` için host x86 `unsigned long` zaman genişliği AVR'nin 32-bit zamanına eş tutulmadı; **taşma kanıtı 8/16 MHz AVR komut modeline aittir.**

**Ortak prob ve host regresyonu:** Değiştirilen QA probu üzerinde SOFT-10 AVR **50/50 SIM_PASS + 10/10 eski negatif**, SOFT-11 AVR **52/52 SIM_PASS + 20/20 eski negatif**, SOFT-12 AVR Hold latch **10/10 SIM_PASS** + HW izin **10/10 SIM_PASS**; mevcut kaynak-kilitli host kapısı **220/220 PASS** ve **24/24 beklenen mutant yakalaması** tekrar çalıştırıldı. Bu regresyonlarda gerçek AVR ELF'leri veya mevcut host programın ürün mantığı değiştirilmedi.

**Kabul sınırı:** Sanal çevrime göre 3 saniyelik koşuda SRAM sayacı öne alma **gerçek 49,7 günlük çalışma süresi**, brownout, kristal sapması, EEPROM EEPE yazma süresi, gerçek STOP devresi veya fiziksel motor gözlemi **değildir**. Önceki 2/2 gerçek AVR derleme ve 22 uyarı/profil `REVIEW` yalnız kendi kaynak SHA'sına bağlı önceki kanıttır. P0-04 **17/48 REVIEW +31/48 SERVICE_HOLD**, güvensiz eski **48/48 DO_NOT_PROMOTE**, `EEPROM_REAL_EEPE=NOT_RUN`, `POWER_CUT=NOT_RUN`, `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, `REAL_STACK_PEAK=NOT_RUN`, `G01–G10 NOT_RUN`, `PHYSICAL_NOT_RUN`, **`RELEASE_BLOCKED`** korunur. Firmware'e yama yapılmadı; yalnız v1.07 QA/prob ve belgeleri değişti. GitHub Actions, yeni branch, force-push, otomasyon değişikliği ve gerçek ekipman testi yapılmadı. **Bir sonraki tek iş SOFT-14:** UART V2 parser zaman aşımı ve STOP/reset önceliğini, 32-bit sarma çevresinde kaynak-kilitli gerçek AVR UART RX olaylarıyla hedefli yazılım QA'da doğrulamak.

## 2026-11-28 — SOFT-14 UART V2 zaman aşımı/STOP/yeniden senkronizasyon: açık REVIEW_FAIL

**Kaynak/SHA ve yeni test sınırı:** Aktif üretim v1.07 `.ino` `42ee8972a71a08c810d5e67ef7ab039053ba32a6` ve altı header korunmuştur; donmuş v1.06 29/29 blob, v1.05/v1.04 ve EEPROM/doz hesapları değiştirilmedi. Kullanılan gerçek AVR **önceden SOFT-10'da derlenmiş** 16 MHz ELF SHA256 `6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f`, 8 MHz `e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c`. Bunların SHA'ları ve simavr Git `13d4ed32433ad7a37bb757b7e0f7dbb5373396c0` yeniden doğrulandı. SOFT-14 için AVR **yeniden derlenmedi**; yeni yürütüm sadece gerçek ELF komutlarının yazılım simülasyonudur.

**Yeni 32 bit kaynak parser testi:** [v107-usb-rollover-native.cpp](tests/v107-usb-rollover-native.cpp) gerçek `v2-parser.h` ve `p0-02-usb-parser.h` kaynaklarını 5 taşma fazı × 6 protokol olayı (geçerli `p` frame, 40ms timeout ve toparlanma, aynı partide `x` ile STOP, fazladan veri reddi, bozuk CRC sonrası toparlanma, kısmi frame sonrası `x` reset ve yeni kabul) ile derler. `F_CPU=16/8 MHz` × `-O0/-O2`, toplam **`120/120 HOST_CPP PASS`**. Zaman parametresi kaynakta gerçekten `uint32_t` olduğundan x86 `unsigned long` boyuna bağlı değildir. Kaynaktan **yalnız geçici QA kopyası** üzerinde iki kusur-mutantı: `now>=last` ile sarma hesabını bozma ve tam 40ms sınırını 41ms yapma; dört host profili ×2 **`8/8 NEGATIVES_CAUGHT`**. Mutantlar üretim başlığına yazılmadı.

**Gerçek AVR komutlarıyla yeni UART/GPIO/I²C probu:** [v107-avr-usb-rollover-gate.cjs](tests/v107-avr-usb-rollover-gate.cjs) ve [genişletilen ortak prob](tests/v107-avr-stop-probe.c) gerçek `menu=9` akışını sanal encoder ile açar, 9600-baud Arduino `Serial` RX yolunu simavr UART giriş IRQ modeline byte byte verir, simüle `timer0_millis` sayaç değerini `UINT32_MAX` yakınına QA-only RAM enjekte eder; sarma gerçekleşmesini ±5 model-ms ile doğrular. `usb_start`, RNG ve STEP portu ile STEP yükselişlerini, ilk/son START–STOP anlarını, giriş olayları ve sentetik EEPROM bayt farkını kaydeder. Bu model gerçek kablo/UART elektriksel işareti, gerçek 49 gün uptime veya fiziksel motor testinden farklıdır.

| Yeni SOFT-14, 5 taşma fazı × gerçek AVR simülasyonu | 16 MHz | 8 MHz |
|---|---:|---:|
| Geçerli `p` çerçevesi ve sonradan `x` STOP; ek STEP/RNG yok | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Çerçeve sonuna yakın hızlı `x` STOP | `5/5 SIM PASS` | `5/5 SIM PASS` |
| Eksik paket 40ms timeout ve ardından yeni geçerli `p` | `5/5 SIM PASS` | **`0/5 REVIEW_FAIL`** |
| Eksik paket ve geç kalmış bozuk kuyruk; hiçbir START yok | `5/5 SIM PASS` | `5/5 SIM PASS` |
| İlk `p`, kısmi paket + `x` reset, ardından ikinci geçerli `p` | `5/5 SIM PASS` | **`0/5 REVIEW_FAIL`** |
| Tek-bit CRC bozulması reddi, sonradan yeni geçerli `p` | `5/5 SIM PASS` | `5/5 SIM PASS` |

**Açık başarısızlık özetleri:** Toplam **`50/60 AVR_SIM_PASS`**, **`10/60 REVIEW_FAIL`**. Bu koşulda geçerli ikinci komut 8 MHz modelinde beklenen `usb_start` kenarını üretmedi; ilgili 10 koşuda STEP/RNG **pasif** kaldı, ancak bu durum toparlanmanın çalıştığı anlamına gelmez. Taşmasız ek kontrol: 16 MHz timeout/recovery ve reset/recovery **2/2 PASS**; 8 MHz timeout/recovery **1/1 PASS**, reset/recovery **0/1 REVIEW_FAIL**. Yani 8 MHz reset problemi **taşma olmadan da** tekrarlanabilir; tek başına `millis()` kaynak kusuru diye adlandırılamaz. Zaman aşımı sonrası toparlanmada ise 8 MHz taşmasız örnek çalışırken 32-bit enjekte edilen örnekler çalışmadı; daha hedefli UART RX/FIFO/ISR ayrımı gerekiyor. Otomatik kapı bilerek **çıkış kodu 2** ile kapanır: `SOFT14_NOT_COMPLETE`, `DO_NOT_PROMOTE`.

**İlk QA modeli başarısızlığı açık kaydı:** İlk yanlış CRC denemesinde sahte hex `0000` ve arka arkaya aynı seri karakterler kullanıldı; 16 MHz sonraki geçerli paket toparlanması da başarısız göründü. Tek-bit CRC değişimi ile yeniden denendi ve aynı kaynakta 16 MHz/8 MHz ilgili kapsam geçti. Simavr UART enjeksiyonunun tekrarlanan byte/olay sıraya duyarlılığı kesin kök neden olarak ispatlanmadı; bu gözlem **model şüphesi/REVIEW**, gerçek firmware bozukluğu diye sunulamaz. Diğer 8 MHz başarısızlıklarda da aynı ayrım henüz yapılamadı. Hiçbir başarısız koşul PASS paydasına sokulmadı.

**Mevcut kanıtı koruma ve sonraki tek hedef:** Ortak prob ekleri sonrası SOFT-10 **50/50 SIM_PASS +10/10 eski negatif**, SOFT-11 **52/52 SIM_PASS +20/20 eski negatif**, SOFT-12 **20/20 SIM_PASS**, SOFT-13 **80/80 SIM_PASS +20/20 eski negatif**, ayrıca host gerçek-kaynak **220/220 PASS +24/24 mutant yakalaması** bu oturumda tekrarlandı. Eski 2/2 AVR derleme sonuçları **tarihsel bağlı kanıt**; bu iş yeni derleme değildir. EEPROM P0-04 **17/48 REVIEW +31/48 SERVICE_HOLD**, eski 48/48 **DO_NOT_PROMOTE**, gerçek EEPE/kesinti **NOT_RUN**, tüm-yollar ISR/gerçek stack tepe **REVIEW/NOT_RUN**, G01–G10/fiziksel kabul **NOT_RUN**, **RELEASE_BLOCKED** korunur. Firmware yaması, branch, GitHub Actions, force-push ve mevcut otomasyon değişimi yapılmadı. **Sıradaki tek iş SOFT-14R:** 8 MHz UART RX FIFO/ISR olayının ikinci bağımsız simülasyon yöntemiyle gözlenip yazılım parser/reset hattından kesin ayrılması; ancak kanıtlanmış kaynak kusurunda en küçük firmware düzeltmesi ve tam 8/16 MHz kabul kapıları.

## 2026-11-28 — SOFT-14R: UART RX zamanlama yarışı düzeltmesi ve güncel gerçek AVR kabulü

**Tarihsel başarısızlık korunur, güncel kaynağa aktarılmaz.** Önceki `42ee8972a71a08c810d5e67ef7ab039053ba32a6` sketch'in SOFT-14 kapısı 8 MHz timeout/reset toparlanmasında **10/60 REVIEW_FAIL**, taşmasız reset kontrolünde **1/4 REVIEW_FAIL** verdi. Yeni araştırmada gerçek eski 8 MHz ELF işlemci komut izinde `usbDropUntilEmpty` adresi `0x038d`, parser `usbParser` `0x05e5`, AVR koşulsuz overflow dalı `0x4960→0x497e` doğrulandı. Yaklaşık 1730/1760 model-ms anında UART RX kesmesi iki boş-kuyruk kontrolü arasına girince SRAM seri head/tail `head!=tail`, parser n etkin ve *bütçe tükenmemiş* iken overflow dalı parser'ı sıfırlayıp flag'i `0→1→0` yaptı. Bu kök neden, zaman sayacı sarma kusuru değildir; gerçek donanım osiloskop ölçümü de değildir.

**En küçük kaynak değişikliği ve korunmuş sözleşme:** Yalnız v1.07 `case 9` içindeki `if (Serial.available())` ifadesi `if (!budget && Serial.available())` oldu. Artık yeni gelen bayt, bütçe hâlâ varken sonradan işlenmek üzere kuyrukta kalır. Gerçekten 32 okuma tükendiğinde ve UART hâlâ doluysa eski `usbParser.reset(); usbDropUntilEmpty=true; hwForceIdle();` güvenli overflow yolu aynı çalışır. Yeni Git blob `47eb6bfe5ac265771249f363426494f2e589dfa6`; kaynak farkı **yalnız bir koşul satırıdır**. Doz/kalibrasyon formülü, EEPROM biçimi, protokol ve frozen v1.06'nın 29/29 Git blob'u değişmedi.

| Yeni çalıştırılmış kaynak-kilitli kanıt | Sonuç | Gerçek anlamı |
|---|---:|---|
| Arduino AVR-GCC / Arduino CLI 1.6.0 / avr core 1.8.8, gerçek 16 MHz +8 MHz ikilileri | **2/2 AVR_COMPILE PASS** | Firmware yalnız derlendi; kartta yükleme/çalışma yok |
| Flash 16 MHz / 8 MHz | **27020 / 27016 bayt** | 30720 bayt limiti altında |
| Statik SRAM 16 MHz / 8 MHz | **1371 / 1371 bayt; 677 bayt serbest** | Gerçek stack tepe kanıtı değil |
| Yeni 8/16 MHz AVR UART altı mod × beş sarma fazı | **60/60 AVR_SIM PASS** | Sentetik UART RX/STOP, parser ve STEP/RNG gözlemi |
| Yeni 8/16 MHz taşmasız timeout/reset kontrolleri | **4/4 AVR_SIM PASS** | Eski 8 MHz reset başarısızlığının yeni ikilide tekrarlanmaması |
| Yeni ELF ile SOFT-10/11/12/13 STOP/Dose/HW/`millis()` regresyonu | **50/50 +52/52 +20/20 +80/80 = 202/202 AVR_SIM PASS** | Mevcut güvenlik akışlarını yeni kaynakta yeniden yürüttü |
| Eski 8 MHz ELF timeout/reset karşıt negatifleri | **10/10 beklenen FAIL yakalandı** | Eski gerçek kaynak kusuru tekrar üretildi; PASS değildir |
| Eski 8 MHz ELF RAM `usbDropUntilEmpty` + AVR PC olay izi | **2/2 yanlış overflow yakalandı** | Yazılım yarışının kaynağı gözlendi; gerçek UART kablosu değil |
| Yeni gerçek kaynak GCC host 8/16 `F_CPU` × `-O0/-O2` | **224/224 HOST_CPP PASS** | 24 kaynak senaryosu ×4 +128 nominal EEPROM kesinti modeli |
| Geri alınmış eski `if (Serial.available())` dahil 7 kasıtlı kaynak mutantı ×4 | **28/28 beklenen FAIL yakalandı** | Host model yarışa duyarlı; eski hatalı koşulu kabul etmiyor |

**İkili imge doğrulama:** İzole adayda derlenen gerçek ELF'ler ile güncel repo içindeki tek satırlık kaynak yamasıyla yeniden derlenen gerçek AVR ELF'lerinin `.text+.data` FLASH imgesi **bit-bit aynı** çıktı. 16 MHz FLASH SHA256 `7ddfe428ca8363980ecf25eb7c02eec539146e11a15650577486241f838aab10`, 8 MHz `a1d15c884db4f8a6ae5588961537e7e1fb9793ae5dd68da22cbc9dd232f451ab`. Gerçek repo derlemesindeki ELF SHA256 16 MHz `3e5c7377d4bbafb4982dcd3670b51a9a4635a79c1f1f8a11d3b158d196146eec`, 8 MHz `1986d5de842ba6e700801601168977fc70e73b5cb8943b3c88b67fd411e82b7e`. `tests/v107-avr-uart-race-gate.cjs` derlenen *flash byte* SHA'larını kilitler; ELF debug dosya yolları farklı olsa da gerçek AVR komutları farklı değilse test tekrar edilebilir. `tests/v107-avr-compile-gate.cjs` artık güncel `47eb...` kaynak SHA'sını doğrular. Kaynak-kilitli `tests/v107-avr-usb-rollover-gate.cjs` **bilerek tarihsel eski `42ee...` kaynağına bağlıdır**, güncel firmware için kullanılmaz.

**Uyarı ve dış kapsam:** Her AVR profilinde `--warnings all` ile **22 derleyici uyarısı REVIEW**; bunlar yok sayılmadı. Sanal EEPROM anında bayt modeli, gerçek EEPE programlama zamanlaması/power-cut/torn-write kanıtı değildir. Tüm ISR yolları, gerçek stack peak, motor/pompa/sıvı, I²C elektriksel bus ve fiziksel STOP süresi **NOT_RUN/REVIEW**. P0-04 **17/48 REVIEW +31/48 SERVICE_HOLD**, güvensiz eski **48/48 DO_NOT_PROMOTE**, **G01–G10 NOT_RUN, PHYSICAL_NOT_RUN, RELEASE_BLOCKED** korunur. Tek `main`, `[skip ci]`; GitHub Actions, branch, force-push, Work/Codex, mevcut otomasyon değişikliği veya fiziksel test yok. **Sıradaki tek yazılım hedefi SOFT-15:** gerçek 32-bayt bütçe bitimi, RX FIFO taşması ve STOP önceliği için hedefli farklı IRQ enjeksiyon fazları; kusur ispatlanmadan yeni yama yok.

## 2026-11-29 — SOFT-15: gerçek AVR kodunda 32-bayt USB işleme bütçesi ve sentetik RX halkası

**Kaynak/ikili kilidi:** Aktif v1.07 `.ino` Git blob **`47eb6bfe5ac265771249f363426494f2e589dfa6`**, donmuş v1.06 `.ino` `957f963c1d4f59a04f18a896e9f6c92890061a49`. SOFT-14R'de derlenmiş gerçek AVR 16/8 MHz `.text+.data` imgesi, **aynı SHA256** `7ddfe428ca8363980ecf25eb7c02eec539146e11a15650577486241f838aab10` / `a1d15c884db4f8a6ae5588961537e7e1fb9793ae5dd68da22cbc9dd232f451ab` ile bu yeni kapıda tekrar doğrulandı. Bu SOFT-15 AVR simülasyon yürütümü için **yeniden firmware derlenmedi**; tarihsel **2/2 gerçek AVR_COMPILE PASS** yeni derleme gibi gösterilmez. Yalnız test aracı değişti; v1.07 firmware `.ino`, altı header, v1.06 donmuş 29/29, v1.05/v1.04 ve hesaplamalar değiştirilmedi.

| Bu oturumda çalıştırılan yeni kanıt | Sonuç | Sınır |
|---|---:|---|
| AVR 16 MHz, RX halka 31/32/33/63 bayt, 3 enjeksiyon fazı | **12/12 SIM PASS** | Kaynak-kilitli gerçek AVR komutları, ancak SRAM'a QA yüklemesi |
| AVR 8 MHz, RX halka 31/32/33/63 bayt, 3 enjeksiyon fazı | **12/12 SIM PASS** | 31/32 dolulukta overflow yok, 33/63'te fail-closed |
| İki AVR profili × `x` STOP'un 0/15/30/45/60 halka konumu | **10/10 SIM PASS** | Taşma sırasında STOP görünmese bile çıkış güvenli IDLE |
| İki AVR profili × tam geçerli START + aynı kuyrukta `x` ×5 faz | **10/10 SIM PASS** | START kuyruk boşalmadan tutulur, STOP bekleyen START'ı iptal eder |
| Her senaryoda yük boşalması, **sonraki gerçekten yeni START**, sonra `x` | **44/44 içinde PASS** | Sentetik EEPROM farkı 0; yazılım bayrakları/STEP/RNG gözlemi |
| Güncel gerçek `setup()/loop()` host kapısı 8/16 MHz × `O0/O2` | **248/248 PASS** | 30 kaynak koşulu×4 +128 önceki nominal EEPROM ani-yazım modeli |
| 9 kasıtlı host kaynak mutantı, iki yeni sınır/overflow negatifi dahil | **36/36 beklenen FAIL yakalandı** | Üretim kaynak kusuru değil; yanlış uygulama karşıt testi |
| SOFT-15 sonrası mevcut gerçek UART IRQ/STOP/doz/HW/millis ortak AVR regresyonu bu oturumda yeniden çalıştırıldı | **60/60 UART +4/4 taşmasız +202/202 güvenlik SIM PASS** | Güncel `47eb...` FLASH, iki frekans; fiziksel değil |
| Tarihsel kusurlu 8 MHz kaynak ve PC/RAM karşıt izlemesi yeniden yürütüldü | **10/10 negatif FAIL +2/2 yanlış overflow yakalandı** | Eski kusura PASS verilmedi |

[SOFT-15 AVR kapısı](tests/v107-avr-uart-budget-gate.cjs), [ortak AVR probu](tests/v107-avr-stop-probe.c), [gerçek-kaynak host kapısı](tests/v107-safety-gate.cjs) ve [görev günlüğü](V107_TASKS.md) birlikte denetlenmelidir. AVR kapısı Arduino AVR core `1.8.8` `HardwareSerial` nesnesinin `Serial` sembolü ve **64 bayt fiziksel olmayan RAM halkasında kullanılabilir 63 bayt** düzenine dayalı QA yüklemesi yapar; 32 işleme limiti gerçek derlenmiş v1.07 kodu içindedir. Enjeksiyon fazları farklı AVR çevrimlerinden geçirilir; bu **UART elektrik hattı / gerçek RX ISR / DOR bayrağı / baud kaynaklı düşme ölçümü değildir**. Önceki SOFT-14R kapısındaki gerçek emülatör UART IRQ girişi **60/60 tarihsel AVR_SIM PASS** ayrı kanıt olarak korunur.

**İlk başarısızlık gizlenmedi:** İlk AVR oraklı, `valid START + x` aynı kuyrukta iken START'ın anlık da olsa kabul edilmesini yanlış bekledi ve **16 MHz faz 0 testinde 1/1 FAIL** verdi. Mevcut `p0-02-usb-parser.h` arayüzünün `heldValid_`/`tick()` sözleşmesine göre **tamamlanan START, kuyruk boşalmadan uygulanmaz; `x` onu iptal eder**. Yalnız QA beklenen olay sayısı düzeltildi; gerçek firmware/header aynı kaldı, son tekrar iki frekansta **44/44 PASS** oldu. Kaynakta yeni kanıtlanmış kusur olmadığı için yama yapılmadı.

**Kapanmayan kabul:** Gerçek UART RX overruns/`DOR`, UART hattındaki STOP gecikmesi, motor STEP ve I²C elektrik ölçümü **PHYSICAL_NOT_RUN**. AVR komut simülasyonu donanım tepkisinin PASS'i değildir. Gerçek EEPROM `EEPE`/torn-write/güç kesintisi **NOT_RUN**, P0-04 **17/48 REVIEW +31/48 SERVICE_HOLD**, güvensiz eski **48/48 DO_NOT_PROMOTE**, bütün ISR yolları ve gerçek stack peak **REVIEW/NOT_RUN**, **G01–G10 NOT_RUN, RELEASE_BLOCKED**. Mevcut saatlik otomasyon, GitHub Actions, branch ve politika belgeleri değiştirilmez. **Tek sonraki yazılım işi SOFT-16:** bağımsız simavr UART IRQ/UDR alım ve kayıp sayacını farklı gönderim aralıkları/IRQ fazlarında ölçüp yeni bir kaynak kusuru çıkmadıkça yalnız QA raporlamak.

## 2026-11-29 — SOFT-16: bağımsız UART IRQ/FIFO bayt kaybı sayımı, STOP modeli ve açık REVIEW

**Kaynak durumu:** v1.07 gerçek `.ino` blob'u **`47eb6bfe5ac265771249f363426494f2e589dfa6`** değişmedi; donmuş v1.06 29/29 ve v1.05/v1.04 değişmedi. [Bağımsız SOFT-16 UART IRQ kapısı](tests/v107-avr-uart-irq-accounting-gate.cjs), 8/16 MHz **SOFT-14R'den kalan** gerçek AVR FLASH SHA256 imgesini, simavr Git commit'ini ve altı donmuş header'ın SHA'larını doğruladı. Bu turda **yeni AVR firmware derlenmedi**, gerçek UART hattı veya motor test edilmedi. Simavr'ın **ayrı 64-byte sanal UART input FIFO** yapısı incelendi; gerçek AVR `Serial` nesnesinin 64-byte RAM RX halkasıyla karıştırılmadı.

| Yeni yürütülen model/senaryo | 16 MHz | 8 MHz | Kanıtın anlamı |
|---|---:|---:|---|
| 96 `'z'` byte + STOP + taze geçerli START/STOP; `0/1/2/3 ms` sanal IRQ aralığı ×3 faz | **12/12 SIM PASS** | **12/12 SIM PASS** | Her koşuda STEP/RNG yeni geçerli START dışında yeniden çalışmadı |
| 0 ms sanal yoğun girişte **132 gönderilen** bayttan `99 stored/read`, `33 lost`; `DOR=1`, `XOFF=1` | **3/3 gözlendi** | **3/3 gözlendi** | simavr input FIFO overrun; bu 9600-baud fiziksel test değil |
| 1/2/3 ms sanal aralıklarda `132 sent =132 stored =132 read`, `DOR=0` | **9/9 PASS** | **9/9 PASS** | Sanal simavr verisi kaybolmadan tam çevrim yaptı |
| Yalnız boşluk (`' '`) içeren 96-bayt **0 ms** yoğun giriş, hemen ardından `x` STOP | **3/3 karşıt model-negatifi** | **3/3 karşıt model-negatifi** | `114 sent`, `80 stored/read`, **34 lost; `x` kayboldu; `usb_stops=0`, `usb_start=1`, STEP artmaya devam etti** |
| Aynı yalnız-boşluk testi **3 ms** aralıklı girişle | **3/3 STOP kontrol PASS** | **3/3 STOP kontrol PASS** | `114 sent/stored/read`, `DOR=0`, `usb_stops=1`, STEP durdu |
| Gerçek kaynak host RX ring'ine **63 boşluk** birikmesi ve eski senaryolar | **252/252 host toplam PASS** | **36/36 mutant yakalandı** | Aynı kaynakta 32-okuma bütçe aşımının fail-closed yolu; 31 senaryo×4 +128 nominal EEPROM modeli; AVR simavr input FIFO kaybından bağımsız |

**Kritik dürüst ayrım:** Gerçek firmware'de bir kez *gelen* `x`, `perpompa_usb::Parser` tarafından STOP olarak uygulanır. Ancak simavr'daki **anlık 0 ms** olağandışı 96-bayt yük, firmware'in `Serial` ringine erişmeden sanal UART FIFO'da baytları düşürmüştür. Öncesindeki boşluk baytları parser'da `kNone` olduğundan herhangi bir hata/STOP üretmemiş ve kaybolan `x`'in ardından sanal motor STEP hareketi sürmüştür. Bu **sınırlı, tekrarlanabilir model karşıt örneği** güvenlik açısından **`REVIEW / MODEL_STOP_LOSS`** durumuna alınır; **fiziksel UART 9600 baud, gerçek `DOR0` zamanlaması veya gerçek cihaz STOP kusuru olarak PASS/FAIL ilan edilmez**. Mevcut üretim kaynağına fiziksel karşılığı kanıtlanmadan yama/refactoring yapılmaz. Ayrı hardwired STOP ve gerçek UART overrun kabulü hâlâ açık güvenlik önkoşullarıdır.

**Bu oturumda tamamlanan geri dönüş regresyonu:** Ortak AVR probu genişletildikten sonra SOFT-15 **44/44 AVR RX-ring SIM PASS**, güncel kaynak/ELF SOFT-14R **60/60 UART SIM +4/4 taşmasız kontrol +202/202 STOP/Dose/HW/`millis()` regresyon SIM PASS** yeniden çalıştırıldı. Tarihsel kusurlu 8 MHz ELF'de **10/10 beklenen negatif +2/2 PC/RAM yanlış overflow izi** yine yakalandı. Yeni host **252/252 PASS +36/36 mutant** olarak yürütüldü. Başarısız ilk SOFT-16 QA senaryosunda probun 3000 ms kesme zamanı son STOP `+500ms` gözlemini kaçırdığı için **exit 2** oluştu; yalnız QA test zamanlaması `2500→2360 ms` düzeltilip yeniden PASS alındı, kaynak kusuru olarak sunulmadı.

**Kabul ve regresyon kilidi:** Host anlık EEPROM kesinti modeli gerçek EEPE/süre/power-cut kanıtı değildir. SOFT-16'nın `6/6 MODEL_STOP_LOSS` negatifleri **REVIEW** olmaya devam eder; eski regresyonların PASS olması bu riski kapatmaz. P0-04 **17/48 REVIEW +31/48 SERVICE_HOLD**, eski **48/48 DO_NOT_PROMOTE**, `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, `REAL_STACK_PEAK=NOT_RUN`, `G01–G10 NOT_RUN`, `PHYSICAL_NOT_RUN`, **`RELEASE_BLOCKED`** değişmez. GitHub Actions, yeni branch, force-push, fiziksel ekipman ve mevcut otomasyon zamanlaması kullanılmadı. **Sıradaki tek güvenli yazılım işi SOFT-17:** bu simavr 0 ms STOP-kaybı negatifinin gerçek 9600-baud/ISR zamanlama sınırlarında oluşabilirliğini bağımsız doğrulamak; gerekirse kabul kriteri veya en küçük kaynak düzeltmesi için kanıt toplamak.

## 2026-11-29 — SOFT-17: 9600/8N1 1042 µs AVR UART alımı, düşük hızlı STEP/STOP ve QA onarımı

**Gerçek kaynak kilidi:** v1.07 `.ino` Git blob **`47eb6bfe5ac265771249f363426494f2e589dfa6`**, donmuş v1.06 `.ino` **`957f963c1d4f59a04f18a896e9f6c92890061a49`** ve tüm altı ortak header sabittir; simavr sürümü Git **`13d4ed32433ad7a37bb757b7e0f7dbb5373396c0`**. SOFT-14R'den kalan 16 MHz FLASH **27020 byte / SHA256 `7ddfe428ca8363980ecf25eb7c02eec539146e11a15650577486241f838aab10`**, 8 MHz FLASH **27016 byte / SHA256 `a1d15c884db4f8a6ae5588961537e7e1fb9793ae5dd68da22cbc9dd232f451ab`** yeniden SHA ile doğrulanarak çalıştırıldı. **Yeni derleme = NOT_RUN**; üretim firmware yaması **YOK**.

| SOFT-17 bu tur yeni çalıştırılmış kaynak/FLASH-kilitli test | 16 MHz | 8 MHz | Ölçülen/korunan durum |
|---|---:|---:|---|
| 1000 nominal PUMP + 1042 µs takvimde tek `x` + taze START/STOP, 5 faz | **5/5 SIM PASS** | **5/5 SIM PASS** | Giriş/IRQ/RX ring/read eşit; STOP sonrası STEP yok |
| 79 geçerli yavaş PUMP + aynı tek `x`, 5 faz | **5/5 SIM PASS** | **5/5 SIM PASS** | `pump()` yarı periyot yaklaşık 15,8 ms; sanal STOP tepki tavanı yaklaşık 32 ms; fiziksel süre değildir |
| 96 boşluk + `x`, 1042 µs giriş aralığı, nominal hız, 5 faz | **5/5 SIM PASS** | **5/5 SIM PASS** | Tüm 132 bayt alındı/okundu, STOP normal işlendi |
| 96 boşluk + `x`, yavaş hız, 5 faz | **5/5 SIM PASS** | **5/5 SIM PASS** | 130/130 alındı/okundu; 32 byte işlem bütçesi dolduğunda `x` henüz gelmeden **fail-closed STOP** |
| 96 geçersiz `z` + `x`, yavaş hız, 5 faz | **5/5 SIM PASS** | **5/5 SIM PASS** | 130/130 alındı/okundu; bozuk frame RED/REJECT veya fail-closed ile STEP durdurdu |
| **SOFT-17 toplam yeni AVR_SIM** | **25/25 PASS** | **25/25 PASS** | **50/50**, sanal RX halka peak **36 byte**, simavr `DOR/XOFF=0`, sent/stored/read eşit, EEPROM diff=0, STOP–yeni START arası STEP=0 |
| **Karşıt kaynak/ELF kimlik kilidi** | Eski 8 MHz ELF kullanıldı | **1/1 beklenen `FLASH_SHA_CHANGED` exit 2** | Kötü tarihsel ELF'ye yeni SOFT-17 PASS verilmedi |

**Kanıtın sınırı:** [SOFT-17 gerçek AVR komut kapısı](tests/v107-avr-uart-wire9600-gate.cjs), [ortak prob](tests/v107-avr-stop-probe.c), simavr IRQ enjeksiyonuna CPU çevrimleri cinsinden **1042 µs** aralık verir. Fiziksel 8N1 9600-baud yaklaşık **1041,67 µs/byte** sürer; simavr'ın UART iç zamanlama/tampon modeli gerçek USART register dalga biçimi ve elektriksel edge değildir. Bu 50/50 **sınırlı model PASS** gerçek ATmega328P `DOR0` kaybının her ISR fazında imkânsız olduğunu, fiziksel STOP latency `T_STOP_MAX` koşulunu veya donanım güvenliğini kanıtlamaz. 0 ms'lik SOFT-16 model-negatifi **6/6 `MODEL_STOP_LOSS=REVIEW`** olarak ayrıca korunur. Gerçek UART donanım RX taşması, Timer1/TWI ISR çakışması, hattaki STOP kesilmesi ve motor STEP fiziksel ölçümü **NOT_RUN**.

**Başarısız QA denemeleri ve onarım:** İlk SOFT-17 oraklı geçerli `@2|p|79|0` CRC çerçevesini nominal `1000` ile aynı byte sayısında beklediği için **exit 2** verdi; ilk sayım **131→130** düzeltildi. Sonraki beklenti tüm STOP olaylarının `x` girişinden sonra olmasını zorunlu kılıp yavaş hızda mevcut **erken kuyruk fail-closed** durumunu FAIL gördü; güvenli erken duruş ve geç gelen `x` ayrı gözlendi. 8 MHz bozuk girişte parser RED/REJECT veya RX işlem bütçesiyle güvenli durma farklı fazlarda görülebildiği için tek bir halka-tepe eşiği yerine güvenlik sonucu ve ilgili gerçek alternatif yol sınandı. Her birinde **yalnız QA kapısı düzeltildi**, `47eb...` firmware ve 29/29 v1.06 **korundu**; son kapsam **50/50 PASS**. İlk başarısızlıklar hiçbir zaman firmware kusuru veya üretim PASS'i olarak sunulmaz.

**Yeni çalıştırılan tamamlayıcı kapılar:** gerçek-kaynak host **252/252 PASS**, kasıtlı negatif kaynak mutantları **36/36 yakalandı**, SOFT-16 UART IRQ **24/24 SIM PASS**, 3 ms STOP kontrolü **6/6 SIM PASS**, 0 ms STOP kaybı modeli **6/6 beklenen negatif/REVIEW**, SOFT-15 RX ring **44/44 SIM PASS**. Ortak prob değişikliği nedeniyle SOFT-14R güncel ELF ve önceki güvenlik regresyonu **60/60 UART SIM +4/4 kontrol +202/202 STOP/Dose/HW/millis SIM PASS** ve eski kusurlu kaynak karşıtları **10/10+2/2 yakalandı** olarak ayrıca doğrulanır. Bunlar güncel turda yeniden çalıştırılmış testtir; SOFT-14R'nin **2/2 Arduino AVR derleme PASS** ve daha önceki test sayıları **tarihsel** kalır.

**Sabit kabul kilidi ve tek yeni iş:** P0-04 **17/48 REVIEW +31/48 SERVICE_HOLD**, eski **48/48 DO_NOT_PROMOTE**, gerçek EEPE/torn-write/power-cut **NOT_RUN**, bütün ISR yolları ve gerçek stack tepe **REVIEW/NOT_RUN**, fiziksel UART/STEP/STOP ve `G01–G10` **NOT_RUN**, **RELEASE_BLOCKED**. Saatlik otomasyonun periyodu, GitHub Actions, branch, root politika, v1.06 ve firmware mimarisi değişmedi. Kanıtlanan yeni üretim kaynak kusuru **YOK**. **TEK_SONRAKI_IS = SOFT-18:** USART RX ISR ile Timer1/TWI kesme pencerelerinin 9600-baud kayıp/doğrulama sınırlarını gerçek AVR komut modeli üzerinden ayrıştırmak; kusur ispatlanırsa küçük yama + karşıt/regresyon testi.

## 2026-11-29 — SOFT-18: Wire TWI ISR'sinde sonsuz STOP beklemesi kaynak onarımı ve AVR karşıt testi

**Kaynak kanıtı:** Pinned Arduino AVR core **1.8.8** `libraries/Wire/src/utility/twi.c:48–56` içinde varsayılan `twi_timeout_us=0`. `:409–433` içinde `twi_stop()` TWI `TWSTO` bitinin sıfırlanmasını bekler; `twi_timeout_us==0` iken gerçek AVR disassembly `twi_stop+0x2a` döngüsü **sınırsız**, bu yol `__vector_24` TWI ISR'sinden çağrılır. Kesme sırasında global I-bit kapalı kaldığında 9600 baud `__vector_18` UART RX ISR çalışamaz. Bu kaynak davranışı kanıtlandı, fakat gerçek cihazda `TWSTO` takılma olayı **fiziksel olarak ölçülmedi**.

**Minimal üretim düzeltmesi:** Yalnız v1.07 `.ino` içinde `Serial.begin(BAUD)` ile `lcd.begin()` arasına AVR hedefinde `Wire.setWireTimeout(1000, true)` eklendi. Mevcut Arduino Wire core'un `twi_setTimeoutInMicros` ve `twi_handleTimeout`/reset yolu kullanıldı; ISR/USB parser mimarisi, EEPROM formatı, STEP/DIR davranış sözleşmesi, doz/kalibrasyon hesabı, v1.06 **29/29** dosyası değişmedi. Aktif Git blob **`47eb6bfe5ac265771249f363426494f2e589dfa6` → `cac6a6388dce0f35472159e4e82e1d4ffa21a2af`**. Configürasyon `1000 µs` yalnız yazılımda sınanmıştır; gerçek I²C backpack clock-stretching, kablo/EMI ve MOTOR STOP kabulü değildir.

| SOFT-18 yeni çalıştırılmış test | 16 MHz | 8 MHz | Kabul sınırı |
|---|---:|---:|---|
| Güncel kaynak Arduino AVR CLI 1.6.0/core 1.8.8 derlemesi | **1/1 PASS** | **1/1 PASS** | FLASH **27052/27048**, SRAM **1371/2048**, statik boş **677**, 22/profil warnings REVIEW |
| Güncel ELF'de normal geçerli yavaş PUMP + tek `x` + taze START→STOP, 5 UART fazı | **5/5 AVR_SIM PASS** | **5/5 AVR_SIM PASS** | Model ISR/RX halka/STEP/RNG ve sanal EEPROM farkı 0 |
| Güncel ELF'de çalışan USB PUMP sırasında yapay `TWSTO` asılı LCD TWI ve yeni STOP | **5/5 AVR_SIM PASS** | **5/5 AVR_SIM PASS** | Timeout handler görüldü, yeni START ve STOP işledi; tüm 34 bayt ringe yazıldı/okundu, EEPROM diff 0 |
| Güncel ELF'de `1042 µs` aralıklı 96 bayt UART akışı **sırasında** yapay TWI kilidi, 5 faz | **5/5 AVR_SIM PASS** | **5/5 AVR_SIM PASS** | 132/132 alınan/okunan byte, kuyruk veya parser fail-closed, sonra yeni START→STOP; RXC→ISR gecikmesi tavanı 1365,1 µs MODEL_REVIEW |
| Eski `47eb...` kaynak/FLASH ELF aynı yapay asılı TWI negatifinde | **5/5 beklenen negatif yakalandı** | **5/5 beklenen negatif yakalandı** | TWI STOP ISR'den çıkamadı; `usb_start=1`, `usb_stops=0`, seri `x` ringe girmedi, I-bit uzun süre kapalı |
| Yeni kaynak gerçek AVR karşıt kapısı toplam | **20/20 sınırlı model** | **20/20 sınırlı model** | **10 normal +10 düzeltilmiş fault +10 eşzamanlı UART PASS +10 tarihsel kaynak MODEL_NEGATIVE_CAUGHT** |

**Gerçek komut/ISR ölçümü:** [SOFT-18 TWI timeout ve negatif kapısı](tests/v107-avr-twi-stop-timeout-gate.cjs) aynı [ortak simavr probuyla](tests/v107-avr-stop-probe.c) 8/16 MHz **gerçek AVR ELF ve FLASH SHA** kilitlerini, `Serial` ring head/tail, `__vector_18` USART RX, `__vector_13` Timer1 ve `__vector_24` TWI vektör PC/RETI izlerini ölçtü. `TWSTO` yalnız QA sırasında TWI STOP okuma döngüsünde 1'e zorlandı; LCD yeniden çizimi sentetik olarak tetiklendi. Yeni firmware'de fault→timeout yolu **10/10**, ölçülen en yüksek fault bekleme yaklaşık **1441 µs**, en uzun I-bit kapalı pencere **1501,8 µs**; tek STOP UART alımı **34/34** ve STOP sonrası beklenmedik STEP **0**. Eşzamanlı 96 bayt `1042 µs` akışında ek **10/10**, 132/132 RX alımı, tampon tepe en çok 42 bayt ve tüm güvenli kapanma/yeniden START kontrolleri PASS. **8 MHz faz 3 ilk QA oraklı `RXC→RX_ISR <bir karakter süresi` diye yanlış sert bir sınır uygulayıp FAIL verdi; gözlenen en uzun gecikme `1365,1 µs` idi.** Gerçek ATmega328P donanımının iki karakterlik RX alanı ve sıfır model byte kaybı ayrı değerlendirilerek orakl **iki karakterden kısa** sınıra geçirildi ve 10/10 yeniden PASS oldu. Bu gecikme **MODEL_REVIEW** kalır; gerçek DOR/elektriksel kabul veya tüm ISR yolları PASS'i değildir. Eski kaynak bu kontrollü fault modelinde döngüden çıkamadığından 10/10 **MODEL_NEGATIVE**'dir, son kullanıcı ürün hatası sayısı değildir.

**Güncel kaynak tam geri dönüş regresyonu:** SOFT-17 9600-baud AVR model kapısı **50/50 SIM PASS**, SOFT-16 UART IRQ **24/24 SIM PASS**, SOFT-16 0 ms sanal STOP kaybı **6/6 MODEL_NEGATIVE=REVIEW**, 3 ms STOP kontrolü **6/6 PASS**, SOFT-15 RX ring **44/44 SIM PASS**, SOFT-14R UART **60/60 SIM PASS +4/4 kontrol** ve STOP/Dose/HW/millis **202/202 AVR_SIM_REGRESSION PASS**, tarihsel kusurlu ELF **10/10+2/2 NEGATIVE_CAUGHT**. Gerçek-kaynak host **252/252 PASS +36/36 mutant yakalandı**; nominal EEPROM host subset'i yalnız immediate-write modelidir. Önceki v1.07 `47eb...` kaynak ve SOFT-14R AVR derleme 2/2 **tarihsel PASS** olarak ayrı saklanır. Yeni ELF FLASH 16 MHz **SHA256 `69ee40249306f56741bc5219ec6e6d9eae8d20fd719d6246cf4f1246e8e1b79f`**, 8 MHz **`fec3682e05ad72eeed5194513aae300af883ed5249eefb9ed1c569f27594ae5f`**; gerçek Arduino CLI derlemesi bu oturumda **yeniden 2/2 PASS**.

**İlk negatif/QA başarısızlıkları silinmedi:** İlk yerel fixture çağrısında sentetik 16 ve 8 MHz EEPROM dosyaları ters verilince yetkili board uyumsuzluğu nedeniyle **0 STEP / exit 2** oluştu; fixture sırası doğru eşlenerek tekrar PASS elde edildi. İlk SOFT-18 kabul kapısı, ISR içinde takılma sırasında henüz kapanmamış I-bit-mask penceresini sayaç maksimumuna dahil etmediğinden **`HISTORIC_NEGATIVE_NOT_CAUGHT` exit 2** verdi. Ölçüm aparatı bu açık kalan zaman penceresini sonunda sayacak biçimde düzeltildi; negatifler **10/10** yakalandı. Bunlar yanlış/eksik QA ölçüm hatalarıdır; üretim yazılımına yeni bir başarısızlık olarak sunulmadı.

**Açık güvenlik kabulleri:** Yeni timeout **sonsuz beklemeyi sonlu modele indirdi**, ancak modelde **1,50 ms** maskeleme ve **1,365 ms RXC→ISR gecikmesi** hâlâ yaklaşık bir 9600-baud 8N1 karakterinden uzundur; her fiziksel RX fazında sıfır kayıp **kanıtlanmadı**. Gerçek I²C hatası, fiziksel STOP zinciri ve `T_STOP_MAX` **NOT_RUN/NOT_DEFINED**, tüm ISR yolları ve gerçek stack peak **REVIEW/NOT_RUN**, gerçek EEPE/güç kesintisi **NOT_RUN**, P0-04 **17/48 REVIEW +31/48 SERVICE_HOLD**, eski **48/48 DO_NOT_PROMOTE**, `G01–G10 NOT_RUN`, **`RELEASE_BLOCKED`**. GitHub Actions, yeni branch, force-push, saatlik otomasyonun sıklığı, kilitli politika ve v1.06 **değişmedi**. **TEK_SONRAKI_IS = SOFT-19**: statik ISR stack grafı ve sınırlı yüksek-su-izi karşıt testlerinin hazırlanması; fiziksel PASS verilmez.

## 2026-11-29 — SOFT-19: güncel kaynakta statik ISR yolları ve sınırlı AVR stack yüksek-su-izi

**Bu bölüm yeni yürütülen SOFT-19 testleridir; SOFT-05/06/07'nin önceki `0x07FC` SP ve eski ELF kilitleri tarihsel olarak kalır.** Üretim `.ino` ve header'lar **değişmedi**: aktif Git blob **`cac6a6388dce0f35472159e4e82e1d4ffa21a2af`**, dondurulmuş v1.06 `.ino` **`957f963c1d4f59a04f18a896e9f6c92890061a49`**, altı header aynı blob. Güncel kaynak yeniden Arduino CLI 1.6.0/AVR core 1.8.8 ile iki profilde derlendi; 16 MHz FLASH **27052**, 8 MHz **27048** bayt, SRAM **1371/2048**, statik boş **677**, her profilde 22 uyarı **REVIEW**. FLASH `.text+.data` SHA256: 16 MHz **`69ee40249306f56741bc5219ec6e6d9eae8d20fd719d6246cf4f1246e8e1b79f`**, 8 MHz **`fec3682e05ad72eeed5194513aae300af883ed5249eefb9ed1c569f27594ae5f`**.

| Kaynak-ELF kilitli yeni SOFT-19 ölçümü | 16 MHz | 8 MHz | İspat sınırı |
|---|---:|---:|---|
| Derlenmiş 5 güçlü ISR vektörü (`13,16,18,19,24`) ve doğrudan çağrı/tail-`jmp` erişimi | **PASS**, 16 sembol | **PASS**, 16 sembol | 3 ayrı dolaylı `icall` hedefinin bütün olası pointer mutasyonları **REVIEW** |
| Timer1 ISR `0x0100/01` callback → `timerIsr()`, TWI ISR `0x035B/C` ve `0x035F/60` callback yuvaları | **1 + 2** tanımlı dolaylı çağrı | **1 + 2** tanımlı dolaylı çağrı | Timer1 hedef adresi `setup()` içindeki word-adres `×2` makine komutuyla doğrulandı; alias/çalışma zamanı hedef kümesi **kapalı değil** |
| Normal yerel/Remote, UART `x`, eşzamanlı UART/TWI arızası, 5 fazlı gerçek AVR ELF yürütümü | **17/17 SIM PASS** | **17/17 SIM PASS** | Tam fiziksel LCD, UART, tüm ISR kesişimleri ve gerçek donanım stack tepe **NOT_RUN** |
| Doğal GPIO encoder menüsünden `Cal. 1000→1001 Save`, `NO_SAVE`, bozuk witness `SERVICE_HOLD` | **3/3 SIM PASS** | **3/3 SIM PASS** | Sanal EEPROM 1.024/1.024 orakl eşleşmesi; EEPE fiziksel zaman/güç kesintisi **NOT_RUN** |
| 20 test yolu birleşik simüle minimum SP / RAMEND `0x08FF` altına inilen en yüksek mesafe | `0x0765` / **410 bayt** | `0x0763` / **412 bayt** | Yalnız gözlenen AVR komut yolları; **gerçek/yol-geneli stack peak değildir** |
| Anlık SP ile `max(_end,__brkval)` arasındaki en dar **gözlenen** model farkı | **241 bayt** | **239 bayt** | `677` statik boş SRAM ile karıştırılmaz; yedek bellek marjı ürün gereksinimi tanımlı değil |

**Test tasarımı:** [Güncel SOFT-19 kapısı](tests/v107-avr-isr-stack19-gate.cjs), gerçek iki AVR ELF, `avr-nm/objdump/objcopy`, upstream simavr `13d4ed32433ad7a37bb757b7e0f7dbb5373396c0` ve kaynak/FLASH SHA kilitlerini doğrular. Ortak [STOP probuna](tests/v107-avr-stop-probe.c) yalnız **`PERPOMPA_SOFT19_*` QA ortam değişkenleriyle** çalışan, her AVR komutu sonrasında tutarlı SP/`__brkval` ölçümü eklendi; üretim kodu enstrümante edilmedi. `OUT SPH` ile `OUT SPL` arasındaki kararsız anlar reddedilir; `STS` ile SP register'ına doğrudan yazım veya tek başına SPL gözlenirse fail-closed. Ayrı, önceki [EEPROM/stack probu](tests/v107-avr-stack-probe.c) yeni kaynaktan yeniden derlenen AVR ELF ile **yeniden çalıştırıldı**; menüden Save/No-Save/bozuk witness olayları doğal GPIO/LCD modeliyle doğrulandı. UART TX/UDRE ISR doğal kaynakta çalışmadı; dinamik ISR kapsaması tüm yollar anlamına gelmez. TWI içindeki iki pointer çağrısı ve Timer1 `icall` adresleri, callback hedefleri ve `twi_stop→twi_handleTimeout` tail-`jmp` yolu statik olarak tespit edildi; dolaylı adreslerin bütün olası alias değişimleri **çözümlenmedi**.

**Pozitif/negatif ayrımı:** Yeni sınırlandırılmış stack senaryoları **34/34 SIM PASS +6/6 EEPROM-menü SIM PASS =40/40**. Stack örnekleyici **5/5 kasıtlı negatif** (eksik SPH/SPL, ikinci SPH, sentetik heap çakışması, desteklenmeyen STS→SP ve eşsiz SPL) yakaladı. Statik disassembly analizi **6/6 kasıtlı karşıt** (dolaylı çağrıyı silme, SP yazıcısı bozma, Timer1 setup pointer yüklemesini bozma ×2 profil), FLASH SHA bozma **2/2** yakalandı. Güncel host kaynak regresyonu **252/252 yeni PASS**, kasıtlı mutantlar **36/36 yakalandı**, 128/128 EEPROM alt kümesi yalnız immediate-write host modelidir. SOFT-17'nin `1042 µs` UART kapısı ortak AVR probundaki QA ekinden sonra **50/50 yeniden AVR_SIM PASS**; Arduino AVR derleme **2/2 yeni PASS**.

**Açık QA başarısızlıkları:** Yeni statik betiğin ilk taslağı opcodesiz `icall` satırlarını okumadığı için `ISR_INDIRECT_EDGE_MISMATCH` verdi; regex düzeltildi. Büyük harfli AVR `0x035F` adresini küçük harfe duyarlı eşleştirme `TWI_SRAM_CALLBACK_SLOTS_MISMATCH` verdi; duyarsız eşleştirmeyle düzeltildi. İlk karşıt test tüm ELF'deki ilk (ISR dışı) `icall`'ı bozup ilgili ISR'yi etkilemedi, `STATIC_GRAPH_NEGATIVES_NOT_CAUGHT` üretti; ISR dolaylı çağrılarını da bozacak negatif yapıldı. Sayısal `isr_rx` alanının `giriş/RETI` biçimi ilk oraklda yanlış tek sayı gibi okunup `MISSING_NUMERIC_METRIC` verdi; alan ayrıştırması düzeltildi. **Bunlar QA aracı ilk deneme hatalarıydı; firmware kusuru veya saklanan eski FAIL değildir.** Yeni kaynakta güvenilir stack çakışması veya yeni üretim kusuru gözlenmedi, buna dayanarak firmware değişikliği yapılmadı.

**Kesin kabul kilidi:** `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`, `REAL_PHYSICAL_STACK_PEAK=NOT_RUN`, `T_STOP_MAX=NOT_DEFINED`, gerçek USART DOR/STOP, gerçek I²C/EEPROM EEPE süresi ve power-cut **NOT_RUN**, P0-04 **17/48 REVIEW +31/48 SERVICE_HOLD**, eski **48/48 DO_NOT_PROMOTE**, `G01–G10 NOT_RUN`, **`PHYSICAL_NOT_RUN`**, **`RELEASE_BLOCKED`**. 239 bayt **modelde gözlenen** en küçük marj, bütün durumlar için stack güvenliğinin kanıtı veya üretim çıkış izni değildir. Donmuş v1.06 **29/29**, v1.05 kaynak blob'u, hesaplama, root politika, tek `main`, saatlik otomasyon ve `no Actions` korunur. Sonraki somut araştırma **SOFT-20: EEPROM Save zaman penceresi ile UART STOP/Timer1/TWI yakın kesişiminin gerçek AVR komut modeli ve karşıt fault enjeksiyonuyla sınanması**; hiçbir fiziksel kabul terfi ettirilmez.
