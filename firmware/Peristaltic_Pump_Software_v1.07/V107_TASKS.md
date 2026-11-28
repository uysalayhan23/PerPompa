# PerPompa v1.07 — Aktif Görev ve Kanıt Defteri

**Açılış:** 28 Kasım 2026 · **Sürüm kararı:** POL-02 · **Çalışma dalı:** yalnız `main`  
**Kaynak başlangıç blob'u:** `957f963c1d4f59a04f18a896e9f6c92890061a49` — v1.06 ile bit-bit aynı, yalnız v1.07 sketch dosya yolu kullanıldı.  
**Güncel durum:** `SOURCE_UNCHANGED / NEW_HOST_NATIVE_208_208_PASS / NEW_MUTANTS_16_16_CAUGHT / NEW_AVR_8_16_2_2_PASS / WARNINGS_REVIEW / PHYSICAL_NOT_RUN / RELEASE_BLOCKED`. Açılıştaki `NO_NEW_TEST` ifadesi yalnız POL-02 anındaki tarihsel durumu gösterir.

## SOFT-04 — GitHub Actions olmadan gerçek v1.07 AVR 8/16 MHz derleme (2026-11-28)

- **Kaynak-kilitli yeni tekrar:** v1.07 gerçek `.ino` `957f963c1d4f59a04f18a896e9f6c92890061a49` ve altı header önce hash doğrulandı; v1.06'daki donmuş karşılıklarıyla birebir aynı. Üretim kaynağında herhangi bir değişiklik yapılmadı.
- **Yeni çalışan AVR araç zinciri:** İzole geçici klasörde Arduino CLI `1.6.0`, `arduino:avr 1.8.8`, AVR-GCC `7.3.0-atmel3.6.1-arduino7`, hd44780 `1.3.2`, TimerOne `1.1.1`, 0xPIT ClickEncoder commit `25bf194ddf88131f6f62a370527e0e7da2c5197d`. Repo ve mevcut otomasyonlara kurulum yapılmadı.
- **Yeni AVR_COMPILE=2/2 PASS:** `arduino:avr:pro:cpu=16MHzatmega328`: Flash `26760/30720`, statik SRAM `1362/2048`; `arduino:avr:pro:cpu=8MHzatmega328`: Flash `26756/30720`, statik SRAM `1362/2048`. Her iki derleme `exit 0`; statik boş SRAM `686` bayt, **gerçek ISR stack tepe ölçümü değil**. Bu sayılar tarihsel 3 Kasım RAM-only ölçümüyle aynı olsa da 28 Kasım yeni AVR çalışmasıdır.
- **Tekrarlanabilir yöntem:** [v107-avr-compile-gate.cjs](tests/v107-avr-compile-gate.cjs) hash+bağımlılık denetimi, iki AVR derlemesi, Flash/SRAM sınırı ve `WARNINGS=REVIEW` çıktısı üretir; hata varsa PASS vermez. Eksik ClickEncoder yolu ile hedefli negatif preflight `exit 2`, beklenen bloke edildi; firmware mutantı sayılmaz. Ayrıntılar ve tarihsellik ayrımı: [AVR_ACCEPTANCE.md](AVR_ACCEPTANCE.md).
- **Uyarılar ve kilit:** `--warnings all` için her profilde 22 derleyici uyarısı görüldü; kaynağın `ClickEncoder::Closed` işlenmeyen enum öğesi de bu kapsamdadır. `WARNINGS=REVIEW`; kanıtlı yeni firmware kusuru veya fiziksel STOP ölçümü değildir. `ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN`; `PHYSICAL_NOT_RUN`, `G01–G10 NOT_RUN`, EEPROM `17/48 REVIEW+31/48 SERVICE_HOLD`, `48/48 DO_NOT_PROMOTE`, `RELEASE_BLOCKED` korunur. Actions/branch/force-push/upload/fiziksel test yapılmadı.

## SOFT-01 — Fiziksel kabule geçiş bekletildi; yeni v1.07 gerçek-kaynak host güvenlik kapısı (2026-11-28)

