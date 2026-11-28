# PerPompa v1.06 — STOP, EEPROM ve Reset Kabul Hazırlığı

**Kayıt:** ACCEPTANCE-01, 28 Kasım 2026  
**Durum:** REQUIREMENTS_REVIEW / PHYSICAL_NOT_RUN / RELEASE_BLOCKED  
**Yetkili dal:** yalnız `main`; GitHub Actions/workflow oluşturma, çalıştırma ve yeniden çalıştırma **YASAK**.  
**Referans firmware:** `Peristaltic_Pump_Software_v1.06.ino` Git blob `957f963c1d4f59a04f18a896e9f6c92890061a49`.  
**Korunan referans:** v1.05 Git blob `b737292fdf33eec5aa62dac662d698f0dc705c01`; v1.04 arşivi kilitli.

Bu dosya test planı ve kabul önkoşullarıdır. **Yeni test, fiziksel ölçüm, ürün kabulü, donanım bağlantısı veya firmware değişikliği yapılmış değildir.** Kabul edilebilir sayısal sınırlar önce G01 ürün gereksinimleri ve G02 tehlike analiziyle yetkin sorumlular tarafından onaylanmalıdır. Ölçüm yapılmadan herhangi bir başlığa PASS yazılmaz.

## 0. Kullanıcının seçtiği reset sonrası çalışma politikası — Seçenek 1

**KARAR (28 Kasım 2026):** Elektrik geri geldiğinde veya Arduino resetlendiğinde motor **STOP / idle** konumunda kalır. EEPROM'da kalmış ayar, önceki `in_action` veya USB/Remote çalışma niyeti tek başına yeniden başlatma yetkisi vermez. Yeni ve geçerli bir **yerel**, **USB V2** ya da **Remote** START olayı, mevcut EEPROM migration ve HW Setup güvenlik kilitleri sağlandığında çalışmayı başlatabilir. **Cihaz üzerinde her resetten sonra ek manuel onay şartı konulmadı**; bu, mevcut Remote/PLC işlevini korur.

**Remote başlangıç koşulu:** D5 reset anında LOW ise önce kararlı HIGH (kontak bırakma), ardından yeniden kararlı LOW (yeni kapanma) görülmeden START yok. D5 HIGH ile açılmışsa daha sonra yeni LOW geçişi START adayıdır. Remote kararlılık/debounce ve Hold/Pulse kuralları korunur. Reset öncesi devam eden doz otomatik kaldığı yerden sürmez.

**Mevcut kaynakla statik uyum incelemesi:** `setup()` içinde `MOTOR_STEP_PIN` LOW atanır; global `usb_start=0`, `in_action=0` başlangıcı vardır; `remote_armed=(remote_stable_state==HIGH)` atanır ve `handle_remote_input()` boot LOW sonrası önce HIGH gerektirir. `hwMotorAllowed()` migration ve HW Setup izinlerini denetler. Bu, **SOURCE_REVIEW uyumu**dur; reset türleri ve gerçek motor/driver çıkışları fiziksel ölçülmedi, yeniden native/AVR test koşulmadı.

**Kabul kapısı:** Reset/enerji dönüşünden yeni yetkili START'a kadar motor STEP yükselen kenarı = **0**, RNG run yanlış-pozitif = **0**, istemsiz yeniden başlama = **0**. Geçerli yeni START için normal izin kapıları geçerli. Ölçüm planı `AC-RST-01` ve `AC-STP-03`; **G04=NOT_RUN**, **PHYSICAL_NOT_RUN**, **RELEASE_BLOCKED** değişmez. G02 risk analizi, yeni komutun otomatik PLC tarafından üretilebildiği koşulları ayrıca değerlendirmelidir.

## 0A. Hedef ürün kullanımı — kullanıcı kararı (2026-11-28)

**KULLANIM HEDEFİ ONAYLI:** PerPompa, **endüstriyel makinede proses sıvısı dozajlama** amacıyla geliştirilecek. Bu karar laboratuvar demosu yerine makine ve proses düzeyinde G01/G02/G04/G05/G06 kabulünün gerektiği tasarım bağlamını belirler. **Sıvının kimyasal/tehlike sınıfı, sıcaklığı, viskozitesi, basıncı, minimum-maksimum debi, doz toleransı, hortum malzemesi, makine korumaları ve satış pazarı henüz TANIMSIZDIR.** Bunlar belirlenmeden ürün güvenliği, uygunluk veya G01 PASS ilan edilmez.

