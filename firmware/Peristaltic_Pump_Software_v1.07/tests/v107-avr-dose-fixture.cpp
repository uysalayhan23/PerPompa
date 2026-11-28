// SOFT-11 QA ONLY: short Dose mode EEPROM/HW permit fixtures for simavr.
// Synthetic approval; never a physical HW profile or pump acceptance.
#include <array>
#include <cstdint>
#include <cstdio>
#include "hw-setup-runtime.h"
#include "p004-migration-guard-candidate.h"

struct ModelEeprom {
  std::array<uint8_t,1024> bytes;
  ModelEeprom() { bytes.fill(0xff); }
  uint8_t read(int p) const { return bytes.at(static_cast<size_t>(p)); }
  void update(int p,uint8_t b) { bytes.at(static_cast<size_t>(p))=b; }
};

int main(int argc,char **argv) {
  if(argc!=5)return 2;
  for(unsigned profile=0;profile<2;profile++) {
    const uint32_t hz=profile==0?16000000UL:8000000UL;
    for(unsigned remote=0;remote<2;remote++) {
      ModelEeprom ee;
      p004_migration_candidate::Gate<ModelEeprom> gate(ee);
      // 2 uL, 99.9 mL/min, Cal.=20.000 mL/30 turns: two steps per Dose.
      // All numbers are within existing project limits; formula is untouched.
      const int values[perpompa_p004::kItems]={0,2,1,999,0,0,0,20000,0,0,(int)remote};
      if(!gate.save(values,true)||gate.boot(nullptr)!=p004_migration_candidate::kNewReady)return 2;
      perpompa_hw::SafeSetup<ModelEeprom> hw(ee,hz);
      hw.boot();
      if(!hw.enter(true,true,true)||
         !hw.chooseBoard(profile==0?perpompa_hw::kProMini5V16MHz:
                                perpompa_hw::kProMini3V3_8MHz)||
         !hw.nextPage()||!hw.nextPage()||
         !hw.confirmAndSave(true,true,true,true)||
         !hw.permit(perpompa_hw::kLocalDose,false)||
         !hw.permit(perpompa_hw::kRemoteDose,false))return 2;
      FILE *out=fopen(argv[1+profile*2+remote],"wb");
      if(!out)return 2;
      const bool ok=fwrite(ee.bytes.data(),1,ee.bytes.size(),out)==ee.bytes.size();
      if(fclose(out)||!ok)return 2;
    }
  }
  puts("SOFT11_SYNTHETIC_DOSE_FIXTURES=4/4 PASS; REAL_HW_CONFIRMATION=NOT_RUN");
  return 0;
}