- **Kullanıcı önceliği:** Fiziksel kabul hazırlıklarından önce yazılımda yapılabilecek güvenli ve kanıtlanabilir iyileştirmeler ele alınır. Bu öncelik G05 fiziksel elektrik hazırlığına geçişi erteler; mevcut G01–G10 kabul ve güvenlik kilitlerini değiştirmez.
- **Yeni araç:** `tests/v107-safety-gate.cjs`, `v107-native-host.hpp`, `v107-native-cases.inc`. Her çalışmada gerçek v1.07 `.ino` Git blob'u `957f963c1d4f59a04f18a896e9f6c92890061a49` doğrulanır, aynı `.ino` içindeki özgün `setup()/loop()` ve altı üretim header'ı Arduino çevre birimlerinin host taklitleriyle derlenir. Kaynak SHA değişirse test reddeder. GitHub Actions kullanılmaz.
- **Yeni çalıştırılmış kanıt:** Yerel **GCC C++17 + UBSan/float-cast-overflow**; host makinede `F_CPU=8/16 MHz` makroları × `-O0/-O2` = **4 host yapılandırması**; her birinde **18/18 temel kaynak senaryosu**, toplam **72/72 HOST_CPP PASS**. Senaryolar: EEPROM/HW motor izni, idle açılış, hasarlı migration tanığı ve yarım kayıt fail-closed, LCD fail-closed, yerel STOP, USB V2 CRC/STOP, aynı pakette STOP, komut arkası yabancı bayt, kuyruk taşması, parser timeout, sıfır hız, D5 boot-LOW, Hold/Pulse ve debounce, Dose tamamlanması. Bu sonuç **gerçek 8/16 MHz AVR derleme/timing sonucu değildir**.
- **Negatif ayırt edicilik:** Motor EEPROM/HW kilidini, LCD fail-closed döngü kapısını ve USB STOP sonrası çalışma bayrağını kasıtlı bozan **3 ayrı üretim-kaynak mutantı ×4 host yapılandırması = 12/12 beklenen FAIL yakalandı**. Bunlar üretim kaynak dosyasına yazılmaz.
- **Üretim değişikliği:** **YOK**. v1.07 `.ino` ve altı header hâlâ v1.06 ile aynı blob'lar; matematik, kalibrasyon, menü ve pinler değiştirilmedi.
- **Sınır:** Arduino CLI/AVR-GCC yerelde mevcut değil; yeni `AVR_COMPILE=NOT_RUN`, gerçek Arduino/ISR/stack/timing/EEPROM-kesinti/elektrik/sıvı/motor testi `NOT_RUN/REVIEW`; host mock zamanının fiziksel STOP gecikmesi olmadığı açık. Önceki v1.06 AVR/native PASS'leri tarihsel olarak ayrı tutulur.
- **Tekrar komutu (yalnız host):** `node firmware/Peristaltic_Pump_Software_v1.07/tests/v107-safety-gate.cjs` (repo kökünden); script geçici derlemeleri kendisi temizler. Başarısız tek bir pozitif test veya kaçan negatif mutant genel gate'i FAIL yapar.

## SOFT-02 — Üretim EEPROM yazma aralığı ve yeniden açılış bütünleşimi host kesinti taraması (2026-11-28)

- **Yalnız yeni yazılım simülasyonu:** v1.07 üretim `saveSettingsAtomic()`/migration/dual-slot/HW Setup ve `setup()/loop()` gerçek gövdelerinde, mevcut committed kalibrasyon `5000` iken `6000` yazma işleminin **31 ayrı `EEPROM.update` adımı öncesinde** kesinti enjekte edildi; tam yazma sınırı da dahil **32/32 durum ×4 host yapılandırması = 128/128 HOST_CPP PASS**. Her durumdan sonra EEPROM mock baytları korunarak yazılım açılışı yeniden yürütüldü; kalibrasyon eski veya **tam committed** yeni değerden biri, STEP/RNG idle ve otomatik tekrar START yok. Bu tarama 17/48 recovery kararının veya fiziksel EEPROM'un test tekrarı değildir.
- **Toplam yeni kapsam:** **72 normal kaynak senaryosu +128 anlık-yazım kesinti noktası =200/200 host PASS**, üç farklı güvenlik kapısı mutantı ×4 = **12/12 beklenen FAIL**. İlk SOFT-02 çalıştırması yalnız test CLI argümanı hatası yüzünden `FAIL` oldu; test çalıştırıcısı düzeltildi, tam kapı yeniden koşuldu ve **200/200 PASS** elde edildi. Hata gizlenmedi, firmware'e yama yapılmadı.
- **Kesin sınır:** Bu sahte EEPROM `update()` fonksiyonu baytı **anında yazar**; EEPE programlama süresini, güç/brownout etkisini, yırtık baytı, ISR kesişmesini veya gerçek stack tepesini temsil etmez. Dolayısıyla **EEPROM 17/48 REVIEW, 31/48 SERVICE_HOLD ve 48/48 DO_NOT_PROMOTE değişmedi**. `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED` ve G01–G10 `NOT_RUN` aynen.

