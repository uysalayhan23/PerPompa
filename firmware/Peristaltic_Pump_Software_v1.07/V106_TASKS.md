## 2026-11-28 G01-SRCMAP-01 — dozaj/kalibrasyon alanları fiziksel kanıta eşlendi

- **Teslim (`SOURCE_REVIEW_ONLY`):** [V106_FLUID_ACCEPTANCE_SOURCE_MAP.md](V106_FLUID_ACCEPTANCE_SOURCE_MAP.md), SHA `957f963...` kaynak bağlı `menu[1]` Volume, `menu[2]` V.Unit, `menu[3]` Speed, `menu[4]` S.Unit, `menu[5]` Direction, `menu[6]` Mode, `menu[7]` Cal., Save/USB/Remote/HW Setup ve STEP/RNG davranışlarını [FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md) kanıt alanlarına bağlar.
- **Değişmeyen kaynak:** v1.06 .ino ve altı header, v1.05/v1.04 referans/arşiv, dozaj hesapları, ayar limitleri ve kalibrasyon korunmuştur. İlgili USB V2 parser sözleşmesi `p0-02-usb-parser.h`/`v2-parser.h` kaynak okumasıyla ayrıldı; sürüm/test değişmedi.
- **Kanıt ayrımı:** Bu işlem hesap doğruluğu tekrar testi, yeni AVR/native PASS veya fiziksel hacim/STOP/EEPROM sonucu değildir. `G01–G10 NOT_RUN`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`, EEPROM 17/48 REVIEW + 31/48 SERVICE_HOLD korunur. Actions/branch yok.
- **Tek sonraki somut iş:** G06 için **ölçüm belirsizliği ve tekrarlanabilirlik kanıt alanlarını** (ölçüm yöntemi, cihaz kalibrasyonu, yoğunluk, tekrarlar, ham veri bağlantısı) belge düzeyinde ayrıntılandır; sıvı ve kabul limitleri bilinmeden sayısal sınır/PHYSICAL PASS verme.

---

## 2026-11-28 G01-FLD-TEMPLATE-01 — sıvı bazlı fiziksel kabul formu hazır

- **TESLİM (DOCUMENT_ONLY):** [FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md) eklendi. Her sıvı/proses için ayrı uygulama kimliği, SDS/GBF ve ıslak hat malzeme uyumu, mevcut komut-gerçek doz farkı, belirsizlik, STOP sonrası ek hacim/geri akış, izlenebilirlik ve yetkili onay alanları vardır.
- **Kapsam korunur:** v1.06 I²C LCD kaynak hesapları, aralıklar, kalibrasyon, STEP/USB/Remote/EEPROM davranışı değiştirilmedi. Bu belge firmware'e otomatik sıvı profili eklemez.
- **Kanıt ayrımı:** Şablon hazır olması `G01/G06 PASS` değildir. Gerçek sıvı/hortum kimliği ve sayısal kabul limitleri henüz yoktur; **G01–G10 NOT_RUN**, **PHYSICAL_NOT_RUN**, **RELEASE_BLOCKED** sürer. 2026-11-03 AVR/native PASS tarihsel kalır; bu görevde yeni test/Actions/branch yok.
- **İlerleme (2026-11-28):** [V106_FLUID_ACCEPTANCE_SOURCE_MAP.md](V106_FLUID_ACCEPTANCE_SOURCE_MAP.md) içinde salt okunur izlenebilirlik eşlemesi tamamlandı; algoritma, aralıklar ve kullanıcı tarafından kabul edilmiş hesaplamalar değişmedi. Test/PHYSICAL PASS yok.

---

## 2026-11-28 G01-CALC-LOCK — kullanıcı düzeltmesi: mevcut hesapları koru

- **Açık kullanıcı kararı:** Dozaj miktarı hesaplamaları, mevcut v1.06 ayar/kalibrasyon davranışı ve sınırları **aynen korunacak**. Mevcut hesaplarda kanıtlanmış yeni bir kusur bulunmadı; farklı sıvı hedefi hesaplamaları değiştirme gerekçesi değildir.
- Önceki `G01-USE-02` içindeki **mL/doz aralığını yeniden belirleme** önerisi geri çekildi. Önceki yorum bir yazılım kusur tespiti veya kullanıcı onaylı yeniden tasarım kararı değildir.
- G01/G06 için [sıvıya özgü fiziksel dozaj doğrulama kayıt şablonu](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md) **hazırlandı (yalnız boş form)**. Kaynak/refactoring/test/Actions/branch yok; tarihsel PASS yeni PASS sayılmaz. G01–G10 `NOT_RUN`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED` korunur.

