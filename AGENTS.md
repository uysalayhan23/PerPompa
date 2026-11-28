# PerPompa — Repository-wide agent guardrails

**2026-11-28 kullanıcı onaylı POL-01 devir kararı:** Tek yetkili **aktif geliştirme hedefi v1.06 I²C LCD**'dir. v1.05 kaynakları korunmuş referanstır; v1.04 arşivi kilitlidir. Bu karar **fiziksel kabul/ürün yayını değildir**: `PHYSICAL_NOT_RUN`, `RELEASE_BLOCKED`, G01–G10 ve eski EEPROM/ISR HOLD kapıları aynen sürer. Güncel v1.06 `.ino` Git blob'u `957f963c1d4f59a04f18a896e9f6c92890061a49`; v1.05 referans `.ino` blob'u `b737292fdf33eec5aa62dac662d698f0dc705c01` (yeni görevde canlı main ile yeniden kontrol edilir).

Her görevde önce aşağıdaki canlı GitHub dosyalarını oku:

1. Bu dosya ve `firmware/Peristaltic_Pump_Software_v1.05/REVISION_MANIFEST.md` (**kilitli güvenlik/kabul politikası; 2026-11-28 POL-01 dar sürüm devri üstündür**)
2. `firmware/Peristaltic_Pump_Software_v1.06/README.md`, `V106_TASKS.md`, `RAM_20261103_AVR_SOURCE_QA.md`, `AVR_ACCEPTANCE.md` (**güncel kaynak ile tarihsel kanıtı ayır**)
3. `firmware/Peristaltic_Pump_Software_v1.05/NEXT_TASK.md` ve `TEST_MATRIX.md` (**v1.05 döneminin tarihsel görev/regresyon kayıtları; v1.06 için otomatik aktif görev sayılmaz**)
4. Güncel v1.06 ve referans v1.05 `.ino` blob SHA'ları, canlı `main` HEAD ve v1.04 arşiv SHA'sı.

**Politika kilidi:** `REVISION_MANIFEST.md` ve kök `AGENTS.md` yalnız kullanıcının açık izniyle değiştirilebilir. v1.06'nın yeni ilerleme kayıtları `V106_TASKS.md` ve kaynak SHA'ya bağlı kanıtlarda tutulur; v1.05 `NEXT_TASK.md` / `TEST_MATRIX.md` geçmiş kayıtları silinmez ve değiştirilmeden korunur. Kuralların gevşetilmesi için bu dosyalara sessiz değişiklik yapılamaz.

**KESİN KİLİTLER — 2026-11-28 kullanıcı güncellemesi:** **YALNIZ `main`; yeni branch oluşturma. GitHub Actions kesinlikle yasak** (workflow ekleme, run/re-run/dispatch/schedule yok; 3 Kasım tarihli geçmiş sınırlı izin artık yeni yetki değildir). `firmware/archive/` değiştirme. No force-push, no Work/Codex. Bu yasakları başka bir görev veya eski test notu esnetemez. `[skip ci]`, beklenen HEAD kontrolü, uzak commit/blob SHA teyidi. Kanıtsız PASS/COMPLETE yazma; host/model testi AVR/hardware PASS değildir. v1.06 üretim kaynak değişikliği yalnız kanıtlanmış yeni kusur, tek aktif onaylı görev, en küçük yama, pozitif/negatif/regresyon kanıtları ve 8/16 MHz gerçek AVR kapıları sonrasında; v1.05/v1.04 kaynakları değiştirilmez. Tarihsel PASS yeni test gibi gösterilemez.

STOP/EEPROM/RESET kabul sınırları için [`ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md`](firmware/Peristaltic_Pump_Software_v1.06/ACCEPTANCE_PLAN_STOP_EEPROM_RESET.md) gereksinim ve ölçüm planı kaynağıdır; donanım/fiziksel PASS iddiası değildir.

Yeni sohbet, görev veya ajan başlaması bu kuralları kaldırmaz. Manifest/görev dosyaları okunamıyorsa **kod yazmayı durdur, READ_BLOCKED bildir.** Kullanıcının açık talebi olmadan kapsam genişletme.
