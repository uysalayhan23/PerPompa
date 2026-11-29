// SOFT-24: make synthetic interrupted EEPROM images using the actual source
// Store/Gate algorithms. The separate simavr gate observes firmware reboot.
// These images are NOT observations of physical EEPE busy time or brownout.
#include <array>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <stdexcept>
#include <string>
#include <vector>
#include "hw-setup-runtime.h"
#include "p004-migration-guard-candidate.h"

struct PowerCut {};
struct Op {int address; uint8_t value;};
struct Eeprom {
  std::array<uint8_t,1024> bytes{};
  std::vector<Op> writes;
  int cutAt=-1;
  uint8_t torn=0;
  Eeprom(){bytes.fill(0xff);}
  uint8_t read(int at)const{return bytes.at(static_cast<size_t>(at));}
  void update(int at,uint8_t next){
    if(read(at)==next)return;
    if(static_cast<int>(writes.size())==cutAt){
      bytes.at(static_cast<size_t>(at))=torn;
      throw PowerCut{};
    }
    bytes.at(static_cast<size_t>(at))=next;
    writes.push_back({at,next});
  }
  void resetTrace(){writes.clear();cutAt=-1;}
};
static void require(bool okay,const char *why){if(!okay)throw std::runtime_error(why);}
static bool soft28Pulse=false; // Opt-in fixture variant; SOFT-24 baseline stays identical.
static void values(int cal,int out[perpompa_p004::kItems]){
  const int defaults[perpompa_p004::kItems]={0,100,0,100,0,0,1,1000,0,0,0};
  for(unsigned i=0;i<perpompa_p004::kItems;i++)out[i]=defaults[i];
  out[7]=cal;
  if(soft28Pulse)out[10]=1; // Remote Pulse, source-encoded in EEPROM CRC.
}
static void save(Eeprom &ee,int cal,bool review){
  int v[perpompa_p004::kItems];values(cal,v);
  p004_migration_candidate::Gate<Eeprom> gate(ee);
  require(gate.save(v,review),"SOURCE_SAVE_FAILED");
}
static void seedHw(Eeprom &ee,unsigned hz){
  perpompa_hw::SafeSetup<Eeprom> hw(ee,hz);
  hw.boot();
  require(hw.enter(true,true,true),"HW_ENTER_FAILED");
  require(hw.chooseBoard(hz==16000000u?perpompa_hw::kProMini5V16MHz:
                                        perpompa_hw::kProMini3V3_8MHz),"HW_BOARD_FAILED");
  require(hw.nextPage()&&hw.nextPage(),"HW_PAGE_FAILED");
  require(hw.confirmAndSave(true,true,true,true),"HW_CONFIRM_FAILED");
  require(hw.permit(perpompa_hw::kUsbPump,false),"HW_PERMIT_FAILED");
}
static Eeprom seed(unsigned stage,unsigned hz){
  Eeprom ee;
  if(stage>0){
    save(ee,1000,true);
    seedHw(ee,hz);
    if(stage>1)save(ee,1001,false);
  }
  ee.resetTrace();
  return ee;
}
static void nextSave(Eeprom &ee,unsigned stage){
  save(ee,1000+static_cast<int>(stage),stage==0);
}
static bool writeImage(const std::string &name,const Eeprom &ee){
  FILE *f=std::fopen(name.c_str(),"wb");
  if(!f)return false;
  const bool success=std::fwrite(ee.bytes.data(),1,1024,f)==1024;
  return std::fclose(f)==0&&success;
}
static unsigned count=0;
static void emit(const std::string &folder,unsigned hz,const char *name,
                 const Eeprom &ee,unsigned stage,int cutAt,uint8_t torn){
  Eeprom shadow=ee;
  p004_migration_candidate::Gate<Eeprom> gate(shadow);
  int v[perpompa_p004::kItems]={};
  const auto kind=gate.boot(v);
  const int cal=kind==p004_migration_candidate::kNewReady?v[7]:0;
  // Requirements independent of the exact emulator implementation:
  if(stage==0){
    require(kind!=p004_migration_candidate::kNewReady||
       (cutAt<0||torn==perpompa_p004::kCommitted),
       "VIRGIN_PREMATURE_NEW_RECORD");
  }else{
    require(kind==p004_migration_candidate::kNewReady,
       "INTERRUPTED_REWRITE_LOST_PREVIOUS_COMMIT");
    require(cal==1000+static_cast<int>(stage)-1||
            cal==1000+static_cast<int>(stage),"HYBRID_RECORD_ACCEPTED");
  }
  const std::string file=folder+"/"+std::to_string(hz)+"-"+name+".eep";
  require(writeImage(file,ee),"FIXTURE_WRITE_FAILED");
  std::printf("SOFT24_FIXTURE hz=%u name=%s boot=%u cal=%d file=%s\n",
      hz,name,static_cast<unsigned>(kind),cal,file.c_str());
  count++;
}
static void stageCases(const std::string &folder,unsigned hz,unsigned stage){
  const char *prefix=stage==0?"virgin":(stage==1?"slotB":"overwriteA");
  Eeprom start=seed(stage,hz);
  Eeprom done=start;
  nextSave(done,stage);
  const int total=static_cast<int>(done.writes.size());
  require(total==(stage==0?49:(stage==1?31:6)),"SOURCE_WRITE_COUNT_CHANGED");
  // At beginning, within payload, and at final commit. Values include a
  // no-op torn byte, an invalid marker, and a completed commit byte.
  const struct {const char *name;int at;uint8_t torn;} tests[]={
    {"first_ff",0,0xff},{"first_zero",0,0},
    {"middle_zero",total/2,0},{"final_zero",total-1,0},
    {"final_a5",total-1,0xa5}
  };
  for(const auto &test:tests){
    Eeprom cut=start;cut.cutAt=test.at;cut.torn=test.torn;
    bool interrupted=false;
    try{nextSave(cut,stage);}catch(const PowerCut&){interrupted=true;}
    require(interrupted,"EXPECTED_SOURCE_CUT_NOT_REACHED");
    const std::string name=std::string(prefix)+"_"+test.name;
    emit(folder,hz,name.c_str(),cut,stage,test.at,test.torn);
  }
  const std::string complete=std::string(prefix)+"_complete";
  emit(folder,hz,complete.c_str(),done,stage,-1,0);
}
int main(int argc,char **argv){
  try{
    require(argc==2 || (argc==3 && std::strcmp(argv[2],"--soft28-pulse")==0),
       "USAGE: fixtures OUTPUT_DIR [--soft28-pulse]");
    soft28Pulse=(argc==3);
    const std::string folder=argv[1];
    for(unsigned hz:{16000000u,8000000u}){
      for(unsigned stage=0;stage<3;stage++)stageCases(folder,hz,stage);
      // One valid slot must not override a damaged or asymmetric witness.
      Eeprom valid=seed(1,hz);
      valid.bytes.at(p004_migration_candidate::kWitnessA+7)=0;
      p004_migration_candidate::Gate<Eeprom> gate(valid);
      require(gate.boot(nullptr)==p004_migration_candidate::kLocked,
          "DAMAGED_WITNESS_MUST_LOCK");
      const std::string file=folder+"/"+std::to_string(hz)+"-witness_damaged.eep";
      require(writeImage(file,valid),"WITNESS_FIXTURE_WRITE_FAILED");
      std::printf("SOFT24_FIXTURE hz=%u name=witness_damaged boot=2 cal=0 file=%s\n",hz,file.c_str());
      count++;
    }
    require(count==38,"FIXTURE_COUNT_CHANGED");
    std::printf("%s=%u/38 MODEL_PASS PHYSICAL_POWER_CUT=NOT_RUN\n",
        soft28Pulse?"SOFT28_PULSE_SOURCE_FIXTURES":"SOFT24_SOURCE_FIXTURES",count);
    return 0;
  }catch(const std::exception &e){
    std::fprintf(stderr,"SOFT24_FIXTURES=FAIL %s\n",e.what());return 2;
  }
}