---

## 2026-11-28 G01-USE-02 — birden fazla proses sıvısına açık tasarım kapsamı

- **Kullanıcı kararı:** İlk sıvı henüz bilinmiyor; farklı proses sıvıları kullanılacak. Onaylanan, **sıvı bazında nitelendirme yaklaşımıdır**; tek cihazın tüm sıvılara uyumu veya ortak hattan sıvı değişimi onaylanmış değildir.
- **Kabul planı:** [ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md](ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md) içinde `G01-FLD-01` sıvı/uygulama kayıt alanları ve `AC-FLD-01/02/03` kimyasal uyum, metroloji, sıvı değişimi/kalıntı kapıları açıldı. Bunlar **dokümantasyon gereksinimi**, firmware profil menüsü/özelliği değildir.
- Sıvı, konsantrasyon, tehlike, basınç, viskozite, sıcaklık, ıslak hat ve doğruluk sınırları **UNDEFINED/REVIEW**; G01–G10 `NOT_RUN`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`. Hiçbir sıvı uyumlu/onaylı ilan edilmedi.
- **Korunanlar:** Kullanıcının reset sonrası yeni START seçimi 1; v1.06 aktif firmware ve kaynak SHA, v1.05 referans, tarihsel AVR/native QA, EEPROM 17/48 REVIEW + 31/48 SERVICE_HOLD, diğer kabul kilitleri. Yeni test yok; Actions/branch/firmware değişikliği yok.
- **İlerleme (2026-11-28):** [FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md) boş kayıt formu tamamlandı; sıvı bazlı **fiziksel test ve PASS yok**. Mevcut hesaplama/kalibrasyon ve aralıklar korunur; tekrar mL/doz aralığı sorulmayacak.

---

## 2026-11-28 G01-USE-01 — endüstriyel proses sıvısı dozajlama hedefi

- **Kullanıcı kullanım kararı:** Endüstriyel makinede proses sıvısı dozajlama. **Yalnız kullanım amacı alt maddesi tanımlı**; sıvı tehlike sınıfı, kimyasal uyumluluk, basınç/debi, tolerans ve makine korumaları henüz tanımlanmadı. G01–G10 `NOT_RUN`, `RELEASE_BLOCKED` korunur.
- [ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md](ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md) içine `AC-PRO-01/02/03` eklendi: `T_STOP` yanında STOP sonrası ek doz `V_OVERRUN`, sızıntı/geri akış/tıkanma ve PLC Remote izolasyonu ayrı fiziksel kanıt ister. RNG A0 akış sensörü değildir.
- Reset seçimi 1 korunur: yeni geçerli yerel/USB/Remote START gerekir; motor kendiliğinden önceki dozajı sürdürmez. G02 makine risk incelemesi ayrı yapılır.
- **Bu tur yalnız gereksinim planı değişti.** En güncel v1.06 .ino ve header kaynakları, önceki native/AVR/EEPROM tarihsel PASS kayıtları korunur. Yeni test/Actions/branch yok.
- **Tek sonraki somut karar:** Proses sıvısının tehlike sınıfını ve normal çalışma basınç/debi aralığını tanımla; ardından risk-temelli STOP ve aşırı doz limitleri belirlenebilir.

---

## 2026-11-28 RESTART-01 — kullanıcı kararı: resetten sonra yeni START bekle

- **KARAR = Seçenek 1.** Elektrik geri gelmesi veya Arduino resetinde motor idle kalır. Kayıtlı önceki çalışmayı sürdürme yok; yeni ve geçerli yerel, USB V2 veya Remote START komutu mevcut migration/HW kapıları sağlanınca kabul edilebilir. Her reset sonrası ek cihaz üstü manuel onay zorunluluğu getirilmez.
- **D5 boot LOW:** Önce kararlı HIGH, ardından yeni LOW kapanma olmadan Remote START yok. Güncel kaynakta `remote_armed` ve `remote_start` denetimleri statik olarak görüldü; gerçek reset/EEPROM/STEP donanım testi NOT_RUN. Kaynak/headers değişmedi.
- G04 endüstriyel kapısı **NOT_RUN**, `PHYSICAL_NOT_RUN` ve `RELEASE_BLOCKED` devam eder. Seçimin G02 tehlike analizi ve PLC'nin yeniden START üretmesi açısından bağımsız kabulü bekler.
- [STOP/EEPROM/RESET kabul planına](ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md) karar ve `AC-RST-01` kriteri işlendi. Bu tur yeni native/AVR testi yok; tarihsel PASS korunur.
- **Tek sonraki karar:** G01/G02 `T_STOP_MAX`, EEPROM veri koruma toleransı ve watchdog gereksinimi. Actions kesin yasak, yalnız main, no Work/Codex/force-push.

---

## 2026-11-28 ACCEPTANCE-01 — main-only / no Actions / kabul planı

- Kullanıcı kararı: **GitHub Actions kesinlikle kullanılmayacak**, yeni branch oluşturulmayacak; yetkili tek dal `main`. Geçmiş 50 Actions koşu izni yeni çalışma için geçerli değildir. Work/Codex/force-push yok; her commit `[skip ci]` ve uzak HEAD/blob kontrolü.
- Güncel v1.06 `.ino` blob `957f963c1d4f59a04f18a896e9f6c92890061a49` ve v1.05 referans blob `b737292fdf33eec5aa62dac662d698f0dc705c01` korunur; .ino/header yaması yok.
- [ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md](ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md) STOP, EEPROM, reset, watchdog ve elektrik varyantları için **kabul hazırlığıdır**. Test çalıştırılmadı; `T_STOP_MAX` ve diğer eşikler G01/G02 onayı bekler. Önceki AVR/native ve nominal simAVR PASS yalnız tarihseldir; G01–G10 NOT_RUN, tüm ISR/stack REVIEW, fiziksel NOT_RUN, RELEASE_BLOCKED.
- **Tek sıradaki karar işi:** G01/G02 bağlamında ürünün güvenli durma ve yeniden başlama sınırlarını, EEPROM veri kaybı toleransını ve watchdog gereksinimini onaylat; sonra hedefli test kapsamı planlanabilir. Firmware'e yeni kusur kanıtı olmadan dokunma.

---

## 2026-11-28 POL-01 — kullanıcı onaylı sürüm yetkisi (güncel durum, tarihsel satırları değiştirmez)

- **Yetkili aktif geliştirme hedefi v1.06 I²C LCD**; v1.05 **korunmuş referans**, v1.04 **kilitli arşiv**. Kök `AGENTS.md` ve kilitli v1.05 manifestosunun POL-01 devir ekleri aynı güvenlik/test kapılarını sürdürür.
- Canlı başlangıç `main` HEAD `aa40a04f5563f0be61523bcac6c2e8daca1d5cce`, güncel v1.06 `.ino` Git blob `957f963c1d4f59a04f18a896e9f6c92890061a49`; her yeni görevde tekrar doğrulanır.
- Güncel blob'a bağlı **tarihsel** RAM-only AVR 8/16 MHz 2/2, native setup/loop 8/8 (106/106), mutant 2/2 kanıtları `RAM_20261103_AVR_SOURCE_QA.md` içindedir. Yeni test çalıştırıldığı iddia edilmez.
- EEPROM 17/48 REVIEW, 31/48 SERVICE_HOLD, eski 48/48 DO_NOT_PROMOTE. Nominal simavr 4/4 sınırlı tarihsel QA PASS; gerçek EEPROM kesinti/timing ve ISR tüm yollar/stack REVIEW/NOT_RUN. Fiziksel ve G01–G10 NOT_RUN, RELEASE_BLOCKED.
- **Tek sonraki güvenli iş:** sürüm devri sonrası belge/kanıt referanslarını doğrula; yeni somut kaynak kusuru kanıtlanmadan `.ino` yaması, mimari değişiklik veya refactor yapma. ZIP'teki Rev3 mühendislik kılavuzunun USB CRC16 anlatımı ve eksik EDA bağlantıları REVIEW'dur, üretim şeması değildir.
- Önceki 2026-11-03 görev/QA kayıtları aşağıda **tarihsel** olarak korunmuştur. P0-04 otomasyonu ayarları değiştirilmez; aktif olduğu varsayılmaz. No Actions/Work/Codex/force-push; yalnız main ve [skip ci].

---

**2026-11-03 P0-04 nominal EEPROM simavr QA sürücüsü:** simavr v1.6 EEPROM anlık-write kusuruna karşı **yalnız QA** EEPE busy 3.400µs gecikmeli commit yaması `qa/p004/patch_simavr_eeprom.py`, fail-closed 7/7 orijinal upstream kaynak kontrolü, mock C test-first RED/GREEN. [Actions #41688915037](https://github.com/uysalayhan23/PerPompa/actions/runs/41688915037) yamalı static libsimavr + gerçek v1.06 QA ELF 16/8 MHz **4/4 bounded QA PASS**, kesme overlap 16 MHz UART 7 Timer 204, 8 MHz UART 7 Timer 205, Remote LOW 2/2 PASS, STEP HIGH 0; tamamlanmış-SP açıklığı 277/275 B. Parser 12/12 negatif reddi. Önceki ilk Actions #41688431206 sadece eski run_avr.c -Werror uyarısında FAIL, kaynak test 7/7 PASS idi; ayrı kaydedildi. [P004_NOMINAL_EEPE_ISR_QA_20261103.md](P004_NOMINAL_EEPE_ISR_QA_20261103.md). **Bu fiziksel kalibrasyon veya ISR tüm-yol PASS değil**: `CALIBRATION_NOT_RUN`, `STACK_ALL_PATHS_REVIEW`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`. Üretim SHA, v1.04/v1.05, otomasyon ayarı korunur (en son otomasyon disabled).

