# PerPompa v1.06 — Mevcut Dozaj/Kalibrasyon Alanları ile Fiziksel Kabul Şablonu Kaynak Eşlemesi

**Kayıt:** G01-SRCMAP-01, 28 Kasım 2026  
**Durum:** `SOURCE_REVIEW_ONLY / NO_NEW_TEST / PHYSICAL_NOT_RUN / RELEASE_BLOCKED`.  
**Canlı `main` başlangıç HEAD:** `9dd14e0d849e8406f03db02b13a48d14d21fea2d`.  
**Tek bağlayıcı v1.06 kaynak blob:** `957f963c1d4f59a04f18a896e9f6c92890061a49`.  
**Hedef boş form:** [FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md).

**Kullanıcı kilidi (G01-CALC-LOCK):** Bu eşleme, mevcut algoritma, aralıklar, kalibrasyon, UI/USB/Remote davranışı veya firmware dosyalarını **değiştirmez**. Dozaj hesabının doğruluğu yeniden sınanmadı; yeni kusur iddiası yok. Aşağıdaki satırlar yalnız belirtilen kaynağın **statik okumasıdır**. Satır aralıkları, yukarıdaki sabit .ino blob'u içindir; başka blob'a kanıtsız taşınmaz.

## 1. Mevcut yerel arayüz → kabul formundaki alan

| Kaynakta görülen mevcut alan | .ino satırı / kaynak belirteci | Kayıt formunda karşılığı | Not ve kanıt sınırı |
|---|---|---|---|
| `menu[1]` **Volume**, değer/ondalık/limit | L161–166, L270–275, L504–511 | `V_TARGET`, birim, seçilmiş mevcut ayar | Kaynak `lim=9999`; ondalık değer birimle değişir. Bu sayı fiziksel mL kapasitesi veya sıvı bazlı PASS değildir. |
| `menu[2]` **V.Unit** | L168–174 | Hedef hacmin birimi | Seçenekler `mL / uL / rot`; `rot` doğrudan mL ölçümü değildir. Birim ve varsa fiziksel dönüşüm kanıtı ayrıca kaydedilir. |
| `menu[3]` **Speed** | L176–181, L276–281, L513–520 | Komut edilen hız/debi ve çalışma koşulu | Kaynak `lim=999`; gösterim ondalığı birime bağlı. Gerçek debi ayrıca ölçülür. |
| `menu[4]` **S.Unit** | L183–189 | Komut edilen hız/debi birimi | `mL/min / uL/min / rpm`. `rpm` sıvı debisinin ölçülmüş değeri değildir. |
| `menu[5]` **Direction** | L191–196, L521–526 | Seçili CW/CCW ve proses hat yönü kaydı | DIR çıkışındaki mantık gerçek sıvı geri akışını doğrudan ölçmez. |
| `menu[6]` **Mode** | L198–204, L409–425 | Komut modu ve ölçüm senaryosu | `Dose / Pump / Cal.`; farklı mod verileri birbirine karıştırılmaz. |
| `menu[7]` **Cal.** | L206–211, L70–74, L98–99 | Kullanılan mevcut kalibrasyon değeri, birimi, kayıt kanıtı | Ekran `mL`, `CALIBR_DECIMALS=3`, `lim=20000`; kalibrasyon referansı `30` dönüş ve `30` saniye. Bunlar mevcut parametrelerdir, yeni fiziksel tolerans değildir. |
| `menu[8]` **Save Sett.** | L213–217, L427–434, L589–603 | Kalibrasyon/ayar kalıcılığı ve EEPROM izlenebilirliği | Kayıt fonksiyonunun varlığı güç kesintisi güvenliği kanıtı değildir: P0-04 `REVIEW/SERVICE_HOLD`. |
| `menu[9]` **USB Ctrl** | L219–223, L437–478, L605–653 | Komut kaynağı `USB` ve kullanılan gerçek gönderim verisi | USB V2 ayrıntıları aşağıda; gerçek doz için harici hacim ölçümü gerekir. |
| `menu[10]` **Remote** | L225–230, L671–720 | Komut kaynağı `Remote`, Hold/Pulse, STOP/restart kanıtı | D5 `INPUT_PULLUP` kuru kontak; makine güvenlik işlevi veya PHYSICAL PASS değildir. |
| `menu[11]` **HW Setup** | L232–236, L380–388 ve `hw-setup-profile.h` | Kart/clock/driver/mikro-adım varyantı ve onaylayan | Kaynak seçimleri gerçek elektrik bağlantısını otomatik ölçmez. |

