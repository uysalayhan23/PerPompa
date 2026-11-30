/* SOFT-59 disposable QA-only event oracle. Pinned SOFT58/56 and both original
 * simavr archives stay unchanged. Only the two rebuilt inline-hook objects
 * call the GNU ld --wrap symbol. PC at the service I-write is PRE-vector;
 * the later IRQ_RUNNING callback carries the actual vector PC. */
#ifndef PERPOMPA_SOFT59_EVENT_OVERLAY_H
#define PERPOMPA_SOFT59_EVENT_OVERLAY_H
#include <openssl/evp.h>
#include <inttypes.h>
#include <stdlib.h>
#include <stdio.h>
#include <stdint.h>
#include "v107-avr-soft58-phase-overlay.h"

static EVP_MD_CTX *s59_hash;
static uint64_t s59_events,s59_pairs,s59_entries,s59_exits,s59_bad;
static uint64_t s59_by_phase[4],s59_flip_phase[4];
static uint64_t s59_first_cycle[4],s59_last_cycle[4];
static uint32_t s59_first_pc[4],s59_last_pc[4];
static uint64_t s59_pending_step,s59_pending_cycle;
static uint32_t s59_pending_prevector_pc;
static unsigned s59_pending,s59_armed;

static void s59_mix(uint8_t kind,uint64_t step,uint64_t cycle,
 uint32_t pc,uint8_t phase,uint8_t before,uint8_t after,uint8_t vector){
 uint8_t e[32]={0};
 e[0]=kind;e[1]=phase;e[2]=before;e[3]=after;e[4]=vector;
 for(unsigned k=0;k<8;k++){e[5+k]=(uint8_t)(step>>(k*8));
  e[13+k]=(uint8_t)(cycle>>(k*8));}
 for(unsigned k=0;k<4;k++)e[21+k]=(uint8_t)(pc>>(k*8));
 if(EVP_DigestUpdate(s59_hash,e,sizeof(e))!=1){
  fputs("S59_HASH_UPDATE_RED\n",stderr);_Exit(2);}
}
static void s59_finish(void){
 if(!s59_armed)return;
 const char *file=getenv("PERPOMPA_SOFT59_EVENT_WITNESS");
 if(!file||!s59_hash)return;
 uint8_t digest[EVP_MAX_MD_SIZE];unsigned n=0;
 if(EVP_DigestFinal_ex(s59_hash,digest,&n)!=1||n!=32)_Exit(2);
 EVP_MD_CTX_free(s59_hash);s59_hash=NULL;
 FILE *f=fopen(file,"a");if(!f){perror("S59_OPEN_RED");_Exit(2);}
 fprintf(f,"SOFT59_EVENT events=%" PRIu64 " op=%" PRIu64
  " timer=%" PRIu64 " service=%" PRIu64 " flips_op=%" PRIu64
  " flips_timer=%" PRIu64 " flips_service=%" PRIu64
  " entry=%" PRIu64 " exit=%" PRIu64 " paired=%" PRIu64
  " pending=%u bad=%" PRIu64 " op_first_pc=%u op_last_pc=%u"
  " svc_first_pc=%u svc_last_pc=%u op_first_cycle=%" PRIu64
  " op_last_cycle=%" PRIu64 " svc_first_cycle=%" PRIu64
  " svc_last_cycle=%" PRIu64 " sha256=",
  s59_events,s59_by_phase[S58_OPCODE],s59_by_phase[S58_TIMER],
  s59_by_phase[S58_SERVICE],s59_flip_phase[S58_OPCODE],
  s59_flip_phase[S58_TIMER],s59_flip_phase[S58_SERVICE],
  s59_entries,s59_exits,s59_pairs,s59_pending,s59_bad,
  s59_first_pc[S58_OPCODE],s59_last_pc[S58_OPCODE],
  s59_first_pc[S58_SERVICE],s59_last_pc[S58_SERVICE],
  s59_first_cycle[S58_OPCODE],s59_last_cycle[S58_OPCODE],
  s59_first_cycle[S58_SERVICE],s59_last_cycle[S58_SERVICE]);
 for(unsigned i=0;i<n;i++)fprintf(f,"%02x",digest[i]);
 fputc('\n',f);if(fclose(f))_Exit(2);
}
static void s59_init(void){
 if(s59_armed)return;
 s59_hash=EVP_MD_CTX_new();
 if(!s59_hash||EVP_DigestInit_ex(s59_hash,EVP_sha256(),NULL)!=1||
  atexit(s59_finish)!=0)_Exit(2);
 s59_armed=1;
}
extern void __real_perpompa_s55_sreg_hook(avr_t *,uint8_t,uint8_t);
void __wrap_perpompa_s55_sreg_hook(avr_t *a,uint8_t before,uint8_t after){
 __real_perpompa_s55_sreg_hook(a,before,after);
 s59_init();
 const unsigned p=s58_active_phase;
 if(p<S58_OPCODE||p>S58_SERVICE||a->sreg[S_I]!=after||
  !soft56_in_step||!s58_steps||a->cycle<soft56_before_cycle)s59_bad++;
 if(p<S58_OPCODE||p>S58_SERVICE)return;
 if(!s59_by_phase[p]){s59_first_cycle[p]=a->cycle;s59_first_pc[p]=a->pc;}
 s59_by_phase[p]++;s59_last_cycle[p]=a->cycle;s59_last_pc[p]=a->pc;
 if(before!=after)s59_flip_phase[p]++;
 s59_mix(1,s58_steps,a->cycle,a->pc,p,before,after,255);
 s59_events++;
 if(p==S58_SERVICE){
  if(s59_pending||before!=1||after!=0)s59_bad++;
  s59_pending=1;s59_pending_step=s58_steps;
  s59_pending_cycle=a->cycle;s59_pending_prevector_pc=a->pc;
 }
}
typedef struct {avr_t *avr;unsigned vector;} S59Vector;
static S59Vector s59_vectors[26];
static void s59_vector_cb(struct avr_irq_t *irq,uint32_t value,void *arg){
 (void)irq;
 if(!s59_armed)return; /* Stock archive has no inline I-write hooks. */
 S59Vector *v=(S59Vector *)arg;avr_t *a=v->avr;
 if(value){
  s59_entries++;
  if(!s59_pending||s59_pending_step!=s58_steps||
   s59_pending_cycle!=a->cycle||s58_active_phase!=S58_SERVICE||
   a->sreg[S_I]!=0||a->pc!=v->vector*a->vector_size||
   soft56_irq_vector_id!=v->vector||soft56_irq_pc!=a->pc||
   soft56_irq_cycle!=a->cycle)s59_bad++;
  else s59_pairs++;
  s59_pending=0;
 }else{
  s59_exits++;
  if(s58_active_phase!=S58_OPCODE||a->sreg[S_I]!=1)s59_bad++;
 }
 s59_mix(value?2:3,s58_steps,a->cycle,a->pc,
  s58_active_phase,a->sreg[S_I],a->sreg[S_I],(uint8_t)v->vector);
}
static void s59_register_vector_probe(avr_t *a){
 if(a->interrupts.vector_count>26u)_Exit(2);
 for(unsigned k=0;k<a->interrupts.vector_count;k++){
  avr_int_vector_t *v=a->interrupts.vector[k];if(!v)continue;
  if(v->vector>=26u)_Exit(2);
  s59_vectors[v->vector]=(S59Vector){a,v->vector};
  avr_irq_t *irq=avr_get_interrupt_irq(a,v->vector);
  if(irq)avr_irq_register_notify(irq+AVR_INT_IRQ_RUNNING,
   s59_vector_cb,&s59_vectors[v->vector]);
 }
}
#endif
