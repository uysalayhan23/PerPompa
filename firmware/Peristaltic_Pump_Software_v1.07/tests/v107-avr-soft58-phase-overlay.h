/* SOFT-58 QA-only linker --wrap phase tags around the ORIGINAL stock
 * avr_run_one, avr_cycle_timer_process and avr_service_interrupts functions.
 * Includes the original SHA-locked SOFT56 witness WITHOUT modifying it.
 * Only writes via the two SOFT55-instrumented objects are visible. */
#ifndef PERPOMPA_SOFT58_PHASE_OVERLAY_H
#define PERPOMPA_SOFT58_PHASE_OVERLAY_H
#include <inttypes.h>
#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>
#include "sim_core.h"
#include "sim_cycle_timers.h"
#include "sim_interrupts.h"

/* Preserve every historical SOFT56 function body and output byte. */
#define perpompa_s55_sreg_hook soft58_base_sreg_hook
#define soft56_before_run soft58_base_before_run
#define soft56_after_run soft58_base_after_run
#include "v107-avr-soft56-inline-firmware.h"
#undef perpompa_s55_sreg_hook
#undef soft56_before_run
#undef soft56_after_run

enum { S58_OTHER=0, S58_OPCODE=1, S58_TIMER=2, S58_SERVICE=3 };
static uint64_t s58_calls[4],s58_writes[4],s58_flips[4],s58_transients[4];
static uint64_t s58_bad,s58_sequence_bad,s58_nested,s58_steps;
static unsigned s58_active_phase,s58_expected_phase,s58_armed;

static void s58_finish(void){
 const char *file=getenv("PERPOMPA_SOFT58_PHASE_WITNESS");
 if(!file||!s58_armed)return;
 FILE *f=fopen(file,"a");if(!f){perror("S58_WITNESS_OPEN_RED");_Exit(2);}
 fprintf(f,"SOFT58_PHASE steps=%" PRIu64 " op_calls=%" PRIu64
  " timer_calls=%" PRIu64 " service_calls=%" PRIu64
  " other_calls=%" PRIu64 " op_writes=%" PRIu64
  " timer_writes=%" PRIu64 " service_writes=%" PRIu64
  " other_writes=%" PRIu64 " op_flips=%" PRIu64
  " timer_flips=%" PRIu64 " service_flips=%" PRIu64
  " other_flips=%" PRIu64 " op_return=%" PRIu64
  " timer_return=%" PRIu64 " service_return=%" PRIu64
  " bad=%" PRIu64 " order_bad=%" PRIu64 " nested=%" PRIu64 "\n",
  s58_steps,s58_calls[S58_OPCODE],s58_calls[S58_TIMER],
  s58_calls[S58_SERVICE],s58_calls[S58_OTHER],
  s58_writes[S58_OPCODE],s58_writes[S58_TIMER],
  s58_writes[S58_SERVICE],s58_writes[S58_OTHER],
  s58_flips[S58_OPCODE],s58_flips[S58_TIMER],
  s58_flips[S58_SERVICE],s58_flips[S58_OTHER],
  s58_transients[S58_OPCODE],s58_transients[S58_TIMER],
  s58_transients[S58_SERVICE],s58_bad,s58_sequence_bad,s58_nested);
 if(fclose(f)){perror("S58_WITNESS_CLOSE_RED");_Exit(2);}
}
static void soft56_before_run(avr_t *a){
 if(!s58_armed){s58_armed=1;if(atexit(s58_finish))_Exit(2);}
 if(s58_active_phase||s58_expected_phase)s58_bad++;
 s58_expected_phase=S58_OPCODE;
 s58_steps++;
 soft58_base_before_run(a);
}
static void soft56_after_run(avr_t *a){
 if(s58_active_phase||(s58_expected_phase!=S58_SERVICE&&
   s58_expected_phase!=S58_OTHER))s58_bad++;
 s58_expected_phase=0;
 soft58_base_after_run(a);
}
void perpompa_s55_sreg_hook(avr_t *a,uint8_t before,uint8_t after){
 soft58_base_sreg_hook(a,before,after);
 s58_writes[s58_active_phase]++;
 if(before!=after)s58_flips[s58_active_phase]++;
}
static unsigned s58_stage_enter(unsigned phase,avr_t *a){
 unsigned prior=s58_active_phase;
 if(prior)s58_nested++;
 if(soft56_in_step){
  if(s58_expected_phase!=phase)s58_sequence_bad++;
  s58_expected_phase=phase==S58_OPCODE?S58_TIMER:
   phase==S58_TIMER?S58_SERVICE:S58_OTHER;
 }
 s58_active_phase=phase;
 s58_calls[phase]++;
 (void)a;
 return prior;
}
static void s58_stage_exit(unsigned phase,avr_t *a,unsigned prior,
  uint64_t before_cycle,unsigned before_i,uint64_t before_flips){
 if(s58_active_phase!=phase||a->cycle<before_cycle)s58_bad++;
 if(s58_flips[phase]-before_flips>=2u&&before_i==a->sreg[S_I])
  s58_transients[phase]++;
 s58_active_phase=prior;
}
extern avr_flashaddr_t __real_avr_run_one(avr_t *);
avr_flashaddr_t __wrap_avr_run_one(avr_t *a){
 unsigned prev=s58_stage_enter(S58_OPCODE,a),i=a->sreg[S_I];
 uint64_t c=a->cycle,f=s58_flips[S58_OPCODE];
 avr_flashaddr_t pc=__real_avr_run_one(a);
 s58_stage_exit(S58_OPCODE,a,prev,c,i,f);
 return pc;
}
extern avr_cycle_count_t __real_avr_cycle_timer_process(avr_t *);
avr_cycle_count_t __wrap_avr_cycle_timer_process(avr_t *a){
 unsigned prev=s58_stage_enter(S58_TIMER,a),i=a->sreg[S_I];
 uint64_t c=a->cycle,f=s58_flips[S58_TIMER];
 avr_cycle_count_t sleep=__real_avr_cycle_timer_process(a);
 s58_stage_exit(S58_TIMER,a,prev,c,i,f);
 return sleep;
}
extern void __real_avr_service_interrupts(avr_t *);
void __wrap_avr_service_interrupts(avr_t *a){
 unsigned prev=s58_stage_enter(S58_SERVICE,a),i=a->sreg[S_I];
 uint64_t c=a->cycle,f=s58_flips[S58_SERVICE];
 __real_avr_service_interrupts(a);
 s58_stage_exit(S58_SERVICE,a,prev,c,i,f);
}
#endif
