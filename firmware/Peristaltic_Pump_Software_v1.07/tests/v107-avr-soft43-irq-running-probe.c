/* SOFT-43: standalone bare ATmega328P machine-code IRQ callback probe.
 * No Arduino ELF, production firmware, or physical hardware is exercised.
 * Global/per-vector RUNNING events distinguish ISR exit from next entry. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "sim_avr.h"
#include "sim_interrupts.h"
#include "sim_irq.h"
#include "sim_core.h"
#include "sim_elf.h"

/* These unused ELF entry points are link-only stubs. Never load an ELF here. */
int elf_read_firmware(const char *path,elf_firmware_t *f) {
  (void)path;(void)f;abort();
}
void sim_default_mcu(elf_firmware_t *f,const char *path) {
  (void)f;(void)path;abort();
}

typedef struct {
  avr_t *avr;
  unsigned step,count,overflow,vector;
  struct {
    unsigned step,value,vector,i;
    uint64_t cycle;
    uint32_t pc;
    char kind;
  } events[64];
} S43Trace;

static void event(S43Trace *t,unsigned value,char kind,unsigned vector) {
  if(t->count==64){t->overflow++;return;}
  const unsigned n=t->count++;
  t->events[n].step=t->step;
  t->events[n].cycle=t->avr->cycle;
  t->events[n].pc=t->avr->pc;
  if(kind=='V'&&getenv("PERPOMPA_SOFT43_BAD_IRQ_PC_OBSERVER"))
    t->events[n].pc^=2u;
  t->events[n].i=t->avr->sreg[S_I];
  if(kind=='V'&&getenv("PERPOMPA_SOFT43_BAD_IRQ_I_OBSERVER"))
    t->events[n].i^=1u;
  t->events[n].kind=kind;
  t->events[n].value=value;
  t->events[n].vector=vector;
}
static void any_cb(struct avr_irq_t *irq,uint32_t value,void *param) {
  (void)irq;event(param,value,'A',0);
}
static void vector_cb(struct avr_irq_t *irq,uint32_t value,void *param) {
  (void)irq;
  S43Trace *t=param;
  event(t,value,'V',t->vector);
}
static void put16(uint8_t *b,unsigned a,unsigned op) {
  b[a]=(uint8_t)op;
  b[a+1]=(uint8_t)(op>>8);
}
static unsigned out_opcode(unsigned addr,unsigned reg) {
  return 0xb800u|((addr&0x30u)<<5)|((reg&31u)<<4)|(addr&15u);
}
static int is_out_sreg(unsigned op) {
  return (op&0xf800u)==0xb800u &&
    ((((op>>5)&0x30u)|(op&15u))==0x3fu);
}
static int hidden_same_step(const S43Trace *t) {
  unsigned exit_step=0;
  int saw_exit=0;
  /* Global ANY callbacks may interleave the two per-vector events. */
  for(unsigned k=0;k<t->count;k++) {
    if(t->events[k].kind!='V')continue;
    if(t->events[k].value==0) {
      exit_step=t->events[k].step;saw_exit=1;
    } else if(saw_exit&&t->events[k].step==exit_step)return 1;
    else if(saw_exit&&t->events[k].step>exit_step)saw_exit=0;
  }
  return 0;
}
static int one_case(unsigned hz,int via_out) {
  avr_t *avr=avr_make_mcu_by_name("atmega328p");
  if(!avr)return 2;
  avr->frequency=hz;
  if(avr_init(avr)<0)return 2;
  avr_int_vector_t *v=NULL;
  for(unsigned i=0;i<avr->interrupts.vector_count;i++) {
    avr_int_vector_t *candidate=avr->interrupts.vector[i];
    if(candidate->vector>2&&candidate->vector<29&&
      candidate->enable.reg&&!candidate->raise_sticky) {
      v=candidate;break;
    }
  }
  if(!v)return 2;
  const unsigned vector=v->vector,vector_pc=vector*avr->vector_size;
  uint8_t raw[512]={0};
  put16(raw,0,0xc07fu); /* RJMP byte 0x100 main */
  for(unsigned n=1;n<32;n++)put16(raw,n*avr->vector_size,0x9518u);
  if(via_out) {
    put16(raw,0x100,0xe800u); /* LDI r16,0x80 */
    put16(raw,0x102,out_opcode(0x3fu,16)); /* OUT SREG,r16 */
  } else {
    put16(raw,0x100,0x9478u); /* SEI */
  }
  memcpy(avr->flash,raw,sizeof(raw));
  avr_regbit_set(avr,v->enable);
  S43Trace t={.avr=avr,.vector=vector};
  avr_irq_t *all=avr_get_interrupt_irq(avr,AVR_INT_ANY);
  avr_irq_t *single=avr_get_interrupt_irq(avr,vector);
  if(!all||!single)return 2;
  avr_irq_register_notify(all+AVR_INT_IRQ_RUNNING,any_cb,&t);
  avr_irq_register_notify(single+AVR_INT_IRQ_RUNNING,vector_cb,&t);
  if(!avr_raise_interrupt(avr,v))return 2;
  unsigned entry=999,exit=999,reentry=999,requeued=0;
  for(unsigned step=0;step<20;step++) {
    t.step=step;
    const unsigned from=t.count;
    const uint64_t before=avr->cycle;
    const unsigned i_before=avr->sreg[S_I];
    avr_run(avr);
    if(getenv("PERPOMPA_SOFT43_TRACE"))
      printf("S43_INSTRUCTION hz=%u out=%u step=%u cycle=%llu:%llu "
        "SREG_I=%u:%u pc=%u events=%u\n",hz,via_out,step,
        (unsigned long long)before,(unsigned long long)avr->cycle,
        i_before,avr->sreg[S_I],avr->pc,t.count-from);
    for(unsigned j=from;j<t.count;j++) {
      if(t.events[j].kind=='V'&&
        (t.events[j].value>1u||
         t.events[j].i!=(t.events[j].value?0u:1u)||
         t.events[j].vector!=vector||
         t.events[j].pc!=vector_pc||
         t.events[j].cycle<before||
         t.events[j].cycle>avr->cycle)) {
        fputs("SOFT43_CALLBACK_PC_CYCLE_SREG_CONTRADICTION_RED\n",stderr);
        return 2;
      }
      if(getenv("PERPOMPA_SOFT43_TRACE"))
        printf("S43_CALLBACK hz=%u out=%u kind=%c step=%u cycle=%llu "
          "pc=%u I=%u event=%u vector=%u\n",hz,via_out,
          t.events[j].kind,t.events[j].step,
          (unsigned long long)t.events[j].cycle,
          t.events[j].pc,t.events[j].i,
          t.events[j].value,t.events[j].vector);
      if(t.events[j].kind!='V')continue;
      if(t.events[j].value==1&&entry==999)entry=step;
      else if(t.events[j].value==0)exit=step;
      else if(t.events[j].value==1&&entry!=999)reentry=step;
    }
    if(entry!=999&&!requeued&&avr->pc==vector_pc) {
      if(!avr_raise_interrupt(avr,v))return 2;
      requeued=1;
    }
    if(reentry!=999)break;
  }
  const int same=hidden_same_step(&t);
  const int ok=entry!=999&&exit!=999&&reentry!=999&&
    entry<exit&&exit<reentry&&!t.overflow&&!same;
  printf("SOFT43_IRQ_CASE=%s hz=%u restore=%s vector=%u "
    "entry_step=%u reti_step=%u reentry_step=%u "
    "SAME_AVR_RUN_SPLIT_OBSERVED=%d\n",ok?"PASS":"FAIL",
    hz,via_out?"OUT_SREG":"SEI",
    vector,entry,exit,reentry,same);
  avr_terminate(avr);
  return ok?0:2;
}
int main(void) {
  S43Trace negative={0};
  negative.count=3;
  negative.events[0].kind='V';
  negative.events[0].value=0;
  negative.events[0].step=3;
  negative.events[1].kind='A';
  negative.events[1].step=3;
  negative.events[2].kind='V';
  negative.events[2].value=1;
  negative.events[2].step=3;
  if(!hidden_same_step(&negative)) {
    fputs("SOFT43_CALLBACK_INTERLEAVE_NEGATIVE_RED\n",stderr);return 2;
  }
  negative.events[2].step=4;
  if(hidden_same_step(&negative)) {
    fputs("SOFT43_DIFFERENT_STEP_NEGATIVE_RED\n",stderr);return 2;
  }
  if(!is_out_sreg(out_opcode(0x3fu,16))||
     !is_out_sreg(out_opcode(0x3fu,0))||
     is_out_sreg(out_opcode(0x3eu,16))) {
    fputs("SOFT43_OUT_SREG_DECODER_NEGATIVE_RED\n",stderr);return 2;
  }
  if(one_case(8000000u,0)||one_case(8000000u,1)||
     one_case(16000000u,0)||one_case(16000000u,1))return 2;
  puts("SOFT43_IRQ_RUNNING_BARE_AVR_GATE=PASS 8_16MHz=4/4 "
    "FIRST_ISR_AND_REENTRY=8/8 OUT_SREG_DECODER_NEGATIVE=1/1 "
    "CALLBACK_INTERLEAVE_NEGATIVE=1/1 "
    "CALLBACK_STEP_NEGATIVE=1/1 RETI_SAME_STEP=0/4 "
    "NO_FIRMWARE_OR_PHYSICAL_CLAIM RELEASE_BLOCKED");
  return 0;
}
