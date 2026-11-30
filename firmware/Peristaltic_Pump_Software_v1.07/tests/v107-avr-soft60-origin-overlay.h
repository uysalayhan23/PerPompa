/* SOFT-60 disposable source-origin labels atop SHA-pinned SOFT59 event QA.
 * Only symbols from sim_core.o and sim_interrupts.o were rebuilt. The AVR
 * instruction is fetched at avr->pc DURING avr_run_one, before its final
 * new_pc assignment; the service I-write has a PRE-vector CPU PC.
 * Inherited source guard: PERPOMPA_SOFT59_EVENT_OVERLAY_H. */
#ifndef PERPOMPA_SOFT60_ORIGIN_OVERLAY_H
#define PERPOMPA_SOFT60_ORIGIN_OVERLAY_H
#define __wrap_perpompa_s55_sreg_hook s60_previous_event_hook
#include "v107-avr-soft59-event-overlay.h"
#undef __wrap_perpompa_s55_sreg_hook

enum { S60_RETI=0,S60_SEI=1,S60_CLI=2,S60_OUT_SREG=3,
 S60_UNCLASSIFIED_OPCODE=4,S60_SERVICE_PREVECTOR=5,S60_TIMER=6,
 S60_OUTSIDE=7,S60_KIND_COUNT=8 };
static uint64_t s60_count[S60_KIND_COUNT],s60_flips[S60_KIND_COUNT];
static uint64_t s60_bad,s60_first_pc[S60_KIND_COUNT],s60_last_pc[S60_KIND_COUNT];
static uint64_t s60_first_cycle[S60_KIND_COUNT],s60_last_cycle[S60_KIND_COUNT];
static uint64_t s60_events;
static EVP_MD_CTX *s60_ctx;
static unsigned s60_armed;

/* AVR opcodes as decoded by pinned sim_core.c (not simulated hardware).
 * IN SREG is a READ and is deliberately not an I-write class. */
static unsigned s60_classify_opcode(uint16_t op){
 if(op==0x9518u)return S60_RETI;
 if((op&0xff0fu)==0x9408u&&((op>>4)&7u)==7u)
  return (op&0x0080u)?S60_CLI:S60_SEI;
 if((op&0xf800u)==0xb800u&&
   (((op>>5)&0x30u)|(op&0x000fu))==0x3fu)return S60_OUT_SREG;
 return S60_UNCLASSIFIED_OPCODE;
}
static void s60_finish(void){
 if(!s60_armed)return;
 const char *name=getenv("PERPOMPA_SOFT60_ORIGIN_WITNESS");
 if(!name||!s60_ctx)return;
 uint8_t digest[EVP_MAX_MD_SIZE];unsigned n=0;
 if(EVP_DigestFinal_ex(s60_ctx,digest,&n)!=1||n!=32)_Exit(2);
 EVP_MD_CTX_free(s60_ctx);s60_ctx=NULL;
 FILE *f=fopen(name,"a");if(!f){perror("S60_OPEN_RED");_Exit(2);}
 fprintf(f,"SOFT60_ORIGIN events=%" PRIu64 " reti=%" PRIu64
  " sei=%" PRIu64 " cli=%" PRIu64 " out=%" PRIu64
  " unknown=%" PRIu64 " service=%" PRIu64 " timer=%" PRIu64
  " outside=%" PRIu64 " flips_reti=%" PRIu64 " flips_sei=%" PRIu64
  " flips_cli=%" PRIu64 " flips_out=%" PRIu64
  " flips_service=%" PRIu64 " bad=%" PRIu64 " sha256=",
  s60_events,s60_count[S60_RETI],s60_count[S60_SEI],s60_count[S60_CLI],
  s60_count[S60_OUT_SREG],s60_count[S60_UNCLASSIFIED_OPCODE],
  s60_count[S60_SERVICE_PREVECTOR],s60_count[S60_TIMER],
  s60_count[S60_OUTSIDE],s60_flips[S60_RETI],s60_flips[S60_SEI],
  s60_flips[S60_CLI],s60_flips[S60_OUT_SREG],
  s60_flips[S60_SERVICE_PREVECTOR],s60_bad);
 for(unsigned i=0;i<n;i++)fprintf(f,"%02x",digest[i]);
 fputc('\n',f);if(fclose(f))_Exit(2);
}
static void s60_init(void){
 if(s60_armed)return;
 s60_ctx=EVP_MD_CTX_new();
 if(!s60_ctx||EVP_DigestInit_ex(s60_ctx,EVP_sha256(),NULL)!=1||
  atexit(s60_finish)!=0)_Exit(2);
 s60_armed=1;
}
void __wrap_perpompa_s55_sreg_hook(avr_t *a,uint8_t before,uint8_t after){
 s60_previous_event_hook(a,before,after); /* Preserve SOFT59 SHA bytes. */
 s60_init();
 unsigned kind=S60_OUTSIDE;uint16_t op=0;
 if(s58_active_phase==S58_OPCODE){
  if(a->pc+1u>=a->flashend){s60_bad++;kind=S60_UNCLASSIFIED_OPCODE;}
  else {op=(uint16_t)a->flash[a->pc]|((uint16_t)a->flash[a->pc+1u]<<8);
   kind=s60_classify_opcode(op);}
 }else if(s58_active_phase==S58_SERVICE){
  kind=S60_SERVICE_PREVECTOR;
  if(before!=1u||after!=0u)s60_bad++;
 }else if(s58_active_phase==S58_TIMER)kind=S60_TIMER;
 if(a->sreg[S_I]!=after||!soft56_in_step||kind>=S60_KIND_COUNT)s60_bad++;
 if(!s60_count[kind]){s60_first_pc[kind]=a->pc;s60_first_cycle[kind]=a->cycle;}
 s60_count[kind]++;s60_last_pc[kind]=a->pc;s60_last_cycle[kind]=a->cycle;
 if(before!=after)s60_flips[kind]++;
 /* Endian-independent on-wire serialization, one SHA-256 update per hook. */
 uint8_t raw[32]={0};raw[0]=(uint8_t)kind;
 raw[1]=before;raw[2]=after;
 raw[3]=(uint8_t)op;raw[4]=(uint8_t)(op>>8);
 uint64_t step=s58_steps,cycle=a->cycle;
 for(unsigned i=0;i<8;i++){raw[5+i]=(uint8_t)(step>>(8*i));
  raw[13+i]=(uint8_t)(cycle>>(8*i));}
 for(unsigned i=0;i<4;i++)raw[21+i]=(uint8_t)(a->pc>>(8*i));
 if(EVP_DigestUpdate(s60_ctx,raw,sizeof(raw))!=1)_Exit(2);
 s60_events++;
}
#endif