**2026-11-03 P0-04 bağımsız EEPROM timing QA modeli:** ATmega328P datasheet'ten tipik 3,4 ms EEPROM yazma (16 MHz 54400, 8 MHz 27200 çevrim), 4-çevrim EEMPE ve EEPE busy referans modeli `qa/p004/p004_eeprom_timing_reference.py` eklendi. Testler `test_p004_eeprom_timing_reference.py`: **9/9 yerel Python pozitif-negatif MODEL_QA PASS**; fiziksel gerçeklik/ISR yürütümü/stack tepe `NOT_RUN/REVIEW`. Kalibre edilmemiş simAVR anlık EEPROM yazımına `PASS` verilmez. [P004_EEPROM_TIMING_REFERENCE_MODEL_20261103.md](P004_EEPROM_TIMING_REFERENCE_MODEL_20261103.md). Actions yok, üretim SHA korunuyor. Saatlik otomasyon son kontrol anında **disabled** görünüyordu; ayarı değiştirilmedi. `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`.

**2026-11-03 P0-04 simAVR EEPROM zamanlama modeli doğrulandı:** Upstream simAVR 1.6 `avr_eeprom.c` EEPROM baytını ve EEPE bitini **hemen** güncelliyor; 3400 µs timer yalnız ready interrupt için. Bu nedenle Actions 41673802315'teki 3335/3235 çevrimlik marker→commit yolu fiziksel ATmega328P'deki tipik 3,4 ms/bayt programlama süresine eşdeğer değildir. [P004_SIMAVR_EEPROM_TIMING_MODEL_REVIEW_20261103.md](P004_SIMAVR_EEPROM_TIMING_MODEL_REVIEW_20261103.md). Yeni `qa/p004/check_simavr_eeprom_timing.py` kaynak-model kabulünü fail-closed reddeder; 5/5 sentetik QA kontrolü PASS, upstream kaynak imzaları doğrulandı. Yeni Actions yok, birleşik ISR pozitif 2/2 `REVIEW`, Remote LOW negatif 2/2 simülasyon PASS; `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`; üretim firmware'i ve otomasyon korunur.

