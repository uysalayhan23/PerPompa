/* Disposable real-firmware IRQ observer, loaded ONLY by the SHA-pinned
 * SOFT50 test harness.  A gap between avr_run samples is not an IRQ mask. */
#ifndef PERPOMPA_SOFT51_IRQ_CONTINUITY_H
#define PERPOMPA_SOFT51_IRQ_CONTINUITY_H
#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>
typedef struct {
 avr_t *avr;
 unsigned step, entries, exits, any, bad, multi, exit_entry,
   callback_i_entry, callback_i_exit, callback_pc_entry,
   last_callback_kind,any_vector_pc,any_reti_i,
   reti, sei, cli, in_sreg, out_sreg, masked_callbacks;
 unsigned before_entries, before_exits, before_any, in_mask;
 uint32_t before_pc, last_entry_pc, last_exit_pc;
 uint64_t before_cycle, last_entry_cycle, last_exit_cycle;
 unsigned before_i, mask_initial_i, mask_end_i;
 uint64_t mask_begin, mask_end;
 unsigned mask_seen,mask_done, mask_bad;
 unsigned tail_seen,tail_restored,tail_bad,tail_base_out,tail_base_restore,tail_i;
 uint64_t tail_from,tail_until,tail_begin;
} S51;
static void s51_vec(struct avr_irq_t *irq,uint32_t value,void *opaque) {
 (void)irq;S51 *s=opaque;avr_t *a=s->avr;
 if(value>1u){s->bad++;return;}
 s->last_callback_kind=value?1u:2u;
 if(value){
  if(s->exits>s->before_exits)s->exit_entry++;
  s->entries++;s->last_entry_pc=a->pc;s->last_entry_cycle=a->cycle;
  if(a->sreg[S_I]==0)s->callback_i_entry++;else s->bad++;
  if(a->pc<30720u)s->callback_pc_entry++;else s->bad++;
 }else{
  s->exits++;s->last_exit_pc=a->pc;s->last_exit_cycle=a->cycle;
  if(a->sreg[S_I]==1)s->callback_i_exit++;else s->bad++;
 }
 if(s->in_mask)s->masked_callbacks++;
}
static void s51_any(struct avr_irq_t *irq,uint32_t value,void *opaque){
 (void)irq;S51 *s=opaque;avr_t *a=s->avr;s->any++;
 if(s->last_callback_kind==1u){
  const uint32_t expected=value*a->vector_size+
    (avr_regbit_get(a,a->ivsel)?a->boot_start:0u);
  if(value&&a->pc==expected&&a->sreg[S_I]==0)s->any_vector_pc++;
  else s->bad++;
 }else if(s->last_callback_kind==2u){
  if(a->sreg[S_I]==1)s->any_reti_i++;
  else s->bad++;
 }else s->bad++;
}
static void s51_init(S51 *s,avr_t *a) {
 s->avr=a;
 avr_irq_t *all=avr_get_interrupt_irq(a,AVR_INT_ANY);
 if(!all)exit(2);
 avr_irq_register_notify(all+AVR_INT_IRQ_RUNNING,s51_any,s);
 for(unsigned k=0;k<a->interrupts.vector_count;k++){
  avr_int_vector_t *v=a->interrupts.vector[k];if(!v)continue;
  avr_irq_t *one=avr_get_interrupt_irq(a,v->vector);
  if(one)avr_irq_register_notify(one+AVR_INT_IRQ_RUNNING,s51_vec,s);
 }
}
static void s51_before(S51 *s,S47 *w,avr_t *a){
 s->step++;s->before_pc=a->pc;s->before_cycle=a->cycle;s->before_i=a->sreg[S_I];
 s->before_entries=s->entries;s->before_exits=s->exits;s->before_any=s->any;
 if(a->pc>=30718u)return;
 const uint16_t op=(uint16_t)a->flash[a->pc]|((uint16_t)a->flash[a->pc+1]<<8);
 if(op==0x9518u)s->reti++;
 if(op==0x9478u)s->sei++;
 if(op==0x94f8u)s->cli++;
 if(s47_out_sreg(op))s->out_sreg++;
 if((op&0xf800u)==0xb000u&&((((op>>5)&0x30u)|(op&0xfu))==0x3fu))s->in_sreg++;
 if(a->pc==w->entry_pc[1]+2u){
  if(s->in_mask)s->mask_bad++;
  s->mask_initial_i=a->sreg[S_I];
 }
}
static void s51_after(S51 *s,S47 *w,S50 *p,avr_t *a){
 const unsigned n=s->entries-s->before_entries+s->exits-s->before_exits;
 if(n>1u)s->multi++;
 if(s->any-s->before_any!=n)s->bad++;
 if(s->entries!=w->vector_entries||s->exits!=w->vector_exits||s->any!=w->any_events)s->bad++;
 if(s->before_pc==w->entry_pc[1]+2u){
  if(s->mask_initial_i!=1u||a->sreg[S_I]!=0u)s->mask_bad++;
  s->mask_begin=a->cycle;s->in_mask=1;s->mask_seen++;
 }
 if(s->before_pc==w->entry_pc[1]+28u){
  s->mask_end=a->cycle;s->mask_end_i=a->sreg[S_I];s->mask_done++;
  if(!s->in_mask||s->mask_end<=s->mask_begin||
     s->mask_end-s->mask_begin!=13u||s->mask_end_i!=1u||
     p->op800_phase!=0u)s->mask_bad++;
  s->in_mask=0;
 }
}
static void s51_tail_hold(S51 *s,S47 *w,avr_t *a){
 if(s->tail_seen)return;
 s->tail_seen=1;s->tail_from=a->cycle;s->tail_begin=w->open_cycle;
 s->tail_base_out=w->out[0];s->tail_base_restore=w->mask_restored[0];
 s->tail_i=w->prior_i;
}
static void s51_tail_release(S51 *s,S47 *w,avr_t *a){
 if(!s->tail_seen)return;
 s->tail_until=a->cycle;
 if(s->tail_until<=s->tail_from||s->tail_until<=s->tail_begin||
    w->out[0]!=s->tail_base_out+1u||
    w->mask_restored[0]!=s->tail_base_restore+1u||
    a->sreg[S_I]!=s->tail_i)s->tail_bad++;
 else s->tail_restored=1;
}
static void s51_operator_emit(S51 *s,S47 *w,S50 *p,avr_t *a,
 const char *scenario,unsigned events,unsigned total){
 const char *filename=getenv("PERPOMPA_SOFT51_OPERATOR_LOG");if(!filename)return;
 FILE *f=fopen(filename,"a");if(!f)exit(2);
 fprintf(f,"SOFT51_IRQ scenario=%s hz=%u events=%u/%u "
  "irq=%u/%u any=%u callback_i=%u/%u callback_pc=%u any_pc=%u any_reti_i=%u "
  "callback_sample=%u/%llu/%u/%llu "
  "multi=%u exit_entry=%u same=%u "
  "opcodes=%u/%u/%u/%u/%u mask=%u/%u/%u/%u/%u "
  "mask_begin=%llu mask_end=%llu mask_i=%u masked_callbacks=%u "
  "tail=%u/%u/%u tail_cycles=%llu tail_atomic_cycles=%llu "
  "active336=%u bad=%u\n",
  scenario,(unsigned)a->frequency,events,total,
  s->entries,s->exits,s->any,s->callback_i_entry,s->callback_i_exit,
  s->callback_pc_entry,s->any_vector_pc,s->any_reti_i,
  s->last_entry_pc,(unsigned long long)s->last_entry_cycle,
  s->last_exit_pc,(unsigned long long)s->last_exit_cycle,
  s->multi,s->exit_entry,w->same_step,
  s->reti,s->sei,s->cli,s->in_sreg,s->out_sreg,
  s->mask_seen,s->mask_done,s->mask_bad,p->op800_in,p->op800_restored,
  (unsigned long long)s->mask_begin,(unsigned long long)s->mask_end,
  s->mask_end_i,s->masked_callbacks,
  s->tail_seen,s->tail_restored,s->tail_bad,
  (unsigned long long)(s->tail_seen?s->tail_until-s->tail_from:0),
  (unsigned long long)(s->tail_seen?s->tail_until-s->tail_begin:0),
  (w->have_active&&w->active==0u)?1u:0u,s->bad);
 fclose(f);
}
#endif