Bu kullanımın kabul planına etkileri:

- **STOP iki ayrı fiziksel ölçümdür:** (1) START/STOP talebi ile son STEP yükselen kenarı arasındaki `T_STOP`; (2) STOP sonrasında çıkışta ölçülen ek doz `V_OVERRUN`. Motor durması sıvının anında durduğunu kanıtlamaz; hortum esnekliği, basınç, sifon/geri akış ve proses etkileri yetkin ekipçe değerlendirilmelidir. `T_STOP_MAX` ve `V_OVERRUN_MAX` değerleri G01/G02/G06'da önceden kararlaştırılır.
- **Beklenmeyen doz/boş akış riski:** A0 RNG yalnız komut edilen hareket sinyalidir; motorun gerçekten döndüğünü, debiyi veya akışın kesildiğini ölçmez. Proses riski gerektiriyorsa bağımsız debi/akış, basınç, seviye veya taşma algılama/güvenlik çözümü ürün seviyesinde tanımlanmalıdır.
- **PLC/makine arayüzü:** D5 Remote `INPUT_PULLUP` kuru kontak mantığıdır; 24 V PLC çıkışı doğrudan bağlanmaz. Sinyal arayüzü/izolasyon, haricî STOP ve gerektiğinde enerji kesme zinciri G02/G05'te belirlenecek; bunların firmware tek başına karşılığı varmış gibi yazılmayacak.
- **Yeniden başlama kararı korunur:** Seçenek 1, reset sonrası yeni ve geçerli yerel/USB/Remote START ile yeniden çalışmaya izin verir. PLC'nin resetten sonra yeni komut oluşturması makine risk analizi kapsamında ayrıca değerlendirilmelidir; güvenlik kilitleri geçersiz kılınamaz.
- **Fiziksel kabul önkoşulu:** Yetkin/yetkili mühendislik ekibi sıvı/hortum/kapalı hat ve olası taşma/sızıntı tehlikelerini sınıflandırmadan gerçek makine test planı onaylanamaz.

**KABUL STATÜSÜ:** G01 kullanım amacı alt maddesi `REQUIREMENT_APPROVED`; G01'in kalan zorunlu alanları, G02/G04/G05/G06 ve G10 `NOT_RUN`. `RELEASE_BLOCKED` aynen korunur.

## 0B. Çoklu proses sıvısı kapsamı — kullanıcı kararı (2026-11-28)

**KARAR G01-USE-02:** İlk proses sıvısı henüz seçilmemiştir; PerPompa'nın hedefi farklı endüstriyel proses sıvıları için **uygulamaya göre yapılandırılıp ayrıca değerlendirilebilen** bir dozajlama sistemi olmaktır. Bu karar tek cihazın her sıvıya uyumlu olduğu, sıvı değişiminin aynı ıslak hat üzerinde yapılacağı veya tehlikeli sıvılara uygunluk kazanıldığı anlamına gelmez. **Evrensel kimyasal uyumluluk, fiziksel PASS ve piyasaya sürüm iddiası yoktur.**

**G01-FLD-01 — Uygulama/sıvı profil kaydı (ürün dosyası, yeni firmware özelliği değil):** Her hedef uygulama için ayrı bir kayıt açılmadan test kapsamı veya uygunluk kararı verilmez. Kayıt en az aşağıdaki alanları içerir:

