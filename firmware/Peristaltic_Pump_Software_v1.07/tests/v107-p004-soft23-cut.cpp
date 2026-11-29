// SOFT-23: AVR P0-04 / migration source evaluated with a conservative,
// synthetic 3.4 ms EEPE-byte timing and adversarial single-byte power cuts.
// This is not the simavr EEPROM peripheral, a brown-out model, or physical QA.
#include <array>
#include <cstdint>
#include <cstdio>
#include <stdexcept>
#include <vector>
#include "p004-migration-guard-candidate.h"

struct PowerCut {};
struct Op {int addr;uint8_t before,after;};
struct TimedEeprom {
  std::array<uint8_t,1024> bytes{};
  std::vector<Op> writes;
  uint64_t elapsedUs=0;
  int cutIndex=-1;
  uint8_t tornValue=0;
  unsigned cutPhaseUs=0;
  TimedEeprom(){bytes.fill(0xff);}
  uint8_t read(int addr)const{return bytes.at(static_cast<size_t>(addr));}
  void update(int addr,uint8_t next){
    const uint8_t old=read(addr);
    if(old==next)return; // Arduino EEPROM.update avoids redundant EEPE writes.
    const int n=static_cast<int>(writes.size());
    if(n==cutIndex){
      bytes.at(static_cast<size_t>(addr))=tornValue;
      elapsedUs+=cutPhaseUs;
      throw PowerCut{};
    }
    bytes.at(static_cast<size_t>(addr))=next;
    writes.push_back({addr,old,next});
    elapsedUs+=3400; // Synthetic full-byte duration; not measured AVR timing.
  }
  void resetTrace(){writes.clear();elapsedUs=0;cutIndex=-1;}
};

