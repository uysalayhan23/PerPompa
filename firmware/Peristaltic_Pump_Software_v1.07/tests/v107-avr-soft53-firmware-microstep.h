/* SOFT-53 disposable real AVR firmware callback/avr_run boundary witness.
 * Loaded AFTER SOFT51 via SHA-locked in-memory QA instrumentation only.
 * The callback's avr_run membership is inclusive at END; the independent
 * SREG mask remains the half-open [CLI completion, OUT SREG completion).
 * No claim that callbacks expose all interior SREG micro-transitions. */
#ifndef PERPOMPA_SOFT53_FIRMWARE_MICROSTEP_H
#define PERPOMPA_SOFT53_FIRMWARE_MICROSTEP_H
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
typedef struct {
 avr_t *avr;
 unsigned step,entries,exits,any,bad,inside,at_end,at_begin;
 unsigned same_run_multi,same_run_exit_entry,invisible_review,masked_callback;
 unsigned before_i,after_i,prior_mask_seen,prior_mask_done,masked_cycles;
 unsigned mask_starts,mask_ends,mask_outside,opcode[5];
 unsigned first_entry_pc,first_exit_pc,last_vector,first_entry_i,first_exit_i;
 unsigned step_events,step_any,pair_pending,pair_kind,pair_pc,pair_i;
 uint64_t step_begin,step_end,pair_cycle,first_entry_cycle,first_exit_cycle;
 uint64_t mask_begin,mask_end;
 uint32_t step_pc;
 uint16_t step_op;
 struct {unsigned kind,pc,i;uint64_t cycle;} events[4];
} S53;
static void s53_vector(struct avr_irq_t *irq,uint32_t value,void *opaque){
 (void)irq; S53 *s=(S53 *)opaque;avr_t *a=s->avr;
 if(value>1u||s->pair_pending||s->step_events>=4u){s->bad++;return;}
 const unsigned n=s->step_events++;
 s->events[n].kind=value?1u:0u;
 s->events[n].pc=a->pc;
 s->events[n].i=a->sreg[S_I];
 s->events[n].cycle=a->cycle;
 s->pair_pending=1u;s->pair_kind=value?1u:0u;
 s->pair_pc=a->pc;s->pair_cycle=a->cycle;s->pair_i=a->sreg[S_I];
 if(value){
  s->entries++;
  if(a->sreg[S_I]!=0u)s->bad++;
  if(!s->first_entry_cycle){s->first_entry_cycle=a->cycle;
   s->first_entry_pc=a->pc;s->first_entry_i=a->sreg[S_I];}
 }else{
  s->exits++;
  if(a->sreg[S_I]!=1u)s->bad++;
  if(!s->first_exit_cycle){s->first_exit_cycle=a->cycle;
   s->first_exit_pc=a->pc;s->first_exit_i=a->sreg[S_I];}
 }
}
static void s53_any(struct avr_irq_t *irq,uint32_t value,void *opaque){
 (void)irq;S53 *s=(S53 *)opaque;avr_t *a=s->avr;
 s->any++;s->step_any++;
 if(!s->pair_pending||s->pair_pc!=a->pc||s->pair_cycle!=a->cycle||
    s->pair_i!=a->sreg[S_I])s->bad++;
 if(s->pair_kind){
  const uint32_t expected=value*a->vector_size+
    (avr_regbit_get(a,a->ivsel)?a->boot_start:0u);
  if(!value||a->pc!=expected||a->sreg[S_I]!=0u)s->bad++;
  s->last_vector=value;
 }else if(value!=0u||a->sreg[S_I]!=1u)s->bad++;
 s->pair_pending=0;
}
static void s53_init(S53 *s,avr_t *a){
 s->avr=a;
 avr_irq_t *all=avr_get_interrupt_irq(a,AVR_INT_ANY);
 if(!all)exit(2);
 avr_irq_register_notify(all+AVR_INT_IRQ_RUNNING,s53_any,s);
 for(unsigned k=0;k<a->interrupts.vector_count;k++){
  avr_int_vector_t *v=a->interrupts.vector[k];
  if(!v)continue;
  avr_irq_t *one=avr_get_interrupt_irq(a,v->vector);
  if(one)avr_irq_register_notify(one+AVR_INT_IRQ_RUNNING,s53_vector,s);
 }
}
static void s53_before(S53 *s,avr_t *a){
 s->step++;
 s->step_begin=a->cycle;s->step_pc=a->pc;s->before_i=a->sreg[S_I];
 s->step_events=0;s->step_any=0;
 s->step_op=a->pc<30718u?
  (uint16_t)a->flash[a->pc]|((uint16_t)a->flash[a->pc+1u]<<8):0;
 if(s->step_op==0x9518u)s->opcode[0]++;
 if(s->step_op==0x9478u)s->opcode[1]++;
 if(s->step_op==0x94f8u)s->opcode[2]++;
 if((s->step_op&0xf800u)==0xb000u&&
    ((((s->step_op>>5)&0x30u)|(s->step_op&0xfu))==0x3fu))s->opcode[3]++;
 if(s47_out_sreg(s->step_op))s->opcode[4]++;
}
static void s53_after(S53 *s,S51 *prior,S47 *w,avr_t *a){
 s->step_end=a->cycle;s->after_i=a->sreg[S_I];
 if(s->step_end<s->step_begin||s->pair_pending||s->step_events!=s->step_any||
    s->entries!=prior->entries||s->exits!=prior->exits||s->any!=prior->any||
    s->entries!=w->vector_entries||s->exits!=w->vector_exits)s->bad++;
 if(s->step_events>1u)s->same_run_multi++;
 for(unsigned k=0;k<s->step_events;k++){
  const unsigned kind=s->events[k].kind;
  const uint64_t c=s->events[k].cycle;
  if(c<s->step_begin||c>s->step_end)s->bad++;
  if(kind){
   if(c==s->step_end)s->at_end++;
   else s->inside++;
  }else{
   if(c==s->step_begin)s->at_begin++;
   else s->inside++;
   if(s->step_op!=0x9518u)s->bad++;
  }
  if(k&&s->events[k-1].kind==0u&&kind==1u)s->same_run_exit_entry++;
  if(prior->mask_seen&&c>=prior->mask_begin&&
      (!prior->mask_done||c<prior->mask_end))s->masked_callback++;
 }
 if(!s->step_events&&s->before_i==s->after_i&&
    (s->step_op==0x9478u||s47_out_sreg(s->step_op)||
     s->step_op==0x9518u))s->invisible_review++;
 if(prior->mask_seen>s->prior_mask_seen){
  s->mask_starts+=prior->mask_seen-s->prior_mask_seen;
  s->mask_begin=prior->mask_begin;
  if(s->step_end!=s->mask_begin)s->bad++;
 }
 if(prior->mask_done>s->prior_mask_done){
  s->mask_ends+=prior->mask_done-s->prior_mask_done;
  s->mask_end=prior->mask_end;
  if(s->step_end!=s->mask_end||s->mask_end<=s->mask_begin||
     s->mask_end-s->mask_begin!=13u)s->bad++;
 }
 s->prior_mask_seen=prior->mask_seen;s->prior_mask_done=prior->mask_done;
}
static void s53_operator_emit(S53 *s,S51 *prior,S47 *w,avr_t *a,
 const char *scenario,unsigned events,unsigned total){
 (void)w;
 const char *filename=getenv("PERPOMPA_SOFT53_OPERATOR_LOG");if(!filename)return;
 FILE *f=fopen(filename,"a");if(!f)exit(2);
 fprintf(f,"SOFT53_MICRO scenario=%s hz=%u events=%u/%u "
  "callback=%u/%u/%u endpoints=%u/%u/%u multi=%u exit_entry=%u "
  "samples=%u/%llu/%u/%llu si=%u/%u "
  "opcode=%u/%u/%u/%u/%u mask=%u/%u/%llu/%llu/%u "
  "review=%u masked=%u tail=%u/%u bad=%u\n",
  scenario,(unsigned)a->frequency,events,total,
  s->entries,s->exits,s->any,s->at_end,s->at_begin,s->inside,
  s->same_run_multi,s->same_run_exit_entry,
  s->first_entry_pc,(unsigned long long)s->first_entry_cycle,
  s->first_exit_pc,(unsigned long long)s->first_exit_cycle,
  s->first_entry_i,s->first_exit_i,
  s->opcode[0],s->opcode[1],s->opcode[2],s->opcode[3],s->opcode[4],
  s->mask_starts,s->mask_ends,(unsigned long long)s->mask_begin,
  (unsigned long long)s->mask_end,s->mask_end>s->mask_begin?
    (unsigned)(s->mask_end-s->mask_begin):0u,
  s->invisible_review,s->masked_callback,prior->tail_seen,
  prior->tail_restored,s->bad);
 fclose(f);
}
#endif