- **Sıvı kimliği ve tehlikesi:** sıvı/karışım adı, konsantrasyon, varsa güncel güvenlik bilgi formu (SDS/GBF), yanıcılık/aşındırıcılık/toksisite ve özel sektör uygulamaları; bilinmeyenler **UNDEFINED**.
- **Çalışma zarfı:** sıvı sıcaklığı, viskozitesi, yoğunluğu, partikül/tortu olasılığı, giriş/çıkış basıncı, emiş yüksekliği ve olası sifon/geri akış; belirsiz parametrelere keyfî sınır atanmaz.
- **Dozaj gereksinimi (mevcut davranış korunarak):** v1.06 firmware'de zaten tanımlı hacim/dozaj hesapları, ayar sınırları, çalışma modları ve kalibrasyon mantığı **değiştirilmez ve yeniden tasarlanmaz**. Sıvıya bağlı debi, gerçek verilen hacim, ölçüm belirsizliği, tekrarlanabilirlik, çalışma çevrimi ve hortum ömrü yalnız ürün kabul/ölçüm koşulları olarak ayrı kaydedilir; yeni hesaplama ihtiyacı ancak somut kusur kanıtıyla yeniden değerlendirilir.
- **Islak hat ve mekanik uyum:** hortum, bağlantı, conta ve varsa valflerin gerçek konsantrasyon/sıcaklık/basınç/temas süresinde malzeme uygunluğu; üretici verisi ve gerektiğinde uygulamaya özgü doğrulama. Malzeme/hat seçimi **REVIEW** durumundadır.
- **Makine ve hata sınırları:** izin verilmeyen akış/doz, kaçak/taşma, tıkanma, kuru çalışma, ters akış, gerekecek bağımsız koruma ve durma sonrası kabul edilebilir hacim; G02 risk analizi olmadan koruma yeterli sayılmaz.
- **Aynı hattı tekrar kullanma koşulu (uygulanırsa):** sıvı değişimi, temizleme/doğrulama, çapraz bulaşma ve kalıntı kabul şartları. Ayrı hat kullanılıyorsa gerekçesi kaydedilir.
- **İzlenebilirlik:** uygulama/profil kodu, cihaz-hortum varyantı, firmware blob/binary SHA, kalibrasyon tarihi ve koşulları, ham ölçüm verileri ve yetkili onay.

**Güvenli kabul prensibi:** Sıvı profili olmadan cihazın desteklediği sıvı listesi oluşturulmaz. Bir profil için alınan PASS başka sıvıya, farklı hortuma veya yeni çalışma zarfına taşınamaz. G06 dozaj kalibrasyonu ve AC-PRO-01 STOP sonrası ek doz/geri akış ölçümleri her onaylı uygulama zarfını kapsamalıdır. İlgili tehlike gerektirirse proses düzeyinde bağımsız korumalar tasarlanıp ayrıca kabul edilir. Henüz **hiçbir sıvı profili onaylanmamıştır**.

**KAYIT STATÜSÜ:** Çoklu sıvı uygulama hedefi **REQUIREMENT_APPROVED**; tekil sıvı/hortum/proses profilleri **UNDEFINED**, tasarım/kimyasal uyum **REVIEW**, G01–G10 genel kapıları **NOT_RUN**, **PHYSICAL_NOT_RUN**, **RELEASE_BLOCKED**.

**Boş fiziksel kabul kayıt formu (2026-11-28):** [FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md) hazırlandı. Yalnız sıvı/ıslak hat/ölçüm verisi ve yetkili kabul kanıtı alanları sağlar; **gerçek sıvı seçimi, fiziksel test, yeni firmware hesaplaması veya PASS yoktur**.

## 1. Kaynakta kanıtlanan davranış ile açık riskin ayrımı

- v1.06 `setup()` motor STEP'i LOW, RNG'yi idle yapar, D5 Remote için `INPUT_PULLUP` kullanır ve açılışta LOW kontağın önce kararlı HIGH görülmeden otomatik start vermemesini amaçlar.
- `lcd.begin()` başarısızsa `hwForceIdle()` çağrılıp açılış akışı durur. USB V2 `x` STOP, V2 CRC16-CCITT-FALSE ve kuyruk denetimi kaynakta bulunur; RS485/Modbus RTU bulunmaz.
- `dose()`/`pump()` STEP için beklemeli `delayMicroseconds()` kullanır. Yazılımın bu mantığı **fiziksel en-kötü STOP gecikmesi ölçümü değildir**.
- `saveSettingsAtomic()` ve P0-04 korumaları, CRC/tanık ve motor inhibit denetimleri içerse de gerçek EEPROM kesinti/yeniden başlama dayanımı ölçülmemiştir.
- Güncel RAM-only SHA'ya bağlı **tarihsel** AVR 8/16 MHz 2/2, native 8/8 (her koşuda 106/106) ve iki negatif mutant yakalama kanıtı vardır. Bu belge bunları yeniden çalıştırmaz.
- Nominal 3.400 µs/byte simAVR EEPROM QA 4/4 geçmiş PASS, **fiziksel EEPROM programlama süresi, tüm ISR yolları veya stack tepe PASS değildir**.
- Watchdog, kalite ekibinin inceleme başlığıdır; onaylı timeout, besleme politikası, reset/fault davranışı ve kabul eşiği tanımlanmamıştır. İmplementasyon/PASS iddia edilmez.

