/* Disposable QA-only overlay for SHA-pinned v107-avr-stack-probe.c.
 * This header is NEVER included by firmware or the historical probe itself.
 * Per-path events and right-censoring are separate: a visited IN is not
 * proof that an OUT SREG was executed or that same-step gaps cannot exist. */
#ifndef PERPOMPA_SOFT47_ATOMIC_OVERLAY_H
#define PERPOMPA_SOFT47_ATOMIC_OVERLAY_H
#include "sim_interrupts.h"
#include "sim_irq.h"
#include "sim_core.h"
#include <stdlib.h>
#include <stdint.h>
#include <stdio.h>

typedef struct {
  avr_t *avr;
  uint32_t entry_pc[4];
  uint64_t open_cycle;
  unsigned hits[4],out[4],cli[4],censored[4],mask_restored[4];
  unsigned step,active,have_active,prior_i,after_in,events,any_events,irq_depth;
  unsigned bad,same_step,vector_entries,vector_exits,last_exit_step;
} S47;
static void s47_vec(struct avr_irq_t *irq,uint32_t value,void *opaque) {
  (void)irq;S47 *s=opaque;
  if(value>1)s->bad++;
  if(value){s->irq_depth++;s->vector_entries++;if(s->vector_exits&&s->last_exit_step==s->step)s->same_step++;}
  else{if(!s->irq_depth)s->bad++;else s->irq_depth--;s->vector_exits++;s->last_exit_step=s->step;}
  s->events++;
  if(getenv("PERPOMPA_SOFT47_BAD_CALLBACK"))s->bad++;
}
static void s47_any(struct avr_irq_t *irq,uint32_t value,void *opaque) {
  (void)irq;(void)value;((S47 *)opaque)->any_events++;
}
static void s47_init(S47 *s,avr_t *a) {
  s->avr=a;
  const char *vars[]={"PERPOMPA_SOFT47_PC_336","PERPOMPA_SOFT47_PC_800",
    "PERPOMPA_SOFT47_PC_817","PERPOMPA_SOFT47_PC_841"};
  for(unsigned k=0;k<4;k++) {
    char name[80];
    snprintf(name,sizeof(name),"%s_%s",vars[k],a->frequency==16000000u?"16":"8");
    const char *v=getenv(name);if(!v)exit(2);
    s->entry_pc[k]=(uint32_t)strtoul(v,0,0);
    if(s->entry_pc[k]>=30720u||(s->entry_pc[k]&1u))exit(2);
  }
  avr_irq_t *all=avr_get_interrupt_irq(a,AVR_INT_ANY);
  if(!all)exit(2);
  avr_irq_register_notify(all+AVR_INT_IRQ_RUNNING,s47_any,s);
  for(unsigned k=0;k<a->interrupts.vector_count;k++) {
    avr_int_vector_t *v=a->interrupts.vector[k];if(!v)continue;
    avr_irq_t *single=avr_get_interrupt_irq(a,v->vector);
    if(single)avr_irq_register_notify(single+AVR_INT_IRQ_RUNNING,s47_vec,s);
  }
}
static int s47_out_sreg(uint16_t op) {
  return (op&0xf800u)==0xb800u&&((((op>>5)&0x30u)|(op&0xfu))==0x3fu);
}
static void s47_before(S47 *s,avr_t *a) {
  s->step++;
  if(s->irq_depth)return; /* ISR OUT SREG is not an atomic restore. */
  for(unsigned k=0;k<4;k++)if(a->pc==s->entry_pc[k]) {
    if(s->have_active)s->censored[s->active]++;
    s->have_active=1;s->active=k;s->hits[k]++;
    s->open_cycle=a->cycle;s->prior_i=a->sreg[S_I];s->after_in=1;
  }
  if(!s->have_active||a->pc>=30718u)return;
  const uint16_t op=(uint16_t)a->flash[a->pc]|((uint16_t)a->flash[a->pc+1]<<8);
  if(s->after_in==2) {
    if(op==0x94f8u)s->cli[s->active]++;
    else return; /* Interrupt between IN and CLI: retain pending event. */
    s->after_in=0;
  }
  if(s47_out_sreg(op)) {
    if(a->cycle<=s->open_cycle)s->bad++;
    s->out[s->active]++;
    s->after_in=3;
  }
}
static void s47_after(S47 *s,avr_t *a) {
  if(!s->have_active)return;
  if(s->after_in==1)s->after_in=2;
  else if(s->after_in==3) {
    if(a->sreg[S_I]==s->prior_i)s->mask_restored[s->active]++;
    s->have_active=0;s->after_in=0;
  }
}
static void s47_emit(S47 *s) {
  if(s->have_active){s->censored[s->active]++;s->have_active=0;}
  const char *file=getenv("PERPOMPA_SOFT47_AUDIT_LOG");
  if(!file)return;
  FILE *f=fopen(file,"a");if(!f)exit(2);
  fprintf(f,"SOFT47_ATOMIC_TRACE hits=%u,%u,%u,%u cli=%u,%u,%u,%u "
    "out=%u,%u,%u,%u restored=%u,%u,%u,%u censored=%u,%u,%u,%u "
    "vector=%u/%u any=%u same_step=%u bad=%u\n",
    s->hits[0],s->hits[1],s->hits[2],s->hits[3],
    s->cli[0],s->cli[1],s->cli[2],s->cli[3],
    s->out[0],s->out[1],s->out[2],s->out[3],
    s->mask_restored[0],s->mask_restored[1],s->mask_restored[2],s->mask_restored[3],
    s->censored[0],s->censored[1],s->censored[2],s->censored[3],
    s->vector_entries,s->vector_exits,s->any_events,s->same_step,s->bad);
  fclose(f);
  /* Let the outer negative oracle classify failures after fixture safety
   * checks; changing fixture exit order would hide the first RED cause. */
}
#endif
