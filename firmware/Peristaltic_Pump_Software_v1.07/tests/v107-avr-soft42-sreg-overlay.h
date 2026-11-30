/* SOFT-42 disposable QA overlay; included ONLY in an in-memory clone of the
 * pinned historical AVR C probe. Never include this from production firmware.
 * avr->cycle and SREG.I are simavr instruction-boundary observations; they
 * are NOT a physical electrical UART RXD waveform or AVR timing guarantee. */
#ifndef PERPOMPA_SOFT42_SREG_OVERLAY_H
#define PERPOMPA_SOFT42_SREG_OVERLAY_H
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

#define S42_MAX_WINDOWS 4096u
typedef struct {
  uint64_t begin,end;
  uint32_t begin_pc,end_pc;
} S42Window;
typedef struct {
  S42Window windows[S42_MAX_WINDOWS];
  uint64_t max_closed,begin_pc,segment_since;
  uint64_t censored_begin,censored_end;
  unsigned count,all_closed,overflow,back_to_back,censored;
} S42Trace;

/* Keep only intervals touching a bounded window around the 1.5s SOFT-40
 * UART injection. Count all intervals separately; silently truncating an
 * interval list is forbidden. All intervals are HALF-OPEN [begin,end). */
static void s42_close(S42Trace *t,uint64_t begin,uint64_t end,
                      uint32_t end_pc,uint64_t start,
                      uint32_t hz,unsigned phase) {
  if(end<=begin) {
    fputs("SOFT42_ZERO_OR_REVERSED_MASK\n",stderr);
    exit(2);
  }
  const uint64_t duration=end-begin;
  if(duration>t->max_closed)t->max_closed=duration;
  t->all_closed++;
  const uint64_t first=start+
    ((uint64_t)(1500000u+phase*7350u)*hz/1000000u);
  const uint64_t lo=first-((uint64_t)2500u*hz/1000000u);
  const uint64_t hi=first+((uint64_t)8500u*hz/1000000u);
  if(begin>=hi||end<=lo)return;
  if(t->count==S42_MAX_WINDOWS){t->overflow++;return;}
  t->windows[t->count++]=(S42Window){
    .begin=begin,.end=end,.begin_pc=(uint32_t)t->begin_pc,
    .end_pc=end_pc};
}

static void s42_emit(const S42Trace *t,uint32_t hz,const char *mode,
                     unsigned phase,unsigned twi,uint64_t wire,
                     uint64_t x_start,uint64_t x_udr,
                     uint64_t fault_start,uint64_t fault_end,
                     uint64_t legacy_max) {
  printf("SOFT42_SREG_CASE hz=%u mode=%s phase=%u twi=%u "
         "first_wire=%llu x_start=%llu x_udr=%llu "
         "twi_start=%llu twi_end=%llu legacy_max=%llu "
         "max_closed=%llu all_closed=%u windows=%u dropped=%u "
         "back_to_back=%u censored=%u censored_begin=%llu "
         "censored_end=%llu intervals=",
         hz,mode,phase,twi,(unsigned long long)wire,
         (unsigned long long)x_start,(unsigned long long)x_udr,
         (unsigned long long)fault_start,(unsigned long long)fault_end,
         (unsigned long long)legacy_max,(unsigned long long)t->max_closed,
         t->all_closed,t->count,t->overflow,t->back_to_back,t->censored,
         (unsigned long long)t->censored_begin,
         (unsigned long long)t->censored_end);
  for(unsigned i=0;i<t->count;i++){
    const S42Window *w=&t->windows[i];
    printf("%s%llu:%llu:%u:%u",i?",":"",
      (unsigned long long)w->begin,(unsigned long long)w->end,
      w->begin_pc,w->end_pc);
  }
  putchar('\n');
}
#endif
