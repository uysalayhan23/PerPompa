// SOFT-10 QA ONLY: synthetic, independently valid HW+EEPROM images for AVR sim.
// These are NOT physical HW confirmation or EEPROM power-cut evidence.
#include <array>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include "hw-setup-runtime.h"
#include "p004-migration-guard-candidate.h"

struct ModelEeprom {
  std::array<uint8_t,1024> bytes;
  ModelEeprom() { bytes.fill(0xff); }
  uint8_t read(int p) const { return bytes.at(static_cast<size_t>(p)); }
  void update(int p,uint8_t b) { bytes.at(static_cast<size_t>(p))=b; }
};

int main(int argc,char **argv) {
  if(argc!=3)return 2;
  for(unsigned profile=0;profile<2;profile++) {
    const uint32_t hz=profile==0?16000000UL:8000000UL;
    ModelEeprom ee;
    p004_migration_candidate::Gate<ModelEeprom> migration(ee);
    const int values[perpompa_p004::kItems]={0,100,0,100,0,0,1,1000,0,0,0};
    if(!migration.save(values,true) ||
       migration.boot(nullptr)!=p004_migration_candidate::kNewReady)return 2;
    perpompa_hw::SafeSetup<ModelEeprom> hw(ee,hz);
    hw.boot();
    if(!hw.enter(true,true,true) ||
       !hw.chooseBoard(profile==0?perpompa_hw::kProMini5V16MHz:
                                  perpompa_hw::kProMini3V3_8MHz) ||
       !hw.nextPage() || !hw.nextPage() ||
       !hw.confirmAndSave(true,true,true,true) ||
       !hw.permit(perpompa_hw::kLocalPump,false) ||
       !hw.permit(perpompa_hw::kRemotePump,false) ||
       !hw.permit(perpompa_hw::kUsbPump,false))return 2;
    FILE *out=fopen(argv[profile+1],"wb");
    if(!out)return 2;
    const bool ok=fwrite(ee.bytes.data(),1,ee.bytes.size(),out)==ee.bytes.size();
    if(fclose(out)||!ok)return 2;
  }
  puts("SOFT10_SYNTHETIC_HW_EEPROM_FIXTURE=2/2 PASS; PHYSICAL_CONFIRMATION=NOT_RUN");
  return 0;
}
