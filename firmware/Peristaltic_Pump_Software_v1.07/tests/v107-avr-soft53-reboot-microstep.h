/* SOFT53 QA-only short-reboot counterpart to the operator return witness.
 * Original SOFT34/SOFT47 fixture sources and the compiled .ino are untouched.
 * Endpoint membership of an avr_run step is NOT an atomic mask proof. */
#ifndef PERPOMPA_SOFT53_REBOOT_MICROSTEP_H
#define PERPOMPA_SOFT53_REBOOT_MICROSTEP_H
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
typedef struct {
 avr_t *avr;
 uint64_t begin,end;
 unsigned before_i,step,entries,exits,any,bad;
 unsigned step_event_count,step_any,entry_end,exit_begin,interior,multi,exit_entry;
 unsigned vector_pair_pending,pair_kind,pair_pc,pair_i;uint64_t pair_cycle;
 unsigned opcode[5],first_entry_pc,first_exit_pc,mask_events;
 unsigned first_entry_i,first_exit_i;
 uint64_t first_entry_cycle,first_exit_cycle;
 struct {unsigned kind,pc,i;uint64_t cycle;} step_event[4];
} S53R;
static void s53r_vec(struct avr_irq_t *irq,uint32_t value,void *opaque){
 (void)irq;S53R *s=(S53R *)opaque;avr_t *a=s->avr;
 if(value>1u||s->vector_pair_pending||s->step_event_count>=4u){s->bad++;return;}
 const unsigned k=s->step_event_count++;
 s->step_event[k].kind=value?1u:0u;
 s->step_event[k].pc=a->pc;s->step_event[k].i=a->sreg[S_I];
 s->step_event[k].cycle=a->cycle;
 s->vector_pair_pending=1u;s->pair_kind=value?1u:0u;
 s->pair_pc=a->pc;s->pair_cycle=a->cycle;s->pair_i=a->sreg[S_I];
 if(value){
  s->entries++;if(a->sreg[S_I]!=0u)s->bad++;
  if(!s->first_entry_cycle){s->first_entry_cycle=a->cycle;
   s->first_entry_pc=a->pc;s->first_entry_i=a->sreg[S_I];}
 }else{
  s->exits++;if(a->sreg[S_I]!=1u)s->bad++;
  if(!s->first_exit_cycle){s->first_exit_cycle=a->cycle;
   s->first_exit_pc=a->pc;s->first_exit_i=a->sreg[S_I];}
 }
}
static void s53r_any(struct avr_irq_t *irq,uint32_t value,void *opaque){
 (void)irq;S53R *s=(S53R *)opaque;avr_t *a=s->avr;
 s->any++;s->step_any++;
 if(!s->vector_pair_pending||s->pair_pc!=a->pc||
    s->pair_cycle!=a->cycle||s->pair_i!=a->sreg[S_I])s->bad++;
 if(s->pair_kind){
  const uint32_t target=value*a->vector_size+
    (avr_regbit_get(a,a->ivsel)?a->boot_start:0u);
  if(!value||target!=a->pc||a->sreg[S_I]!=0u)s->bad++;
 }else if(value!=0u||a->sreg[S_I]!=1u)s->bad++;
 s->vector_pair_pending=0u;
}
static void s53r_init(S53R *s,avr_t *a){
 s->avr=a;
 avr_irq_t *all=avr_get_interrupt_irq(a,AVR_INT_ANY);if(!all)exit(2);
 avr_irq_register_notify(all+AVR_INT_IRQ_RUNNING,s53r_any,s);
 for(unsigned k=0;k<a->interrupts.vector_count;k++){
  avr_int_vector_t *v=a->interrupts.vector[k];if(!v)continue;
  avr_irq_t *single=avr_get_interrupt_irq(a,v->vector);
  if(single)avr_irq_register_notify(single+AVR_INT_IRQ_RUNNING,s53r_vec,s);
 }
}
static void s53r_before(S53R *s,avr_t *a){
 s->step++;s->begin=a->cycle;s->before_i=a->sreg[S_I];
 s->step_event_count=0u;s->step_any=0u;
 const uint16_t op=a->pc<30718u?
  (uint16_t)a->flash[a->pc]|((uint16_t)a->flash[a->pc+1u]<<8):0;
 if(op==0x9518u)s->opcode[0]++;
 if(op==0x9478u)s->opcode[1]++;
 if(op==0x94f8u)s->opcode[2]++;
 if((op&0xf800u)==0xb000u&&
  ((((op>>5)&0x30u)|(op&0xfu))==0x3fu))s->opcode[3]++;
 if(s47_out_sreg(op))s->opcode[4]++;
}
static void s53r_after(S53R *s,S47 *w,avr_t *a){
 s->end=a->cycle;
 if(s->end<s->begin||s->step_event_count!=s->step_any||
    s->vector_pair_pending||s->entries!=w->vector_entries||
    s->exits!=w->vector_exits||s->any!=w->any_events)s->bad++;
 if(s->step_event_count>1)s->multi++;
 for(unsigned k=0;k<s->step_event_count;k++){
  const unsigned kind=s->step_event[k].kind;const uint64_t c=s->step_event[k].cycle;
  if(c<s->begin||c>s->end)s->bad++;
  if(kind){if(c==s->end)s->entry_end++;else s->interior++;}
  else {if(c==s->begin)s->exit_begin++;else s->interior++;}
  if(k&&s->step_event[k-1].kind==0u&&kind)s->exit_entry++;
  /* Counter is observational; temporal membership in masked CPU cycles
   * would additionally require a completed IN/CLI/OUT interval. */
  if(w->have_active&&w->after_in==0u)s->mask_events++;
 }
}
static void s53r_emit(S53R *s,S47 *w){
 const char *filename=getenv("PERPOMPA_SOFT53_REBOOT_LOG");if(!filename)return;
 FILE *f=fopen(filename,"a");if(!f)exit(2);
 fprintf(f,"SOFT53_REBOOT hz=%u callback=%u/%u/%u endpoints=%u/%u/%u "
  "samples=%u/%llu/%u/%llu si=%u/%u "
  "multi=%u exit_entry=%u mask_events=%u opcode=%u/%u/%u/%u/%u "
  "paths=%u,%u,%u,%u restored=%u,%u,%u,%u tail=%u bad=%u\n",
  (unsigned)s->avr->frequency,s->entries,s->exits,s->any,
  s->entry_end,s->exit_begin,s->interior,
  s->first_entry_pc,(unsigned long long)s->first_entry_cycle,
  s->first_exit_pc,(unsigned long long)s->first_exit_cycle,
  s->first_entry_i,s->first_exit_i,s->multi,s->exit_entry,s->mask_events,
  s->opcode[0],s->opcode[1],s->opcode[2],s->opcode[3],s->opcode[4],
  w->hits[0],w->hits[1],w->hits[2],w->hits[3],
  w->mask_restored[0],w->mask_restored[1],w->mask_restored[2],w->mask_restored[3],
  w->censored[0]+(w->have_active&&w->active==0u?1u:0u),s->bad);
 fclose(f);
}
#endif