static void require(bool yes,const char *why){if(!yes)throw std::runtime_error(why);}
static constexpr int kProfileCount=2;
static constexpr int kValues=perpompa_p004::kItems;
static constexpr uint8_t kCommit=perpompa_p004::kCommitted;
enum Stage {kVirgin=0,kSlotB=1,kSlotA=2};
static const char *names[]={"FIRST_MIGRATION","SAVE_TO_B","OVERWRITE_A"};
static void settings(int value,int out[kValues]){
  const int init[kValues]={0,100,0,100,0,0,1,1000,0,0,0};
  for(int j=0;j<kValues;j++)out[j]=init[j];
  out[7]=value;
}
static TimedEeprom initialFor(Stage stage){
  TimedEeprom ee;
  if(stage!=kVirgin){
    int vals[kValues];settings(1000,vals);
    p004_migration_candidate::Gate<TimedEeprom> g(ee);
    require(g.save(vals,true),"SEED_FIRST_SAVE_FAILED");
    require(g.boot(nullptr)==p004_migration_candidate::kNewReady,"SEED_FIRST_BOOT_FAILED");
    if(stage==kSlotA){
      settings(1001,vals);
      require(g.save(vals,false),"SEED_SECOND_SAVE_FAILED");
      require(g.boot(nullptr)==p004_migration_candidate::kNewReady,"SEED_SECOND_BOOT_FAILED");
    }
  }
  ee.resetTrace();
  return ee;
}
static bool doSave(TimedEeprom &ee,Stage stage){
  int vals[kValues];settings(1000+static_cast<int>(stage),vals);
  p004_migration_candidate::Gate<TimedEeprom> g(ee);
  return g.save(vals,stage==kVirgin);
}
static void traceOrder(Stage stage,const std::vector<Op>&v){
  const uint16_t target=stage==kSlotB?perpompa_p004::kSlotB:perpompa_p004::kSlotA;
  require(v.size()>=6,"TOO_FEW_REAL_BYTE_WRITES");
  require(v.back().addr==target+29&&v.back().after==kCommit,
          "FINAL_EEPROM_COMMIT_NOT_LAST");
  int first=0;
  if(stage==kVirgin){
    // First virgin migration must close both witnesses before writing slot A.
    require(v.front().addr==p004_migration_candidate::kWitnessA+7&&
            v.front().after==0,"WITNESS_A_INVALIDATION_ORDER");
    int aCommit=-1,bStart=-1,bCommit=-1;
    for(size_t i=0;i<v.size();i++){
      if(v[i].addr==p004_migration_candidate::kWitnessA+7&&v[i].after==0xa5)aCommit=static_cast<int>(i);
      if(v[i].addr==p004_migration_candidate::kWitnessB+7&&v[i].after==0)bStart=static_cast<int>(i);
      if(v[i].addr==p004_migration_candidate::kWitnessB+7&&v[i].after==0xa5)bCommit=static_cast<int>(i);
    }
    require(aCommit>0&&bStart>aCommit&&bCommit>bStart,"WITNESS_COMMIT_ORDER");
    first=bCommit+1;
  }
  require(first+2<(int)v.size()&&v[first].addr==target+29&&v[first].after==0,
          "TARGET_NOT_INVALIDATED_BEFORE_PAYLOAD");
  int previous=-1;
  for(size_t i=static_cast<size_t>(first+1);i+1<v.size();i++){
    require(v[i].addr>=target&&v[i].addr<target+29&&
            v[i].addr>previous,"PAYLOAD_ORDER_OR_OVERWRITE");
    previous=v[i].addr;
  }
}
static int bootValue(const TimedEeprom &ee,p004_migration_candidate::BootKind &kind){
  TimedEeprom copy=ee;
  p004_migration_candidate::Gate<TimedEeprom> g(copy);
  int vals[kValues]={};
  kind=g.boot(vals);
  return vals[7];
}
static unsigned long long runStage(Stage stage,unsigned hz){
  const TimedEeprom initial=initialFor(stage);
  TimedEeprom complete=initial;
  require(doSave(complete,stage),"COMPLETE_SOURCE_SAVE_FAILED");
  traceOrder(stage,complete.writes);
  require(complete.elapsedUs==complete.writes.size()*3400ull,
          "SYNTHETIC_EEPE_TIMELINE_NON_SERIAL");
  p004_migration_candidate::BootKind kind;
  require(bootValue(complete,kind)==1000+static_cast<int>(stage)&&
          kind==p004_migration_candidate::kNewReady,"COMPLETE_NEW_RECORD_INVALID");
  if(stage!=kVirgin){
    const int old=stage==kSlotB?1000:1001;
    require(bootValue(initial,kind)==old&&kind==p004_migration_candidate::kNewReady,
            "PREVIOUS_COMMITTED_RECORD_MISSING");
  }else{
    (void)bootValue(initial,kind);
    require(kind==p004_migration_candidate::kLegacyNeedsReview,
            "EMPTY_EEPROM_MUST_REQUIRE_REVIEW");
  }
  unsigned long long tested=0,loadedOld=0,loadedNew=0,locked=0,review=0;
  const unsigned phases[]={0,850,1700,2550,3399};
  for(size_t i=0;i<complete.writes.size();i++)
   for(const unsigned phase:phases)
    for(unsigned torn=0;torn<256;torn++){
      TimedEeprom candidate=initial;
      candidate.cutIndex=static_cast<int>(i);
      candidate.cutPhaseUs=phase;
      candidate.tornValue=static_cast<uint8_t>(torn);
      bool cut=false;
      try{(void)doSave(candidate,stage);}catch(const PowerCut&){cut=true;}
      require(cut,"EXPECTED_SYNTHETIC_POWER_CUT_NOT_REACHED");
      require(candidate.elapsedUs==i*3400ull+phase,
              "SYNTHETIC_BYTE_BUSY_PHASE_INCONSISTENT");
      const int loaded=bootValue(candidate,kind);
      if(stage==kVirgin){
        if(kind==p004_migration_candidate::kNewReady){
          require(loaded==1000&&i+1==complete.writes.size(),
                  "VIRGIN_PREMATURE_OR_HYBRID_RECORD_PROMOTED");
          loadedNew++;
        }else if(kind==p004_migration_candidate::kLocked)locked++;
        else if(kind==p004_migration_candidate::kLegacyNeedsReview){
          require(i==0,"PARTIALLY_WRITTEN_EEPROM_WRONGLY_MARKED_VIRGIN");
          review++;
        }else require(false,"UNKNOWN_BOOT_KIND_VIRGIN");
      }else{
        require(kind==p004_migration_candidate::kNewReady,
                "OLD_VALID_SLOT_LOST_DURING_INTERRUPTED_SAVE");
        const int old=stage==kSlotB?1000:1001;
        if(loaded==old)loadedOld++;
        else if(loaded==old+1){
          require(i+1==complete.writes.size(),
                  "NEW_RECORD_PROMOTED_BEFORE_FINAL_COMMIT");
          loadedNew++;
        }else require(false,"HYBRID_OR_OUT_OF_RANGE_RECORD_ACCEPTED");
      }
      tested++;
    }
  // A complete restart after all 3.4ms serial byte programs is also checked.
  require(complete.elapsedUs>=17000,"EEPE_DURATION_MODEL_MISSING");
  std::printf("SOFT23_STAGE hz=%u name=%s eepe_ops=%zu duration_us=%llu cases=%llu "
    "old=%llu new=%llu locked=%llu review=%llu last_addr=%d\n",
    hz,names[stage],complete.writes.size(),
    static_cast<unsigned long long>(complete.elapsedUs),tested,
    loadedOld,loadedNew,locked,review,complete.writes.back().addr);
  // Print compact, independently comparable EEPROM opcode address/value trace.
  if(stage==kSlotB){
    std::printf("SOFT23_SLOT_B_TRACE hz=%u bytes=",hz);
    for(const Op&o:complete.writes)std::printf("%d:%02X,",o.addr,o.after);
    std::putchar('\n');
  }
  return tested;
}

