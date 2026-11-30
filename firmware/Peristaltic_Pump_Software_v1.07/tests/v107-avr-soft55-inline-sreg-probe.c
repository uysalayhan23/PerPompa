/* SOFT55 disposable, source-instrumented simavr inline SREG hook oracle.
 * The included SOFT43 bare AVR fixture is immutable and SHA checked by JS.
 * This is not ATmega328P hardware, nor a claim about all callback paths. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include "sim_avr.h"
#include "sim_core.h"
#include "sim_cycle_timers.h"

enum { S55_OUTSIDE, S55_OPCODE, S55_TIMER, S55_SERVICE };
typedef struct {
 uint64_t writes[4], flips[4], ones[4], zeros[4], idempotent[4];
 uint64_t bad, unsupported, steps;
 uint64_t transient[2], transient_writes[2];
 uint64_t first_cycle[4], last_cycle[4];
 uint32_t first_pc[4], last_pc[4];
 unsigned stage, synthetic, synth_before, synth_after, synth_events;
 unsigned synthetic_0_to_1_to_0, synthetic_1_to_0_to_1;
} S55;
static S55 s55;

/* This function is referenced ONLY by a disposable separately built copy of
 * stock sim_core.o + sim_interrupts.o, never by pinned libsimavr.a. */
void perpompa_s55_sreg_hook(avr_t *a,uint8_t before,uint8_t after){
 const unsigned stage=s55.stage;
 if(getenv("PERPOMPA_SOFT55_DROP_HOOK"))return;
 if(stage<1u||stage>3u||a->sreg[S_I]!=after){s55.bad++;return;}
 if(getenv("PERPOMPA_SOFT55_BAD_I_OBSERVER")){s55.bad++;return;}
 if(!s55.writes[stage]){s55.first_cycle[stage]=a->cycle;s55.first_pc[stage]=a->pc;}
 s55.writes[stage]++;
 s55.last_cycle[stage]=a->cycle;s55.last_pc[stage]=a->pc;
 if(before==after)s55.idempotent[stage]++;
 else {
  s55.flips[stage]++;
  if(after)s55.ones[stage]++;else s55.zeros[stage]++;
 }
 if(s55.synthetic){
  s55.synth_events++;
  if(before!=after)s55.transient_writes[s55.synthetic-1u]++;
 }
}

static void s55_source_matched_run(avr_t *a){
 if(a->state!=cpu_Running){s55.unsupported++;avr_callback_run_raw(a);return;}
 const unsigned before=a->sreg[S_I];
 s55.steps++;
 s55.stage=S55_OPCODE;
 a->pc=avr_run_one(a);
 s55.stage=S55_TIMER;
 avr_cycle_count_t sleep=avr_cycle_timer_process(a);
 if(a->state==cpu_Sleeping){
  s55.unsupported++;
  if(a->sreg[S_I]&&a->sleep)a->sleep(a,sleep);
  a->cycle+=1+sleep;
 }
 s55.stage=S55_SERVICE;
 if(getenv("PERPOMPA_SOFT55_BAD_STAGE"))s55.stage=S55_OPCODE;
 if((a->state==cpu_Running||a->state==cpu_Sleeping)&&a->interrupt_state)
  avr_service_interrupts(a);
 s55.stage=S55_OUTSIDE;
 if(s55.synthetic){
  s55.synth_after=a->sreg[S_I];
  if(before==s55.synth_after&&s55.synth_events>=2u)
   s55.transient[s55.synthetic-1u]++;
 }
}
static int s55_instrumented_init(avr_t *a){
 const int rc=avr_init(a);
 if(rc==0)a->run=s55_source_matched_run;
 return rc;
}

/* Preserve the entire historical bare AVR acceptance program. */
#define avr_init s55_instrumented_init
#define main s55_original_soft43_main
#include "v107-avr-soft43-irq-running-probe.c"
#undef main
#undef avr_init