UI ölçüm satırı için en az `komut kaynağı, Mode, Volume, V.Unit, Speed, S.Unit, Direction, Cal. ve HW Setup` değerleri birlikte saklanır. `Volume` ve `Speed` gösterimlerindeki ondalık/birim ayrımı kullanılmadan sayısal ham değer doğrudan fiziksel mL/mL-dakika kabul edilmez.

## 2. Mevcut hesap akışı → ölçüm kanıtı bağı (formül değişikliği yok)

| Akış / kaynak bağı | Statik kaynak konumu | Fiziksel formun ilgili alanı |
|---|---|---|
| UI değerleri → `steps_calc(menu[1], menu[2], menu[7], decimals)` | L283, L528, `steps_calc` L794–804 | `V_TARGET`, birim, Cal., komut adımı; gerçek `V_DELIVERED` ayrıca ölçülür |
| UI hız + kalibrasyon → `delay_us_calc(menu[3], menu[4], menu[7], decimals)` | L284, L529, `delay_us_calc` L807–818 | Komut hızı, hız birimi, kullanılan Cal.; gerçek debi ve belirsizlik ayrı ölçülür |
| Komut edilen STEP üretimi | `dose` L726–746, `pump` L763–775 | STEP zaman izi; `T_STOP` fiziksel/bağımsız ölçüm gerektirir |
| Sabit kaynak motor varsayımları | `STEP_MODE=4`, `STEPS_PER_FULL_ROT=200`, D7 STEP/D6 DIR, L61–65 | Fiziksel sürücü mikro-adım bağlantısı ve motor/revizyon kanıtı; ayar değişikliği değil |
| `CALIBR_STEPS` / `CALIBR_DELAY_US` | L70–74, L98–99, L420–423 | Cal. modu/kaynak referansı; gerçek dönme, süre ve verilen sıvı ayrıca doğrulanır |
| `RNG_PIN=A0` / `set_rng_running` | L52–59, L581–587 | Yazılımdan komut edilen hareket durumu; **akış/debi/dönüş sensörü değildir** |
| Birim/ondalık seçiminden sonra yeniden hesap çağrısı | L504–529 | Kullanıcı tarafından seçilmiş **mevcut** gösterim birimi; fiziksel ölçümle karıştırılmaz |

**Kaynak sınırı:** `steps_calc` ve `delay_us_calc` fonksiyonları eşlendi; hiçbir sayısal sonuç yeniden hesaplanıp PASS yapılmadı. `V_DELIVERED`, `V_OVERRUN`, `V_BACKFLOW`, ölçüm belirsizliği ve hortum ömrü firmware tarafından fiziksel sensör verisi olarak sağlanmaz. Sıvı bazlı veriler [boş kabul formuna](FLUID_APPLICATION_ACCEPTANCE_TEMPLATE.md) dış ölçüm kanıtı olarak girilecektir.

## 3. USB V2 / Remote → aynı kayıt alanları