## 2. Kabul şartnamesi taslağı

| ID | Gereksinim / olay | Zorunlu gözlem ve ham kanıt | Kabul kuralı | Bugünkü statü |
|---|---|---|---|---|
| AC-STP-01 | Yerel START/STOP, Dose/Pump/Cal normal ve iptal | STOP giriş olayı, son STEP yükselen kenarı, RNG seviyesi, `in_action`/durum izi | `t_last_STEP-t_STOP <= T_STOP_MAX`; durduktan sonra ilave STEP=0, RNG yanlış aktif=0 | Sınır tanımı REVIEW; fiziksel NOT_RUN |
| AC-STP-02 | USB V2 `x`, yanlış/eksik/taşan CRC frame, 32-byte UART kuyruğu ve yoğun trafik | UART alım-zaman izi, parser kararı, STEP/RNG izleri | STOP önceliği korunur; beklenmeyen START/STEP=0; onaylı `T_STOP_MAX` aşılmaz | Fiziksel NOT_RUN |
| AC-STP-03 | Remote D5 Hold/Pulse, açılışta LOW, sıçrama/yeniden kapanma | D5 seviyeleri ve 30 ms debounce gözlemi, STEP/RNG, boot/armed durumu | Açılış LOW'dan otomatik start=0; yeni geçerli olay dışında hareket=0 | Fiziksel NOT_RUN |
| AC-STP-04 | STOP sırasında EEPROM yazma / I²C gecikme / ekran arızası | STOP girişinden son STEP'e süre, EEPROM busy, I²C hat/timeout izi | G01/G02 onaylı en-kötü `T_STOP_MAX` sağlanır; fail-closed sonrası hareket=0 | REVIEW / NOT_RUN |
| AC-EEP-01 | Yeni kayıt, CRC/marker/tanık ve güç kaybı | Test öncesi/sonrası EEPROM ham dump, CRC, state ve zaman damgalı güç/EEPE izi | Geçerli eski committed verinin izinsiz silinmesi=0; yanlış `NEW_READY`=0 | Fiziksel NOT_RUN |
| AC-EEP-02 | İlk kayıt kurtarma ve servis kilidi | 50 kesinti sınıfı, aday sürüm/CRC, kullanıcı yerel onayı ve motor inhibit logu | 17/48 yalnız REVIEW; 31/48 SERVICE_HOLD, otomatik motor izni=0; eski 48/48 aday DO_NOT_PROMOTE | REVIEW / fiziksel NOT_RUN |
| AC-EEP-03 | EEPROM ömrü ve yeniden yazma koşulları | Konfigürasyon, byte başına yazım sayıları, sıcaklık/gerilim koşulları, üretici/veri sayfası ve kullanım döngüsü | G01'de onaylı ömür, sıcaklık, gerilim ve hata toleransına uyum | REQUIREMENTS_REVIEW |
| AC-RST-01 | İlk enerji, brownout, manuel reset ve güç geri dönüşü | Besleme/RESET, STEP/DIR/RNG, D5, LCD-ready, EEPROM boot state zaman hizalı iz | Seçenek 1: **yeni geçerli yerel/USB/Remote START öncesi STEP=0, RNG yanlış-pozitif=0**; D5 boot LOW için HIGH→LOW taze geçiş; önceki çalışmayı otomatik sürdürme yok | REQUIREMENT_APPROVED; G04/PHYSICAL NOT_RUN |
| AC-RST-02 | LCD init başarısızlığı ve sürücü enable/güç varyantı | LCD başlatma durumu, STEP/RNG/driver ENABLE, MCU/sürücü kimliği | LCD başarısızken hareket=0; güvenli çıkış seviyesi donanım şemasıyla teyit | REVIEW / fiziksel NOT_RUN |
| AC-WDT-01 | Watchdog gerekip gerekmediği ve reset sonrası davranış | G02 risk gerekçesi, sorumlu onayı, varsa `T_WDT`, fault/reset izleri | Gereksinim tanımlanıp onaylanmadan WDT yaması ve PASS yok | REQUIREMENT_UNDEFINED |
| AC-MEM-01 | Tüm ISR yollarında heap/stack taşmaması | İki F_CPU, UART RX+Timer1+EEPROM+LCD birleşik PC/SP izi, tamamlanmış SPH/SPL ve heap haritası | G02/G03 tarafından onaylanan `M_STACK_MIN` sağlanır; kanıtlı tüm yollar | REVIEW |
| AC-ELC-01 | 5V/16 MHz ve 3,3V/8 MHz Pro Mini, A4988/DRV8825, mikro-adım ve RNG röle | Yetkili şema/netlist, fiziksel varyant, besleme/akım/ısı/lojik seviye, motor faz ve COM/NO ölçüm dosyaları | G01/G02/G05'te onaylı elektriksel/termal sınır ve güvenli durum | REVIEW / fiziksel NOT_RUN |
| AC-PRO-01 | Endüstriyel proses sıvısında STOP sonrası fazla doz | STOP ile son STEP zaman izi, çıkışta gravimetrik/hacimsel ek doz, Qmax, hortum-basınç-sıvı koşulları | `T_STOP <= T_STOP_MAX` ve `V_OVERRUN <= V_OVERRUN_MAX`; iki eşik G01/G02/G06 onayı bekler | REQUIREMENTS_REVIEW / fiziksel NOT_RUN |
| AC-PRO-02 | Hortum aşınması, tıkanma, sızıntı, sifon/geri akış, motorda adım kaybı | Onaylı proses tehlike analizi, bağımsız akış/basınç algılama ihtiyacı ve doğrulanmış arıza izleri | G02/G05/G06 risk azaltımı ve önceden belirlenmiş proses/hata sınırları | NOT_RUN |
| AC-PRO-03 | PLC Remote kuru kontak ve makinenin bağımsız güvenli durumu | Yetkili elektrik şeması, izolasyon ve 24V-5V/3.3V seviye uyumu, stop/restart doğrulama kanıtı | G02/G05 onaylı arayüz, yanlış START=0 ve güvenlik fonksiyonu bağımsızlık değerlendirmesi | NOT_RUN |
| AC-FLD-01 | Her uygulama için sıvı tehlikesi ve ıslak hat uyumu | Sıvı profili, SDS/GBF (varsa), konsantrasyon ve sıcaklık, hortum/conta/bağlantı üretici verileri ve uyum kanıtı | G01/G02/G05 onaylı sıvı-ıslak hat eşlemesi; belirsiz/uyumsuz kombinasyon kullanılmaz | REQUIREMENTS_REVIEW / NOT_RUN |
| AC-FLD-02 | Sıvıya ve proses zarfına göre dozaj metrolojisi | Ölçülmüş debi, komut hacmi-gerçek hacim, belirsizlik, tekrar edilebilirlik; sıcaklık/viskozite/basınç/hortum ömrü koşulları | G01/G06'da önceden onaylanacak sıvı bazlı hata ve doz sınırları | NOT_RUN |
| AC-FLD-03 | Sıvı değişimi, kalıntı, kaçak, sifon/geri akış | Ayrı/ortak ıslak hat kararı, temizleme ve kalıntı kanıtı (gerekiyorsa), kaçak/geri akış arıza senaryoları | G02/G05/G06 gereksinimleri ve önceden kararlaştırılmış proses sınırları | NOT_RUN |

