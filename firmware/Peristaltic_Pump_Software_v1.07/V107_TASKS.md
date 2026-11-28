# PerPompa v1.07 — Aktif Görev ve Kanıt Defteri

**Açılış:** 28 Kasım 2026 · **Sürüm kararı:** POL-02 · **Çalışma dalı:** yalnız `main`  
**Kaynak başlangıç blob'u:** `957f963c1d4f59a04f18a896e9f6c92890061a49` — v1.06 ile bit-bit aynı, yalnız v1.07 sketch dosya yolu kullanıldı.  
**Durum:** `SOURCE_UNCHANGED / NO_NEW_TEST / PHYSICAL_NOT_RUN / RELEASE_BLOCKED`.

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

## Tek sonraki somut iş — G06 ölçüm kanıtı hazırlığı

Sıvı/hortum/proses henüz belli değilken [FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md) formunda **ölçüm yöntemi ve belirsizlik/tekrarlanabilirlik kanıt alanlarını** tamamla: ölçüm cihazı ve kalibrasyon, gerçek sıcaklıkta yoğunluk (gerektiğinde), tekrarların ham verisi ve izlenebilirlik. **Hiçbir sayısal güvenlik limiti veya yeni dozaj hesabı uydurma; gerçek fiziksel test yapma; firmware'i değiştirme.** Olası teknik kusur ancak ayrı kaynak kanıtıyla onaylı minimal iş olabilir.

**Çalışma kısıtları:** Yalnız `main`, `[skip ci]`, no Actions/branch/force-push/Work/Codex, donmuş v1.06 klasörüne yazma yok. Her teslimde canlı remote HEAD, v1.07/v1.06/v1.05 blob SHA ve v1.06 başlangıç ağaç eşitliği doğrulanır.