static avr_cycle_count_t s55_transient_timer(avr_t *a,
 avr_cycle_count_t when,void *param){
 (void)param;
 const unsigned before=a->sreg[S_I];
 avr_sreg_set(a,S_I,!before);
 if(getenv("PERPOMPA_SOFT55_DROP_SECOND"))return 0;
 avr_sreg_set(a,S_I,before);
 if(s55.stage!=S55_TIMER||a->sreg[S_I]!=before)s55.bad++;
 return 0;
}
static int s55_transient_case(unsigned hz,unsigned initial){
 avr_t *a=avr_make_mcu_by_name("atmega328p");
 if(!a)return 2;
 a->frequency=hz;
 if(s55_instrumented_init(a)<0)return 2;
 uint8_t raw[64]={0};
 memcpy(a->flash,raw,sizeof(raw)); /* NOP: no intended SREG.I writes. */
 a->sreg[S_I]=initial;
 s55.synthetic=initial?2u:1u;
 s55.synth_before=initial;s55.synth_events=0;
 const uint64_t before_writes=s55.transient_writes[s55.synthetic-1u];
 avr_cycle_timer_register(a,1,s55_transient_timer,NULL);
 const unsigned prephase=s55.stage;
 const uint64_t before_cycle=a->cycle;
 avr_run(a);
 const int ok=s55.synth_before==s55.synth_after&&
  s55.synth_events==2u&&
  s55.transient_writes[s55.synthetic-1u]==before_writes+2u;
 if(!ok)fprintf(stderr,
  "S55_TIMER_RED hz=%u initial=%u events=%u before=%u after=%u "
  "cycle=%llu:%llu phase=%u:%u total=%llu\n",
  hz,initial,s55.synth_events,s55.synth_before,s55.synth_after,
  (unsigned long long)before_cycle,(unsigned long long)a->cycle,
  prephase,s55.stage,
  (unsigned long long)s55.transient_writes[s55.synthetic-1u]);
 if(ok&&initial)s55.synthetic_1_to_0_to_1++;
 if(ok&&!initial)s55.synthetic_0_to_1_to_0++;
 s55.synthetic=0;
 avr_terminate(a);
 return ok?0:2;
}

int main(void){
 int old=s55_original_soft43_main();
 if(old)return old;
 if(s55_transient_case(8000000u,0)||
    s55_transient_case(16000000u,0)||
    s55_transient_case(8000000u,1)||
    s55_transient_case(16000000u,1))return 2;
 const int ok=!s55.bad&&!s55.unsupported&&
  s55.writes[S55_OPCODE]>=8&&s55.writes[S55_SERVICE]>=8&&
  s55.flips[S55_OPCODE]>=8&&s55.flips[S55_SERVICE]>=8&&
  s55.synthetic_0_to_1_to_0==2&&
  s55.synthetic_1_to_0_to_1==2;
 printf("SOFT55_INLINE_SREG_BARE %s steps=%llu "
  "opcode=%llu/%llu service=%llu/%llu timer=%llu/%llu "
  "transient=%llu/%llu synthetic=%u/%u bad=%llu unsupported=%llu\n",
  ok?"PASS":"FAIL",(unsigned long long)s55.steps,
  (unsigned long long)s55.writes[S55_OPCODE],
  (unsigned long long)s55.flips[S55_OPCODE],
  (unsigned long long)s55.writes[S55_SERVICE],
  (unsigned long long)s55.flips[S55_SERVICE],
  (unsigned long long)s55.writes[S55_TIMER],
  (unsigned long long)s55.flips[S55_TIMER],
  (unsigned long long)s55.transient[0],
  (unsigned long long)s55.transient[1],
  s55.synthetic_0_to_1_to_0,s55.synthetic_1_to_0_to_1,
  (unsigned long long)s55.bad,(unsigned long long)s55.unsupported);
 puts("SOFT55_SOURCE_INSTRUMENTED_SIMAVR_MODEL_ONLY; "
  "INTERNAL_HOOK_OBSERVED_NOT_ALL_FIRMWARE_PATHS; RELEASE_BLOCKED");
 return ok?0:2;
}