**2026-11-03 P0-04 EEPROM/UART/Timer yoğun marker QA sonucu:** [Actions #41673802315](https://github.com/uysalayhan23/PerPompa/actions/runs/41673802315) SHA kilitli Flash-LCD QA firmware'i 8/16 MHz AVR 2/2 PASS derledi. 4/4 yeni simülasyon senaryosu çalıştı: Remote LOW 2/2 **PASS** (motor STEP LOW, EEPROM sıfır commit); pozitif birleşik UART RX + Timer1 + EEPROM **2/2 REVIEW** (marker→commit 3.335/3.235 CPU döngüsü, Timer ISR 1, UART ISR 0). **Genel Actions FAIL**; EEPROM simülasyon zamanlaması fiziksel eşdeğerlik kanıtlamıyor. [P004_DENSE_MARKER_ISR_REVIEW_20261103.md](P004_DENSE_MARKER_ISR_REVIEW_20261103.md). Testi tekrarlama; üretim firmware'i değiştirme. `ALL_PATHS_ISR_STACK_REVIEW`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`.

**2026-11-03 P0-04 gerçek UART/Timer/EEPROM ISR birleşik QA — REVIEW:** Geçici Flash-LCD .ino SHA256 `5c700947...`. Yeni `qa/p004/stack_integrated_irq_probe.c` ile UART RX `__vector_18` ve Timer1 `__vector_13` gerçek PC kesme girişleri ayrıca sayıldı. EEPROM fixture host 2/2 PASS. [Actions #41671014892](https://github.com/uysalayhan23/PerPompa/actions/runs/41671014892) ve [#41671498650](https://github.com/uysalayhan23/PerPompa/actions/runs/41671498650) 16 MHz AVR derleme PASS ancak EEPROM yazımı sırasında UART ISR **0**, Timer ISR **2**, toplam UART ISR 7. Birleşik test FAIL; 8 MHz ve Remote LOW negatif **NOT_RUN**. Tamamlanmış SP gözlenen 422 B, heap aralığı 275 B yalnız sınırlı pozitif simülasyon izi; ALL_PATHS PASS değil. Aynı denemeleri tekrarlama; [P004_COMBINED_ISR_EEPROM_REVIEW_20261103.md](P004_COMBINED_ISR_EEPROM_REVIEW_20261103.md). `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`; üretim firmware'i ve saatlik otomasyon korunur.

**2026-11-03 P0-04 SPH/SPL atomic stack QA — ÖLÇÜM DÜZELTMESİ:** [Actions #41665520374](https://github.com/uysalayhan23/PerPompa/actions/runs/41665520374) optimize 16/8 MHz AVR raw SP min `0x0713` yerini `Store::decode()` içindeki **OUT SPH ve OUT SPL arası** olarak belirledi (2/2 PC atama PASS, 8/8 negatif). [Actions #41666679685](https://github.com/uysalayhan23/PerPompa/actions/runs/41666679685) iki bayt güncellemesi tamamlandıktan sonra ölçtü: 16 MHz **SP `0x07C5`, stack 314 B, boşluk 383 B**; 8 MHz **SP `0x07BF`, stack 320 B, boşluk 377 B**. 2/2 atomic pozitif PASS, 10/10 negatif yakalandı. Tarihsel 95/205, 200/201, 205/196 ve 205/189 B ham SP karşılaştırmaları gerçek stack tepe fayda/zararı değildir; kabul edilmiş **110 B statik SRAM kazancı** geçerlidir. Eski EEPROM/LCD optimizasyonlarında `DO_NOT_PROMOTE` korunur; yeniden test etme. [P004_SP_ATOMIC_MEASUREMENT_CORRECTION_20261103.md](P004_SP_ATOMIC_MEASUREMENT_CORRECTION_20261103.md). `ISR_ALL_PATHS_REVIEW`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`; üretim firmware'i ve saatlik P0-04 otomasyonu korunur.

**2026-11-03 P0-04 LCD satır tamponu STACK A/B DO_NOT_PROMOTE:** Geçici Flash LCD QA `update_lcd()` içinde iki satırlık 34 B diziyi tek 17 B tamponla değiştiren aday `.ino` SHA256 `fb02070a...`. GCC/Clang × 8/16 MHz UBSan **8192/8192 yeni ekran izi eşitliği PASS**, üç mutant ×4 **12/12 yakalandı**. Actions [41662491076](https://github.com/uysalayhan23/PerPompa/actions/runs/41662491076): 4/4 gerçek AVR derleme PASS, fakat no-LTO yerel `update_lcd` çerçevesi **66→48 B** azalmasına rağmen optimize simAVR stack **492→508 B** yükseldi, en dar boşluk **205→189 B** düştü. İş sonucu **FAIL**, aday **DO_NOT_PROMOTE**; yeniden deneme yok. [P004_LCD_ROW_STREAM_STACK_REVIEW_20261103.md](P004_LCD_ROW_STREAM_STACK_REVIEW_20261103.md). Üretim firmware'i/otomasyon/v1.04-v1.05 kilitleri korunur. `STACK_ALL_PATHS_REVIEW`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`.

**2026-11-03 P0-04 LCD format STACK A/B DO_NOT_PROMOTE:** 16-karakter LCD için 48 B tamponu kaldıran QA-only .ino SHA256 `87fb708c...`. Host GCC/Clang × 8/16 MHz UBSan 120000/120000 çıktı paritesi PASS ve 12/12 mutant yakalama. [Actions 41659926842](https://github.com/uysalayhan23/PerPompa/actions/runs/41659926842) dört gerçek AVR A/B derleme PASS, ancak no-LTO format fonksiyonu 76→24 B çerçeveye karşın optimize simAVR stack **492→501 B** büyüdü; en dar boşluk **205→196 B** geriledi. Workflow **FAIL**; QA adayını üretime yükseltme, aynı denemeyi tekrarlama. [P004_LCD_MENU_STACK_AB_REVIEW_20261103.md](P004_LCD_MENU_STACK_AB_REVIEW_20261103.md). `STACK_ALL_PATHS_REVIEW`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`; üretim blob ve saatlik otomasyon korundu.

**2026-11-03 P0-04 EEPROM/UART/Timer stack QA (REVIEW ONLY):** Flash LCD MergedGates adayında EEPROM decode 30 B geçici kopyayı kaldıran QA-only öneri, GCC/Clang×8/16 MHz hedefli host karşılaştırması **48/48** + mutant **32/32**, gerçek setup/loop entegrasyonu **16/16** + mutant **8/8**, aynı sayılarla bağımsız ASan+UBSan PASS. GitHub Actions [41653905873](https://github.com/uysalayhan23/PerPompa/actions/runs/41653905873) gerçek 16/8 MHz 4/4 AVR A/B derledi, eşzamanlı EEPROM witness+commit ve 7 UART RX gözlendi. Statik SRAM **1326→1326 B**, optimized simAVR stack/heap boşluğu **200→201 B**; ayrı no-LTO decoder frame 44→10 B, ama gerçek optimize kazanç **yalnız 1 B**. Bu nedenle yama **DO_NOT_PROMOTE**, Actions parser genel sonuç FAIL (tip adı eşleşmedi). [P004_EEPROM_ISR_STACK_REVIEW_20261103.md](P004_EEPROM_ISR_STACK_REVIEW_20261103.md). Üretim değişmedi; STACK_ALL_PATHS_REVIEW, PHYSICAL_NOT_RUN, RELEASE_BLOCKED.

**2026-11-03 P0-04 Flash LCD yeni tam-kaynak host regresyonu (QA ONLY):** SHA256 `5c7009477ba56cb70850f22ece9860fcb222bd4c0a0c3a10622c21b66c79bfa5` adlı geçici adayın gerçek `setup()/loop()` gövdelerinde 12 yeni kaynaklı güvenlik/LCD senaryosu × GCC/Clang × 8/16MHz = **48/48 UBSan PASS**, **48/48 ASan+UBSan PASS**; beş ayrı metin mutantı **20/20 ×2 yakalandı**. Eski EEPROM kesinti ve AVR A/B testleri tekrarlanmadı. [Tam test ve stack risk raporu](P004_FLASH_FULLSOURCE_NATIVE_REVIEW_20261103.md). Mock host ≠ AVR/cihaz; `ALL_PATHS_STACK_PEAK_REVIEW`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`. Üretim `.ino` blob SHA aynı kaldı.

**2026-11-03 P0-04 RAM kazanımı (QA ONLY):** Yalnız geçici MergedGates v1.06 adayındaki beş LCD `print` satırının sabit metinleri `F()` ile Flash'a taşındı; SHA256 `5c700947...`. GitHub Actions 41645418905 gerçek AVR A/B 16/8 MHz **2/2 aday derleme PASS**, statik SRAM **1436→1326 B**, gözlenen en dar stack–heap açıklığı **95→205 B**, Flash **+78 B**. LCD I2C işlem sayıları eşit ve 6/6 simülatör giriş aşaması görüldü. Bu yalnız sınırlandırılmış izdir; `FULL_NATIVE_NOT_RUN`, `ALL_PATHS_STACK_PEAK_REVIEW`, `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`. Üretim firmware'i değişmedi. [P004_SRAM_FLASH_LCD_QA_20261103.md](P004_SRAM_FLASH_LCD_QA_20261103.md).

**2026-11-03 P0-04 stack/heap izleme kararı:** Geçici birleşik v1.06 `.ino` SHA256 `e0d85275…` üzerinde Actions gerçek AVR 8/16 MHz PASS ve 70 milyon adımlı simAVR ölçümü: statik SRAM 1436 B, stack derinliği gözlenen 492 B, heap büyümesi gözlenen 24 B, **gözlenen en dar stack–heap boşluğu yalnız 95 B** (her iki hedefte). Bu tüm yolların gerçek tepe değeri değildir. 16 MHz testinde HW Setup görüldü, 8 MHz testinde görülmedi. `STACK_SIM_TRACE_PASS` / `ALL_PATHS_STACK_PEAK_REVIEW` / `PHYSICAL_NOT_RUN` / `RELEASE_BLOCKED`. [P004_STACK_HEAP_ACTIONS_REVIEW_20261103.md](P004_STACK_HEAP_ACTIONS_REVIEW_20261103.md). Üretim firmware'i, manifestler, otomasyon ve fiziksel kilitler değiştirilmedi.

**2026-11-03 P0-04 REVIEW-ONLY GitHub Actions AVR kabulü:** Tam birleşik geçici v1.06 kaynak SHA256 `e0d852757f74fedc4c00dd9da05b9cf02bf660c72bf7dcaa4afc52c8a7710e21` için gerçek Arduino Pro Mini **8/16MHz AVR 2/2 PASS**: 27928/27932 B Flash, 1436 B statik SRAM, 612 B statik boş alan. Kanıt [P004_ACTIONS_AVR_REVIEW_20261103.md](P004_ACTIONS_AVR_REVIEW_20261103.md), GitHub Actions run `41637720429`. **Bu, RAM-only üretim blob'unun veya EEPROM kurtarma adayının firmware'e kabul edildiği anlamına GELMEZ**; STACK_PEAK_NOT_RUN, PHYSICAL_NOT_RUN ve RELEASE_BLOCKED. Daha eski AVR_NOT_RUN kayıtları bu QA çalıştırmasından önceki durumlardır.

**GÜNCEL RAM-only native kabul ve teslim (03.11.2026):** Güncel v1.06 özgün tam setup()/loop() kaynak GCC/Clang × 8/16 MHz × baseline/RAM **8/8 native koşu ve her koşuda 106/106 kontrol PASS**. LCD init fail-closed ve EEPROM motor kilidi negatif mutantları **2/2 tespit edildi**. RAM-only Git blob `957f963c1d4f59a04f18a896e9f6c92890061a49`; önceden yapılmış gerçek AVR **2/2 PASS** aynı blob için geçerli (tekrarlanmadı). Önceki FULL_LOOP_NOT_RUN kayıtları tarihseldir. `PHYSICAL_NOT_RUN; STACK_PEAK_NOT_RUN; RELEASE_BLOCKED`. EEPROM recovery 17/48 REVIEW-only, 31/48 SERVICE_HOLD; ayrı. Bkz. `RAM_20261103_AVR_SOURCE_QA.md`.

**RAM aday AVR güncellemesi (03.11.2026):** RAM-only `957f963c1d4f59a04f18a896e9f6c92890061a49` Windows Arduino CLI **16/8 MHz 2/2 PASS**, Flash 26760/26756, statik RAM 1362. Kaynak 13/13 ve statik mutant 3/3. **Tam güncel v1.06 setup()/loop() host/native NOT_RUN**, firmware `main`e gönderilmedi. [RAM_20261103_AVR_SOURCE_QA.md](RAM_20261103_AVR_SOURCE_QA.md). Önceki satırlardaki RAM AVR NOT_RUN ifadeleri bu tarihsel kayıttan önceki durumu anlatır; bugünkü son durum AVR=PASS, FULL_LOOP=NOT_RUN.

**ÖNCELİKLİ GÜVENLİK DÜZELTMESİ (2026-11-03):** Önceki EEPROM kurtarma adayındaki 48/48 PASS, bozulmuş commit marker'lı eski kaydın silinebildiği negatif kusuru kapsamıyordu. Kurtarma adayı geçersiz kılındı; tutucu adayda 17/48 kurtarılabilir, 31/48 SERVICE_HOLD. [EEPROM_RECOVERY_SAFETY_REVIEW.md](EEPROM_RECOVERY_SAFETY_REVIEW.md) — `RECOVERY_UI_AVR_NOT_RUN / RELEASE_BLOCKED`. RAM-only 8/16 MHz AVR de `NOT_RUN`.

# PerPompa v1.06 — LCD-only kabul durumu (2026-11-03)

**Kapsam:** v1.05 ile tek firmware farkı 16×2 LCD'nin PCF8574 I²C sürücüsüne çevrilmesidir. Eski haberleşme prototipleri kaldırılmıştır.

| Kabul | Durum |
|---|---|
| v1.05 kaynak blob ve altı header SHA | PASS |
| v1.05 ile LCD dışı kaynak farkı | LCD hata durumundaki motor engelleme kapısı hariç ZERO / PASS |
| AVR 5V/16MHz | PASS — 27540 Flash, 1368 SRAM |
| AVR 3.3V/8MHz | PASS — 27536 Flash, 1368 SRAM |
| Yeni .ino Git blob SHA | 55b19a8b1017bf1924dc568439f920ec9c90064f |
| Gerçek LCD/I²C ve enkoder testleri | NOT_RUN |
| Motor, EEPROM, Remote, USB ve pompa fiziksel kabulü | NOT_RUN |
| Ticari üretim | RELEASE_BLOCKED |

**Önemli:** Kaynak eşitliği ve AVR derleme PASS, fiziksel güvenliği kanıtlamaz. 680 bayt kalan SRAM dinamik yığın güvenliği anlamına gelmez.

v1.05 ve P0-04 otomasyonu yerinde çalışmaya devam eder; v1.05'in tüm dosyalarıyla arşive taşınması ancak açık devir kararı ve uygun kabulden sonra yapılabilir (HOLD). Kök AGENTS.md, v1.05 REVISION_MANIFEST.md, v1.04 arşivi, kullanıcı kılavuzu değiştirilmez. Sadece main + [skip ci], GitHub Actions için 2026-11-03 tarihinde en çok 50 çalıştırma izni verilmiştir; yalnız gerekli testlerde kullanılır. Work/Codex/force-push yok.

## 2026-11-03 EEPROM / SRAM ilk enerji kapısı

- [x] v1.06 birebir Git blob başlıklarıyla 229/229 × 2 host C++ PASS; 82 kesilme noktası × 2 ve 2/2 negatif mutant yakalandı. Kaynak ve yöntem: [PREPOWER_EEPROM_QA.md](PREPOWER_EEPROM_QA.md).
- [ ] **R0:** İlk EEPROM kaydının 50 kesilme konumundan 48'inde güvenli ama kullanıcı açısından otomatik kurtarmasız LOCKED görülüyor. P0-04 otomasyonuyla çakışmadan kurtarma tasarımı/testi ve kullanıcı kabulü — REVIEW.
- [ ] **R0/R1:** Gerçek v1.06 `.ino`da kullanılmayan `inputString.reserve(200)` dinamik RAM girişimi ve 680 bayt statik boş SRAM; heap/stack tepe ölçümü — REVIEW/NOT_RUN.
- [ ] Gerçek I²C, fiziksel EEPROM kesilmesi, motor STOP gecikmesi — PHYSICAL_NOT_RUN; RELEASE_BLOCKED.
- Firmware, v1.05, v1.04, P0-04 otomasyonu ve kilitli manifesto değişmez; bu kayıt tek başına firmware PASS/COMPLETE değildir.

## 2026-11-03 — İlk EEPROM kaydı kurtarma adayı / RAM incelemesi

- [x] Kaynak başlığıyla korumalı kurtarma prototipi: **48/48 kilitli ilk-kayıt**, **1.153** kurtarma-kesinti denemesi; g++ ve clang++ ayrı ayrı **6.579/6.579 HOST_CPP PASS**; 2/2 negatif mutant yakalandı. Detay: [EEPROM_RECOVERY_CANDIDATE_QA.md](EEPROM_RECOVERY_CANDIDATE_QA.md).
- [ ] Gerçek cihazda **açık, fiziksel yerel kurtarma onayı** ve yeniden kalibrasyon UI kabulü; henüz firmware'e bağlanmadı. **REVIEW/AVR_NOT_RUN/PHYSICAL_NOT_RUN**.
- [x] Kullanılmayan iki `inputString` satırının bulunduğu doğrulandı; iki satırlık RAM adayı blob `957f963c1d4f59a04f18a896e9f6c92890061a49` hazırlandı ama `main` firmware değişmedi.
- [ ] RAM adayı için gerçek Arduino Pro Mini **8/16 MHz AVR** ve özgün tam-setup/loop regresyonu; **NOT_RUN**.
- [ ] Çalışma anı heap/stack en yüksek kullanım ölçümü, EEPROM gerçek kesinti, ekran ve motor bench — **NOT_RUN**. **RELEASE_BLOCKED**.

## 2026-11-03 — Kurtarma sırasındaki güç kesintisi yeni stres regresyonu

- [x] Review-only kurtarma kaynak başlıklarıyla GCC/Clang **315371/315371 × 2** kontrol PASS; **161** kurtarma-kesintisi, **0** izinsiz NEW_READY, **0** farklı EEPROM alanı değişikliği. [EEPROM_RECOVERY_CUT_STRESS_QA.md](EEPROM_RECOVERY_CUT_STRESS_QA.md).
- [ ] Tam v1.06 `.ino setup()/loop()` kaynak entegrasyonu/native/AVR — **NOT_RUN**, menü henüz aktif firmware'de yok.
- [ ] RAM-only aday iki AVR derlemesi — **NOT_RUN**; firmware commit **HOLD**.
- [ ] Fiziksel EEPROM ve I²C LCD, durma gecikmesi, heap/stack tepe ölçümü — **NOT_RUN**, **RELEASE_BLOCKED**.