| Kaynak yolu | Statik parametre haritası | Form alanı |
|---|---|---|
| USB V2 `Dose` | `v2-parser.h`: `@2|d|...` komutu; `usbApplyEvent` L628–637: `e.value[0]` hacim, `e.value[1]` hız, `e.value[2]` isteğe bağlı Cal. (0 ise `menu[7]`) | `V_TARGET`, komut hızı, kullanılan Cal., komut kaynağı `USB-Dose`; kullanılan birim sözleşmesi/kayıt mesajı ayrıca saklanır |
| USB V2 `Pump` | `usbApplyEvent` L618–627: `e.value[0]` hız, `e.value[1]` isteğe bağlı Cal. | Mod `Pump`, komut hızı, kullanılan Cal., ölçülmüş gerçek debi |
| USB V2 `Calibrate / Write` | `usbApplyEvent` L616–617 ve L639–650; `p0-02-usb-parser.h` olay dönüşümleri | Kalibrasyon komutu veya ayar kayıt olayı; fiziksel kalibrasyon kabulü değildir |
| USB STOP / reject | `p0-02-usb-parser.h`: `x` STOP; `usbApplyEvent` L611–615 | STOP komut kaynağı, `T_STOP` ve akış kesilmesi ölçümü |
| Remote `Hold/Pulse` | L41–50, L148–151, L694–720 | D5 kontak/komut kaynağı, resetten sonra yeni START koşulu; `G04 NOT_RUN` |
| Yerel `Start` | `menu[0]`, L409–425 | Komut kaynağı `LOCAL`; ilgili mod, ayar, ölçüm ID |

**Önemli:** USB V2 alanları protokolün sayısal değerleridir; kullanılan birimin fiziksel karşılığı kayıtlı komut sözleşmesi ve uygulama kanıtıyla netleştirilmeden hacim doğruluğu PASS yazılamaz. `vol_uL` / `rate_uL_min` adları (L80–82, L625, L636) kaynakta bulunur; yalnız isimden yeni bir protokol kuralı veya tolerans uydurulmaz.

## 4. Kontrol/EEPROM güvenlik bağı ve kapılar

- `hwMotorAllowed` (L658–669), migration ve HW Setup başlatma izin kapılarını çağırır; **yalnız kaynak bağıdır**, gerçek motor/bağımsız STOP güvenliği değildir.
- `saveSettingsAtomic` (L589–603), `settingsStore` / `migrationGate` ve `p0-04-settings-store.h` kayıt yolları EEPROM'la ilişkilidir. **17/48 REVIEW, 31/48 SERVICE_HOLD, eski 48/48 DO_NOT_PROMOTE** aynen sürer. Fiziksel kesinti/kurtarma PASS değil.
- Reset politika Seçenek 1 korunur: Remote boot LOW önce HIGH bırakma + yeni LOW kapanma ister (L148–151, L702–715); eski doz otomatik sürmez. **G04 fiziksel NOT_RUN**.
- Sabit yazılım hesapları ve UI aralıkları kullanıcı onayı olmadan değiştirilmez. Mevcut kaynakta **yeni kanıtlanmış hesap kusuru raporlanmadı**.
- Güncel v1.06 blob için [RAM_20261103_AVR_SOURCE_QA.md](RAM_20261103_AVR_SOURCE_QA.md) içindeki 8/16 MHz AVR 2/2, tam setup/loop native 8/8 ve negatif mutant 2/2 bulguları **2026-11-03 tarihsel PASS**'tır; bu eşleme yeni koşu değildir. Gerçek stack tepe ve bütün ISR yolları `REVIEW/NOT_RUN`.
- Bu belge hiçbir sıvı profili onaylamaz: `AC-FLD-01/02/03`, `AC-PRO-01/02/03`, G01–G10 `NOT_RUN`; `PHYSICAL_NOT_RUN / RELEASE_BLOCKED`.

**Sonuç:** G01–G06 kanıt formunun yazılım girdileri kaynak SHA ile eşlendi (`SOURCE_REVIEW_ONLY`). Kaynak/hesap/kalibrasyon değiştirilmedi, yeni PASS yoktur.