`T_STOP_MAX`: ürün güvenlik hedefinden türetilecek izinli maksimum durma tepkisi; **henüz sayı atanmadı**.  
`T_WDT`: varsa risk analizinden türetilecek watchdog süresi; **tanımlanmadı**.  
`M_STACK_MIN`: tüm yollar için onaylı minimum RAM güvenlik payı; **henüz sayı atanmadı**.

Ölçüm toleransı, örnekleme hızı, cihaz kalibrasyonu ve kabul örneklem sayısı da G01/G02 onayından önce keyfi belirlenmeyecektir. STOP çıktısındaki RNG, motorun gerçek dönmesi veya sıvı akış sensörü değildir.

## 3. Ölçüm kanıtı şablonu (gerçek fiziksel test için önkoşul)

Her senaryoda kayıt alanları:
- Gereksinim ID / risk ID / testi onaylayan yetkili kişi.
- Pro Mini varyantı ve gerçek saat/gerilim; A4988/DRV8825 taşıyıcı, mikro-adım ayarı, motor/hortum/dış sürücü/role revizyonu.
- `main` commit ve `.ino` blob SHA; **karttaki gerçek derlenmiş ELF/HEX binary SHA**, derleyici/kütüphane sürümleri.
- Ölçüm cihazının modeli, seri no, kalibrasyonu, örnekleme hızı, ölçüm belirsizliği; test düzeneği/korumalar.
- Giriş uyaranı, tam olay zamanı, güç/RESET/EEPROM/UART/D5/STEP/RNG iz dosyaları; ham EEPROM pre/post görüntüsü.
- Önceden belirlenmiş limit, gözlenen min/maks, tekrar sayısı, her FAIL ve sapma kaydı, bağımsız gözden geçirme.

