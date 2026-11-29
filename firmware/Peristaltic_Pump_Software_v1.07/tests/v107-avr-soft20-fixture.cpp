// SOFT-20: synthetic, source-oracle EEPROM images for the real-ELF UART replay
// test. These do not model EEPROM EEPE busy timing or power interruption.
#include <array>
#include <cstdint>
#include <cstdio>
#include "hw-setup-runtime.h"
#include "p004-migration-guard-candidate.h"

struct ModelEeprom {
  std::array<uint8_t, 1024> bytes{};
  ModelEeprom() { bytes.fill(0xff); }
  uint8_t read(int p) const { return bytes.at(static_cast<size_t>(p)); }
  void update(int p, uint8_t value) { bytes.at(static_cast<size_t>(p)) = value; }
};

static bool writeImage(const char *name, const ModelEeprom &ee) {
  FILE *f = fopen(name, "wb");
  if (!f) return false;
  const bool wrote = fwrite(ee.bytes.data(), 1, ee.bytes.size(), f) == ee.bytes.size();
  return fclose(f) == 0 && wrote;
}

int main(int argc, char **argv) {
  if (argc != 5) return 2;
  for (int profile = 0; profile < 2; ++profile) {
    const unsigned hz = profile == 0 ? 16000000UL : 8000000UL;
    ModelEeprom ee;
    p004_migration_candidate::Gate<ModelEeprom> migration(ee);
    int values[perpompa_p004::kItems] = {0, 100, 0, 100, 0, 0, 1, 1000, 0, 0, 0};
    if (!migration.save(values, true) ||
        migration.boot(nullptr) != p004_migration_candidate::kNewReady) return 2;
    perpompa_hw::SafeSetup<ModelEeprom> hw(ee, hz);
    hw.boot();
    if (!hw.enter(true, true, true) ||
        !hw.chooseBoard(profile == 0 ? perpompa_hw::kProMini5V16MHz :
                                       perpompa_hw::kProMini3V3_8MHz) ||
        !hw.nextPage() || !hw.nextPage() ||
        !hw.confirmAndSave(true, true, true, true) ||
        !hw.permit(perpompa_hw::kUsbPump, false)) return 2;
    if (!writeImage(argv[1 + profile * 2], ee)) return 2;
    values[7]++;
    if (!migration.save(values, false) ||
        migration.boot(nullptr) != p004_migration_candidate::kNewReady ||
        !writeImage(argv[2 + profile * 2], ee)) return 2;
  }
  puts("SOFT20_ORACLE=2/2 PASS; SYNTHETIC_EEPROM_NO_PHYSICAL_CLAIM");
  return 0;
}
