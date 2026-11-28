# PerPompa v1.06 — v1.05 + I²C LCD

**Durum (2026-11-28 POL-01):** Kullanıcı onaylı **aktif geliştirme hedefi v1.06 I²C LCD**. v1.05 korunmuş referanstır. Güncel kaynak için tarihsel AVR 8/16 MHz 2/2 PASS ve native 8/8 PASS bulunur; gerçek LCD/pompa/EEPROM/STOP fiziksel testleri NOT_RUN, G01–G10 NOT_RUN, RELEASE_BLOCKED.

## Tek işlevsel değişiklik
v1.05'teki HD44780 16×2 LCD, D8–D13 paralel sürücüsü yerine PCF8574 tabanlı I²C backpack ile `Wire + hd44780_I2Cexp` üzerinden çalıştırılır. SDA=A4, SCL=A5. 16×2 metinler ve enkoder etkileşimi korunur.

v1.05'e göre yalnız LCD sürücüsü ve ekranın ilk başlatılamaması halinde motorun pasif kalması güvenlik kapısı eklenmiştir. **Güncel v1.06 `.ino` Git blob SHA:** `957f963c1d4f59a04f18a896e9f6c92890061a49` (RAM-only). Önceki LCD fail-closed sürüm SHA: `55b19a8b1017bf1924dc568439f920ec9c90064f`; ilk LCD-only sürüm SHA: `7933e4fe697a8778603ba553eb620e7788dc5ede`. Referans v1.05 kaynak SHA: `b737292fdf33eec5aa62dac662d698f0dc705c01`.

Diğer altı header birebir v1.05 Git bloblarıdır. Motor STEP, menü, kalibrasyon, USB, Remote giriş, RNG, EEPROM/P0-04 ve güvenlik kuralları değişmedi. Yeni alan protokolü, ağ menüsü veya haberleşme donanımı eklenmemiştir.

## Derleme kanıtı
Windows / Arduino CLI 1.5.2-rc.1 / AVR Boards 1.8.8 / hd44780 1.3.2, TimerOne 1.1.1, ClickEncoder. **Tarihsel LCD fail-closed SHA 55b19a8...:** 16 MHz Flash 27.540/30.720, 8 MHz 27.536/30.720; statik RAM 1.368/2.048 (kalan 680). **Güncel RAM-only SHA 957f963... için ayrı tarihsel AVR kaydı:** 16 MHz Flash 26.760/30.720, 8 MHz 26.756/30.720; statik RAM 1.362/2.048 (statik kalan 686), 2/2 PASS. Aynı güncel kaynakla ilişkili gerçek `setup()/loop()` native 8/8 koşuda 106/106 kontrol ve 2/2 negatif mutant yakalama kaydı `RAM_20261103_AVR_SOURCE_QA.md` içindedir. Bunlar yeni çalıştırılmış testler değildir. `AVR_ACCEPTANCE.md` önceki sürümlerin tarihsel ölçümlerini korur. Boş RAM değeri stack için garantili güvenlik marjı sayılmaz.

**Yeni kabul hazırlığı (2026-11-28):** [STOP/EEPROM/reset gereksinim ve ölçüm matrisi](ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md) REVIEW / PHYSICAL_NOT_RUN statüsündedir; G01/G02 sayısal sınırları henüz onaylı değildir. Çalışma yalnız `main` dalında, Actions kesin yasak ve firmware kaynağı korunarak sürer.

Fiziksel LCD, kart ve pompa doğrulanmadığı için bu kaynak sürümü henüz üretim kullanımına onaylı değildir. Kök `AGENTS.md` ile v1.05 manifestosunun kullanıcı onaylı 2026-11-28 POL-01 sürüm devir ekleri, koruma ve test kilitlerini gevşetmeden geçerlidir. v1.05 arşivleme HOLD; P0-04 otomasyonunun aktif çalıştığı teyitli değildir ve ayarlarına dokunulmaz. Mevcut PDF kullanıcı kılavuzu korunur; Engineering Manual fiziksel kabulden sonra.
