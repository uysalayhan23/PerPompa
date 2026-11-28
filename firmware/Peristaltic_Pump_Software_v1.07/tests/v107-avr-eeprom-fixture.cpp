#include <array>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <algorithm>
#include "p004-migration-guard-candidate.h"

struct HostEeprom {
  std::array<uint8_t,1024> bytes;
  HostEeprom() { bytes.fill(0xff); }
  uint8_t read(int p) const { return bytes.at(static_cast<size_t>(p)); }
  void update(int p, uint8_t v) { bytes.at(static_cast<size_t>(p))=v; }
};

static bool writeImage(const char *path,const HostEeprom &ee){
  FILE *out=fopen(path,"wb");
  if(!out)return false;
  size_t n=fwrite(ee.bytes.data(),1,ee.bytes.size(),out);
  return fclose(out)==0 && n==ee.bytes.size();
}
int main(int argc,char **argv) {
  if(argc != 4) return 2;
  HostEeprom ee;
  p004_migration_candidate::Gate<HostEeprom> gate(ee);
  const int vals[perpompa_p004::kItems] = {0,100,0,100,0,0,0,1000,0,0,1};
  if(gate.boot(nullptr)!=p004_migration_candidate::kLegacyNeedsReview ||
      !gate.save(vals,true) || gate.boot(nullptr)!=p004_migration_candidate::kNewReady) return 2;
  int readback[perpompa_p004::kItems]={};
  if(gate.boot(readback)!=p004_migration_candidate::kNewReady ||
      !std::equal(std::begin(vals),std::end(vals),std::begin(readback))) return 2;
  HostEeprom expected=ee;
  int newValues[perpompa_p004::kItems];
  std::copy(std::begin(vals),std::end(vals),std::begin(newValues));
  newValues[7]++;
  p004_migration_candidate::Gate<HostEeprom> secondGate(expected);
  if(!secondGate.save(newValues,false))return 2;
  HostEeprom damaged=ee;
  damaged.bytes[144]^=1;
  p004_migration_candidate::Gate<HostEeprom> lockedGate(damaged);
  if(lockedGate.boot(nullptr)!=p004_migration_candidate::kLocked)return 2;
  if(!writeImage(argv[1],ee)||!writeImage(argv[2],expected)||!writeImage(argv[3],damaged))return 2;
  fprintf(stderr,"SOFT08_FIXTURE_CREATED gate=VALID cal_before=1000 cal_after=1001 slot_a_commit=%u slot_b_commit=%u witness_a=%u witness_b=%u\n",ee.read(109),expected.read(141),ee.read(151),ee.read(167));
  return 0;
}