## SOFT-03 — USB/Remote/STOP olay dizisi kaynak stres QA (2026-11-28)

- **Yeni kaynak senaryoları:** Aynı SHA-kilitli üretim `.ino` üzerinde, `0x9e3779b9` sabit başlangıçlı tekrarlanabilir üreticiyle **256 USB çerçeve parçalanması + STOP/reject/overflow/timeout dizisi** ve **96 Remote Hold bounce→START→debounced STOP→idle dizisi** her dört host yapılandırmasında çalıştırıldı. Toplam **1.024 USB dizisi ve 384 Remote Hold dizisi**; bu sayılar bağımsız fiziksel deneme veya AVR çalışması değildir. STOP/reject ardından **taze geçerli START olmadan ek STEP/RNG yok** invariantı takip edildi.
- **Yeni negatif kontrol:** `remote_stop()` içindeki eylemden çıkışın kasıtlı engellendiği dördüncü kaynak mutantı, dört host yapılandırmasında **4/4 beklenen FAIL** verdi. Önceki üç mutant da tekrar yakalandı; toplam **16/16 mutant yakalandı**.
- **Yeniden çalıştırılmış güncel kapı:** Dört `GCC + UBSan` host yapılandırmasının her birinde **20 deterministik özgün-kaynak senaryosu +32 EEPROM model kesinti noktası**, toplam **208/208 PASS**, mutasyonlar **16/16 yakalandı**. SOFT-01/02'nin 200/200 kaydı önceki kapsamdır; yeni 208/208 çalışması onun üzerine yeniden yapılan kapsama aittir.
- **Risk/kapsam:** Bu sabit tohumlu stres taraması bütün olası olay dizilerinin matematiksel kanıtı değildir. UART gerçek zamanlama, 8/16 MHz gerçek AVR derlemesi, ISR tüm yolları, gerçek EEPROM ve fiziksel STOP hâlâ `REVIEW/NOT_RUN`; **üretim firmware'i, v1.06, otomasyonlar ve politika dosyaları değişmedi.**

## POL-02 — v1.06 bütünüyle donduruldu, v1.07 açıldı

- **Kullanıcı onayı:** Devralınan v1.06'yı (belgeler dahil) orijinal başlangıç `aa40a04f5563f0be61523bcac6c2e8daca1d5cce` dosya/blob durumunda koru. Bundan sonraki geliştirmeleri **v1.07** altında ve yalnız `main` üzerinde sürdür. Yeni branch ve GitHub Actions kesinlikle yasak.
- **Kayıtların korunması:** POL-02 öncesi v1.06 klasöründeki güncel belgeler ve QA delilleri kaybolmadan v1.07'ye aktarıldı. [V106_TASKS.md](V106_TASKS.md) ve [V106_PREPOL02_README.md](V106_PREPOL02_README.md) **tarihsel devir anlık görüntüleridir**, yeni aktif görev değildir. Önceki kayıtların PASS tarihleri/özgün kaynak SHA'ları korunur.
- **Firmware:** [Peristaltic_Pump_Software_v1.07.ino](Peristaltic_Pump_Software_v1.07.ino) ile dondurulmuş v1.06 .ino **aynı Git blob**; altı header da aynıdır. Kaynak hesabı/kalibrasyon/sürüm özelliklerinde değişiklik yok. Yeni v1.07 firmware işlevi, derleme, AVR/native regresyon veya fiziksel test yapılmadı.
- **Politika:** Kök `AGENTS.md`, `README.md` ve v1.05 `REVISION_MANIFEST.md` içinde kullanıcı onaylı dar POL-02 sürüm devri; güvenlik veto/kabul koşulları aynen korunur.
- **Kabul/riske etkisi:** G01–G10 `NOT_RUN`; `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`; EEPROM 17/48 REVIEW, 31/48 SERVICE_HOLD, eski 48/48 DO_NOT_PROMOTE; ISR bütün yollar ve gerçek stack tepe REVIEW/NOT_RUN. Yalnız POL-02 dosya/sürüm organizasyonu tamamlandı; ürün kabulü değil.