static void witnessFailClosed(unsigned hz){
  // Despite the historical "NOT IN FIRMWARE" header comment, the active .ino
  // includes this guard and calls migrationGate.save()/boot(). Preserve the
  // locked production header; test the actual included algorithm verbatim.
  // A complete slot must not override even one asymmetric/damaged witness.
  const TimedEeprom sound=initialFor(kSlotB);
  p004_migration_candidate::BootKind kind;
  require(bootValue(sound,kind)==1000&&kind==p004_migration_candidate::kNewReady,
          "WITNESS_BASELINE_NOT_READY");
  for(const uint16_t badBase:{p004_migration_candidate::kWitnessA,
                              p004_migration_candidate::kWitnessB}){
    TimedEeprom bad=sound;
    bad.bytes.at(badBase+7)=0;
    (void)bootValue(bad,kind);
    require(kind==p004_migration_candidate::kLocked,
            "ASYMMETRIC_WITNESS_MUST_LOCK");
  }
  TimedEeprom virgin=sound;
  for(unsigned i=0;i<p004_migration_candidate::kWitnessSize;i++)
    virgin.bytes.at(p004_migration_candidate::kWitnessB+i)=0xff;
  (void)bootValue(virgin,kind);
  require(kind==p004_migration_candidate::kLocked,
          "SINGLE_VALID_WITNESS_MUST_NOT_AUTHORIZE_BOOT");
  std::printf("SOFT23_WITNESS_FAIL_CLOSED hz=%u asymmetric=3/3 SOURCE_PASS\n",hz);
}

int main(){
  try{
    unsigned long long all=0;
    for(unsigned hz:{16000000u,8000000u}){
      for(int stage=0;stage<3;stage++)all+=runStage(static_cast<Stage>(stage),hz);
      witnessFailClosed(hz);
    }
    std::printf("SOFT23_SYNTHETIC_POWER_CUT=%llu/%llu MODEL_PASS "
      "TornCandidates=256 PhasesUs=0,850,1700,2550,3399 EEPE_3400US_PER_BYTE; "
      "PHYSICAL_EEPE_BUSY=NOT_RUN POWER_CUT_PHYSICAL=NOT_RUN "
      "P004=17/48_REVIEW+31/48_SERVICE_HOLD RELEASE_BLOCKED\n",all,all);
  }catch(const std::exception&e){
    std::fprintf(stderr,"SOFT23_CUT_MODEL=FAIL %s\n",e.what());return 2;
  }
}
