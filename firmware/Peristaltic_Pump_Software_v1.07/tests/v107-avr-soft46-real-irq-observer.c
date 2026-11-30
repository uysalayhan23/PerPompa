/* SOFT-46: actual firmware FLASH, bounded AVR IRQ_RUNNING observation.
 * No LCD oracle, atomic path reachability or physical interrupt claim. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "sim_avr.h"
#include "sim_core.h"
#include "sim_irq.h"
#include "sim_interrupts.h"

typedef struct {
  avr_t *avr;
  unsigned step,vector,entries,exits,bad,events,same_step,active;
  unsigned last_exit_step;
  uint64_t last_cycle,entry_cycle;
} Trace;

static void vector_running(struct avr_irq_t *irq,uint32_t value,void *opaque) {
  (void)irq;
  Trace *t=opaque;
  if(value>1 || t->avr->cycle<t->last_cycle)t->bad++;
  t->last_cycle=t->avr->cycle;
  const unsigned pc=t->avr->pc;
  const unsigned i=t->avr->sreg[S_I];
  if(getenv("PERPOMPA_SOFT46_BAD_PC"))t->bad++;
  if(value==1) {
    t->entries++;
    if(t->active)t->bad++;
    t->active=1;t->entry_cycle=t->avr->cycle;
    if(pc!=t->vector*t->avr->vector_size || i!=0)t->bad++;
    if(t->exits && t->last_exit_step==t->step)t->same_step++;
  } else {
    t->exits++;
    const uint64_t exit_cycle=getenv("PERPOMPA_SOFT46_BAD_HALF_OPEN")?
      t->entry_cycle:t->avr->cycle;
    if(!t->active||exit_cycle<=t->entry_cycle)t->bad++;
    t->active=0;
    t->last_exit_step=t->step;
    if(i!=1)t->bad++;
  }
  t->events++;
}

static void any_running(struct avr_irq_t *irq,uint32_t value,void *opaque) {
  (void)irq;(void)value;
  Trace *t=opaque;
  if(t->avr->cycle<t->last_cycle)t->bad++;
  t->events++;
}

int main(int argc,char **argv) {
  if(argc!=7)return 2;
  const unsigned hz=(unsigned)strtoul(argv[2],0,10);
  if(hz!=8000000u&&hz!=16000000u)return 2;
  FILE *f=fopen(argv[1],"rb");if(!f||fseek(f,0,SEEK_END))return 2;
  const long n=ftell(f);
  if(n<27000||n>30720||fseek(f,0,SEEK_SET))return 2;
  uint8_t *b=malloc((size_t)n);
  if(!b||fread(b,1,(size_t)n,f)!=(size_t)n||fclose(f))return 2;
  avr_t *avr=avr_make_mcu_by_name("atmega328p");
  if(!avr)return 2;
  avr->frequency=hz;
  if(avr_init(avr)<0)return 2;
  avr_loadcode(avr,b,(uint32_t)n,0);free(b);
  Trace traces[64]={0};
  unsigned registered=0;
  for(unsigned k=0;k<avr->interrupts.vector_count;k++) {
    avr_int_vector_t *v=avr->interrupts.vector[k];
    if(!v||v->vector>=64)continue;
    avr_irq_t *single=avr_get_interrupt_irq(avr,v->vector);
    if(!single)continue;
    Trace *t=&traces[v->vector];t->avr=avr;t->vector=v->vector;
    avr_irq_register_notify(single+AVR_INT_IRQ_RUNNING,vector_running,t);
    registered++;
  }
  /* Global observer is intentionally independent of per-vector event count. */
  Trace global={.avr=avr};
  avr_irq_t *all=avr_get_interrupt_irq(avr,AVR_INT_ANY);
  if(!all||registered==0)return 2;
  avr_irq_register_notify(all+AVR_INT_IRQ_RUNNING,any_running,&global);
  unsigned atomic_pc[4],atomic_hits[4]={0};
  for(unsigned k=0;k<4;k++) {
    atomic_pc[k]=(unsigned)strtoul(argv[k+3],0,0);
    if(atomic_pc[k]>=30720u||atomic_pc[k]&1u)return 2;
  }
  const uint64_t stop=(uint64_t)hz/4u; /* bounded 250ms MCU time */
  for(unsigned step=0;step<4000000 && avr->cycle<stop;step++) {
    for(unsigned k=0;k<4;k++)if(avr->pc==atomic_pc[k])atomic_hits[k]++;
    for(unsigned k=0;k<64;k++)traces[k].step=step;
    global.step=step;
    avr->run_cycle_count=0;
    const int state=avr_run(avr);
    if(state==cpu_Crashed||state==cpu_Done)break;
  }
  unsigned seen=0,entries=0,exits=0,bad=global.bad,split=0;
  for(unsigned k=0;k<64;k++) {
    if(traces[k].events)seen++;
    entries+=traces[k].entries;exits+=traces[k].exits;
    bad+=traces[k].bad+traces[k].active;split+=traces[k].same_step;
  }
  printf("SOFT46_REAL_ELF_IRQ hz=%u vectors_registered=%u vectors_seen=%u "
    "entry=%u exit=%u global_events=%u same_step=%u bad=%u "
    "atomic_hits=%u,%u,%u,%u cycles=%llu\n",
    hz,registered,seen,entries,exits,global.events,split,bad,
    atomic_hits[0],atomic_hits[1],atomic_hits[2],atomic_hits[3],
    (unsigned long long)avr->cycle);
  if(bad||!entries||entries!=exits||!seen||!global.events)return 2;
  return 0;
}