Fiziksel test sadece **yetkin ve yetkili kişiler** tarafından onaylı risk analizi, uygun güç kesme, bağımsız güvenlik ve uygun test ortamı altında planlanıp değerlendirilmelidir. Bu belge elektriksel cihaz üzerinde işlem başlatma veya personelsiz test talimatı değildir.

## 4. Risk ve bağımlılık sırası

1. **G01 + G02 = NOT_RUN; gereksinim taslağı REVIEW:** Ürünün kullanım amacı, sıvı tehlike sınıfı, maksimum proses etkisi, kabul edilebilir STOP tepki süresi, kullanıcı seçim 1 restart politikasının G02 risk değerlendirmesi, EEPROM veri kaybı toleransı, watchdog gereksinimi ve bağımsız güvenlik yolu için **yetkili karar**. Bu olmadan sayısal PASS tanımsızdır.
2. **G03 = NOT_RUN; kısmi yazılım delili REVIEW:** Bu SHA için tarihsel host/AVR sonuçlarını koru; birleşik ISR/stack tüm-yol, STOP en-kötü zamanlama ve gerçek reset kapsamı eksik.
3. **G04/G05 NOT_RUN:** Onaylı gereksinimler ve eksiksiz elektrik şeması sonrası ayrı fiziksel kabul; ZIP Rev3 taslak güç/role ve EDA bağlantıları üretime onaylı değil.
4. **G06–G10 NOT_RUN:** Metroloji, dayanıklılık/EMC, üretim, düzenleyici kapsam ve bağımsız serbest bırakma; gerçek delil olmadan kapanmaz.

## 5. Teslim ve çalışma kilitleri

- Yalnız `main`. Yeni branch veya geçici uzak branch **oluşturma**; rebase/force-push yok.
- GitHub Actions **kesinlikle kullanma**: workflow ekleme, run, re-run, dispatch, scheduled run yok. 3 Kasım tarihli 50 run izni geçerli yeni yetki değildir. Her doküman commit mesajında `[skip ci]`.
- Work/Codex, mevcut otomasyonları değiştirme, istenmeyen firmware mimarisi/refactoring ve arşive müdahale yok.
- Güncel v1.06 `.ino` SHA `957f963...`, v1.05 `b737292...` ve değişmemiş header'lar korunur. Yeni somut kusur yokken firmware yaması yok.
- Gerekli yeni yazılım testleri yalnız hedefli, pozitif/negatif/regresyon ve 8/16 MHz AVR; tarihsel sonuçlar yeni PASS gibi gösterilmez.
- Her iş sonunda canlı `main` HEAD ve tüm korunan blob SHA'ları doğrulanır; `RELEASE_BLOCKED`/fiziksel `NOT_RUN` korunur.

**Tek sonraki somut G01 işi:** Mevcut v1.06 ayar/kalibrasyon **alanlarının kaynak ve arayüz referanslarını**, [sıvı bazlı fiziksel kabul kayıt şablonundaki](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md) ilgili kanıt alanlarıyla **yalnız statik izlenebilirlik eşlemesi** yap. Hesaplamalara veya sınırlara dokunma; kullanıcıdan mevcut mL/doz sınırlarını yeniden isteme ve yeni PASS üretme. G02/G06 fiziksel limitler sıvı/hortum/proses tanımlanıncaya kadar açık, G01–G10 NOT_RUN ve RELEASE_BLOCKED korunur.
