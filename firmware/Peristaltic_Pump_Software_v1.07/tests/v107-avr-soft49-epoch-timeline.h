/* Disposable, read-only firmware AVR timeline observer; never linked into
 * production firmware or the SHA-pinned historical SOFT34/47 probes. */
#ifndef PERPOMPA_SOFT49_EPOCH_TIMELINE_H
#define PERPOMPA_SOFT49_EPOCH_TIMELINE_H
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
typedef struct {
  unsigned mode_addr,table_addr;
  unsigned samples,mismatch,guard_pc,guard_mismatch,branch_pc,in_pc,cli_pc;
  unsigned mode_transitions,hidden_mode_transitions;
  unsigned tail336,overlap336;
  unsigned first_pre_pc,first_post_pc,first_i_pre,first_i_post;
  unsigned first_cycle_span,bracketed_mode_changes;
  uint8_t mode_before,i_before;
  uint32_t pc_before;
  uint64_t cycle_before;
} S49;
static void s49_init(S49 *s) {
  const char *m=getenv("PERPOMPA_SOFT31_MODE_ADDR");
  const char *t=getenv("PERPOMPA_SOFT31_MENU_TABLE_ADDR");
  if(!m||!t)exit(2);
  s->mode_addr=(unsigned)strtoul(m,0,0);
  s->table_addr=(unsigned)strtoul(t,0,0);
  if(!s->mode_addr||s->table_addr+10u*20u+5u>=2048u)exit(2);
}
static void s49_before(S49 *s,S47 *p,avr_t *a) {
  const unsigned m=s->table_addr+10u*20u+4u;
  const uint16_t menu=(uint16_t)a->data[m]|((uint16_t)a->data[m+1u]<<8);
  s->mode_before=a->data[s->mode_addr];s->i_before=a->sreg[S_I];s->pc_before=a->pc;
  s->cycle_before=a->cycle;s->samples++;
  if(menu!=s->mode_before)s->mismatch++;
  if(a->pc==p->entry_pc[1]-24u){s->guard_pc++;if(menu!=s->mode_before)s->guard_mismatch++;}
  if(a->pc==p->entry_pc[1]-4u)s->branch_pc++;
  if(a->pc==p->entry_pc[1])s->in_pc++;
  if(a->pc==p->entry_pc[1]+2u)s->cli_pc++;
  if(a->pc==p->entry_pc[0]&&p->have_active&&p->active==0)s->overlap336++;
}
static void s49_after(S49 *s,S47 *p,avr_t *a) {
  (void)p;
  if(a->data[s->mode_addr]!=s->mode_before){
    s->mode_transitions++;
    if(s->mode_transitions==1u){
      s->first_pre_pc=s->pc_before;s->first_post_pc=a->pc;
      s->first_i_pre=s->i_before;s->first_i_post=a->sreg[S_I];
      s->first_cycle_span=(unsigned)(a->cycle-s->cycle_before);
    }
    if(s->pc_before<=p->entry_pc[1]&&a->pc>p->entry_pc[1])s->bracketed_mode_changes++;
    if(s->pc_before!=p->entry_pc[1]&&a->pc!=p->entry_pc[1])
      s->hidden_mode_transitions++;
  }
}
static void s49_emit(S49 *s,S47 *p) {
  if(p->have_active&&p->active==0)s->tail336++;
  const char *log=getenv("PERPOMPA_SOFT49_AUDIT_LOG");if(!log)return;
  FILE *f=fopen(log,"a");if(!f)exit(2);
  fprintf(f,"SOFT49_EPOCH_TRACE samples=%u mismatch=%u guard=%u guard_mismatch=%u branch=%u in=%u cli=%u "
    "mode_changes=%u unbracketed=%u tail336=%u overlap336=%u "
    "first_pre_pc=%u first_post_pc=%u first_cycle_span=%u first_i_pre=%u "
    "first_i_post=%u pc_bracketed=%u\n",
    s->samples,s->mismatch,s->guard_pc,s->guard_mismatch,s->branch_pc,s->in_pc,s->cli_pc,
    s->mode_transitions,s->hidden_mode_transitions,s->tail336,s->overlap336,
    s->first_pre_pc,s->first_post_pc,s->first_cycle_span,s->first_i_pre,
    s->first_i_post,s->bracketed_mode_changes);
  fclose(f);
}
#endif