## Korunan önceki 28 Kasım hazırlıkları — yeni test sonucu değil

- STOP, EEPROM, reset ve Seçenek 1 yeniden başlatma politikası: [ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md](ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md).
- Çoklu proses sıvısı için G01/G02/G06 gereksinim ve fiziksel kayıt boş formu: [FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md).
- Volume/Speed/Cal., USB/Remote ve STEP/RNG statik kaynak eşlemesi: [V106_FLUID_ACCEPTANCE_SOURCE_MAP.md](V106_FLUID_ACCEPTANCE_SOURCE_MAP.md).
- AVR 8/16 MHz `2/2 PASS` ve native `8/8 PASS`, her koşuda 106/106 ve negatif mutant 2/2: **yalnız 2026-11-03 tarihsel, kaynak blob'uyla bağlı** [RAM_20261103_AVR_SOURCE_QA.md](RAM_20261103_AVR_SOURCE_QA.md). Bunlar v1.07 klasörü için yeni test değildir.

## G06-UNCERTAINTY-01 — ölçüm belirsizliği ve tekrarlanabilirlik kanıt formu hazır (2026-11-28)

- **DOCUMENT_ONLY:** [FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md) içine `3A` eklendi: alternatif bağımsız hacim ölçüm yönteminin seçimi, cihaz/kalibrasyon izlenebilirliği, sıcaklığa bağlı yoğunluk (tartım seçilirse), Tip A/B belirsizlik bileşenleri ve korelasyon, `u_c(V)`/gerekçeli `U=k·u_c`, tekrarların ham verisi ve kabul kararı alanları.
- **Ölçüm sonucu yok:** Sıvı/hortum ve yöntem seçilmedi; örneklem sayısı `n`, belirsizlik bileşenleri, `k`, doz hata/tekrarlanabilirlik sınırları `NOT_DEFINED`. `PHYSICAL_NOT_RUN`; `G01–G10 NOT_RUN`; `RELEASE_BLOCKED` aynen.
- **Kaynak kilidi:** v1.07 `.ino` ve altı header değiştirilmedi; v1.06'nın 29 donmuş dosyası ve önceki tarihsel AVR/native PASS kayıtları korunur. Yeni firmware QA, Arduino/Actions/branch veya fiziksel deney yapılmadı.

## Tek sonraki somut iş — SOFT-05 gerçek v1.07 AVR ELF için ISR/stack incelemesi

Artık SHA-kilitli **gerçek v1.07 AVR ELF** derlenebiliyor. GitHub Actions/fiziksel kart kullanmadan, bu ELF'nin UART RX + Timer1 + EEPROM + LCD kesişiminde **gerçekte hangi ISR/çağrı yollarının gözlenebildiğini** ve tamamlanmış SPH/SPL dışındaki ham SP örneklerini nasıl ayıracağını yalnız QA düzeyinde incele. Kullanıcının kabul ettiği eski P0-04 17/48 ve 31/48 kararlarını yeniden açma; tüm yollar kapsamı ispatlanana dek **ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN** kalır. Değişiklik gerekiyorsa önce yalnız QA aracı geliştir; yeni kaynak kusuru kanıtlanmadan firmware yaması yok.

**Çalışma kısıtları:** Yalnız `main`, `[skip ci]`, no Actions/branch/force-push/Work/Codex, donmuş v1.06 klasörüne yazma yok. Her teslimde canlı remote HEAD, v1.07/v1.06/v1.05 blob SHA ve v1.06 başlangıç ağaç eşitliği doğrulanır.
