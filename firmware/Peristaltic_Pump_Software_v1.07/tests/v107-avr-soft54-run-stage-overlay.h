/* SOFT54 QA-only independent run-stage witness for pinned stock simavr.
 * The source-matched run callback is installed ONLY on disposable fixtures;
 * libsimavr.a, production firmware and historical SOFT53 probes stay intact.
 * Stage samples are observations, NOT proof of absence inside a C function. */
#ifndef PERPOMPA_SOFT54_RUN_STAGE_OVERLAY_H
#define PERPOMPA_SOFT54_RUN_STAGE_OVERLAY_H
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
typedef struct {
 avr_t *avr;
 avr_run_t original_run;
 uint64_t steps,calls,cycle_before,cycle_opcode,cycle_timer,cycle_service;
 unsigned pre_i,opcode_i,timer_i,service_i,post_i,step_calls;
 unsigned unsupported,bad,stage_changed,stage_reverted;
 unsigned opaque_total,opaque_stable,opaque_transient,opaque_other;
 unsigned opaque_sei,opaque_out,opaque_reti;
 unsigned entry_after_service,exit_after_opcode,other_callbacks;
 unsigned stage_mask_changed,stage_mask_steps;
 unsigned stage_calls_without_irq,service_calls,service_pending;
 unsigned first_transition_pc,first_transition_opcode,first_transition_i;
} S54;
static S54 *s54_active;
static void s54_stage_run(avr_t *a){
 S54 *s=s54_active;
 if(!s||s->avr!=a){abort();}
 s->calls++;s->step_calls++;
 /* Fail closed if an unsupported firmware state needs the other branches of
  * stock avr_callback_run_raw. We cannot silently replace its behavior. */
 if(a->state!=cpu_Running){s->unsupported++;s->original_run(a);return;}
 a->pc=avr_run_one(a);
 s->cycle_opcode=a->cycle;s->opcode_i=a->sreg[S_I];
 avr_cycle_count_t sleep=avr_cycle_timer_process(a);
 s->cycle_timer=a->cycle;s->timer_i=a->sreg[S_I];
 if(a->state==cpu_Running&&JMP_TO_SELF(a)&&!a->sreg[S_I]){
  s->unsupported++;a->state=cpu_Done;return;
 }
 if(a->state==cpu_Sleeping){
  if(!a->sreg[S_I]){s->unsupported++;a->state=cpu_Done;return;}
  if(a->sleep)a->sleep(a,sleep);
  a->cycle+=1+sleep;
 }
 if(a->state==cpu_Running||a->state==cpu_Sleeping){
  if(a->interrupt_state){s->service_pending++;avr_service_interrupts(a);
   s->service_calls++;}
 }
 s->cycle_service=a->cycle;s->service_i=a->sreg[S_I];
}
static void s54_install(S54 *s,avr_t *a){
 s->avr=a;s->original_run=a->run;s54_active=s;a->run=s54_stage_run;
}
static void s54_before(S54 *s,avr_t *a){
 s->steps++;s->cycle_before=a->cycle;s->pre_i=a->sreg[S_I];
 s->opcode_i=2u;s->timer_i=2u;s->service_i=2u;s->step_calls=0;
 s->cycle_opcode=s->cycle_before;s->cycle_timer=s->cycle_before;
 s->cycle_service=s->cycle_before;
}
static void s54_after(S54 *s,S53 *w,S51 *prior,avr_t *a){
 s->post_i=a->sreg[S_I];
 if(s->step_calls!=1u||s->pre_i!=w->before_i||s->post_i!=w->after_i||
    s->cycle_before!=w->step_begin||s->cycle_service!=w->step_end||
    s->cycle_opcode<s->cycle_before||s->cycle_timer<s->cycle_opcode||
    s->cycle_service<s->cycle_timer||
    s->opcode_i>1u||s->timer_i>1u||s->service_i>1u)s->bad++;
 if(s->opcode_i!=s->pre_i||s->timer_i!=s->opcode_i||
    s->service_i!=s->timer_i)s->stage_changed++;
 if(s->pre_i==s->post_i&&
    (s->opcode_i!=s->pre_i||s->timer_i!=s->pre_i||
     s->service_i!=s->pre_i))s->stage_reverted++;
 if(w->step_events==0u)s->stage_calls_without_irq++;
 if(w->step_events==1u){
  if(w->events[0].kind==1u&&
     w->events[0].cycle==s->cycle_service&&s->service_i==0u)
   s->entry_after_service++;
  else if(w->events[0].kind==0u&&
     w->events[0].cycle==s->cycle_before&&s->opcode_i==1u)
   s->exit_after_opcode++;
  else s->other_callbacks++;
 }else if(w->step_events>1u)s->other_callbacks++;
 if(!w->step_events&&w->before_i==w->after_i&&
    (w->step_op==0x9478u||s47_out_sreg(w->step_op)||
     w->step_op==0x9518u)){
  s->opaque_total++;
  if(w->step_op==0x9478u)s->opaque_sei++;
  else if(w->step_op==0x9518u)s->opaque_reti++;
  else s->opaque_out++;
  if(s->pre_i==s->opcode_i&&s->pre_i==s->timer_i&&
     s->pre_i==s->service_i&&s->pre_i==s->post_i)s->opaque_stable++;
  else {
   s->opaque_transient++;
   if(!s->first_transition_pc){s->first_transition_pc=w->step_pc;
    s->first_transition_opcode=w->step_op;
    s->first_transition_i=s->pre_i;}
  }
 }
 if(prior->in_mask){
  s->stage_mask_steps++;
  if(s->opcode_i!=0u||s->timer_i!=0u||s->service_i!=0u)
   s->stage_mask_changed++;
 }
}
static void s54_operator_emit(S54 *s,S53 *w,avr_t *a,
 const char *scenario,unsigned events,unsigned total){
 const char *log=getenv("PERPOMPA_SOFT54_OPERATOR_LOG");if(!log)return;
 FILE *f=fopen(log,"a");if(!f)exit(2);
 fprintf(f,"SOFT54_STAGE scenario=%s hz=%u events=%u/%u "
  "steps=%llu calls=%llu callback=%u/%u/%u "
  "stage_changed=%u stage_reverted=%u "
  "opaque=%u/%u/%u/%u classes=%u/%u/%u "
  "callback_stages=%u/%u/%u service=%u/%u noirq=%u "
  "masked=%u/%u sample=%u/%u/%u "
  "bad=%u unsupported=%u\n",
  scenario,(unsigned)a->frequency,events,total,
  (unsigned long long)s->steps,(unsigned long long)s->calls,
  w->entries,w->exits,w->any,
  s->stage_changed,s->stage_reverted,
  s->opaque_total,s->opaque_stable,s->opaque_transient,s->opaque_other,
  s->opaque_sei,s->opaque_out,s->opaque_reti,
  s->entry_after_service,s->exit_after_opcode,s->other_callbacks,
  s->service_calls,s->service_pending,s->stage_calls_without_irq,
  s->stage_mask_steps,s->stage_mask_changed,
  s->first_transition_pc,s->first_transition_opcode,s->first_transition_i,
  s->bad,s->unsupported);
 fclose(f);
}
#endif
