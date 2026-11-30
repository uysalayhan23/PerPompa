/* Disposable read-only AVR reachability witness. The S49 "first" mode-byte
 * transition is insufficient to classify ALL later transitions. */
#ifndef PERPOMPA_SOFT50_EPOCH_REACH_H
#define PERPOMPA_SOFT50_EPOCH_REACH_H
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
typedef struct {
  unsigned startup_changes,other_changes,after_edit_changes;
  unsigned guard_after_edit,guard_after_edit_mismatch,guard_in_menu;
  unsigned first_other_pre_pc,first_other_post_pc,first_other_cycles;
  unsigned first_other_i_pre,first_other_i_post;
  unsigned first_other_menu,first_other_seen,first_other_in_menu;
  unsigned first_other_edit_seen;
  unsigned first_edit_store_pre_pc,first_edit_store_post_pc,first_edit_store_cycles;
  unsigned first_edit_store_i_pre,first_edit_store_i_post;
  unsigned after_edit_steps,first_edit_menu,first_edit_action;
  uint64_t first_edit_cycle,last_guard_cycle,first_guard_edit_cycle;
  uint64_t last_cycle;
  unsigned last_pc,last_menu,last_seen;
  uint32_t before_pc;
  uint64_t before_cycle;
  uint8_t before_mode,before_i;
  unsigned op800_in,op800_cli,op800_out,op800_restored,op800_bad;
  unsigned op800_phase,op800_prior_i,op800_mask_cycles;
  unsigned op800_pre_i_one,op800_end_i_one;
  uint64_t op800_begin,op800_mask_begin,op800_out_before,op800_mask_end;
  unsigned callback_multi_step,callback_exit_entry_same_run;
  unsigned callback_entries_before,callback_exits_before;
  unsigned tail_grace_seen,tail_grace_restored,tail_grace_bad,tail_grace_base_out;
  unsigned tail_grace_base_restored,tail_grace_prior_i;
  uint64_t tail_grace_from,tail_grace_until,tail_grace_atomic_begin;
} S50;
static void s50_before(S50 *s,S49 *p,S47 *w,avr_t *a,int edit_seen,
                       uint8_t in_menu,uint8_t in_action) {
  s->before_pc=a->pc;s->before_cycle=a->cycle;
  s->before_mode=a->data[p->mode_addr];s->before_i=a->sreg[S_I];
  s->callback_entries_before=w->vector_entries;
  s->callback_exits_before=w->vector_exits;
  if(a->pc==w->entry_pc[1]){
    if(s->op800_phase)s->op800_bad++;
    s->op800_phase=1;s->op800_prior_i=a->sreg[S_I];
    if(s->op800_prior_i)s->op800_pre_i_one++;
    s->op800_begin=a->cycle;s->op800_in++;
  }else if(a->pc==w->entry_pc[1]+2u){
    if(s->op800_phase!=1u)s->op800_bad++;
    s->op800_phase=2;s->op800_cli++;
  }else if(a->pc==w->entry_pc[1]+28u){
    if(s->op800_phase!=2u||a->sreg[S_I]!=0u||
       a->cycle<=s->op800_begin)s->op800_bad++;
    if(!s47_out_sreg((uint16_t)a->flash[a->pc]|
       ((uint16_t)a->flash[a->pc+1]<<8)))s->op800_bad++;
    s->op800_phase=3;s->op800_out_before=a->cycle;s->op800_out++;
  }
  if(edit_seen){
    s->after_edit_steps++;
    if(!s->first_edit_cycle){s->first_edit_cycle=a->cycle;
      s->first_edit_menu=in_menu;s->first_edit_action=in_action;}
  }
  if(a->pc==w->entry_pc[1]-24u){
    s->last_guard_cycle=a->cycle;
    if(in_menu)s->guard_in_menu++;
    if(edit_seen){
      if(!s->first_guard_edit_cycle)s->first_guard_edit_cycle=a->cycle;
      s->guard_after_edit++;
      const unsigned m=p->table_addr+10u*20u+4u;
      const uint16_t mode=(uint16_t)a->data[m]|((uint16_t)a->data[m+1u]<<8);
      if(mode!=s->before_mode)s->guard_after_edit_mismatch++;
    }
  }
}
static void s50_after(S50 *s,S49 *p,S47 *w,avr_t *a,int edit_seen,
                      uint8_t in_menu) {
  const unsigned entries=w->vector_entries-s->callback_entries_before;
  const unsigned exits=w->vector_exits-s->callback_exits_before;
  if(entries+exits>1u)s->callback_multi_step++;
  if(entries&&exits)s->callback_exit_entry_same_run++;
  if(s->before_pc==w->entry_pc[1]+2u){
    if(a->sreg[S_I]!=0u)s->op800_bad++;
    s->op800_mask_begin=a->cycle;
  }
  if(s->before_pc==w->entry_pc[1]+28u){
    if(s->op800_phase!=3u||a->sreg[S_I]!=s->op800_prior_i||
       a->cycle<=s->op800_out_before||a->cycle<=s->op800_mask_begin)
      s->op800_bad++;
    s->op800_mask_cycles+=(unsigned)(a->cycle-s->op800_mask_begin);
    s->op800_mask_end=a->cycle;
    if(a->sreg[S_I])s->op800_end_i_one++;
    s->op800_restored++;s->op800_phase=0u;
  }
  s->last_cycle=a->cycle;s->last_pc=a->pc;
  const unsigned m=p->table_addr+10u*20u+4u;
  s->last_menu=(unsigned)a->data[m]|((unsigned)a->data[m+1u]<<8);
  s->last_seen=a->data[p->mode_addr];
  if(a->data[p->mode_addr]==s->before_mode)return;
  if(s->before_pc==0x25au){s->startup_changes++;return;}
  s->other_changes++;
  if(edit_seen){
    s->after_edit_changes++;
    if(s->after_edit_changes==1u){
      s->first_edit_store_pre_pc=s->before_pc;
      s->first_edit_store_post_pc=a->pc;
      s->first_edit_store_cycles=(unsigned)(a->cycle-s->before_cycle);
      s->first_edit_store_i_pre=s->before_i;
      s->first_edit_store_i_post=a->sreg[S_I];
    }
  }
  if(s->other_changes==1u){
    s->first_other_pre_pc=s->before_pc;s->first_other_post_pc=a->pc;
    s->first_other_cycles=(unsigned)(a->cycle-s->before_cycle);
    s->first_other_i_pre=s->before_i;s->first_other_i_post=a->sreg[S_I];
    s->first_other_menu=(unsigned)a->data[m]|((unsigned)a->data[m+1u]<<8);
    s->first_other_seen=a->data[p->mode_addr];s->first_other_in_menu=in_menu;
    s->first_other_edit_seen=(unsigned)edit_seen;
  }
}
/* Only for the exact original 100ms reboot terminal boundary. Release the
 * disposable simulator after the already-entered atomic path completes.
 * The original [begin,terminal) window stays right-censored; the new
 * [begin,restored) extension is independent QA evidence. */
static void s50_tail_hold(S50 *s,S47 *w,avr_t *a) {
  if(s->tail_grace_seen)return;
  s->tail_grace_seen=1;s->tail_grace_from=a->cycle;
  s->tail_grace_atomic_begin=w->open_cycle;s->tail_grace_prior_i=w->prior_i;
  s->tail_grace_base_out=w->out[0];
  s->tail_grace_base_restored=w->mask_restored[0];
}
static void s50_tail_release(S50 *s,S47 *w,avr_t *a) {
  if(!s->tail_grace_seen)return;
  s->tail_grace_until=a->cycle;
  if(s->tail_grace_until<=s->tail_grace_from||
     s->tail_grace_until<=s->tail_grace_atomic_begin||
     w->out[0]!=s->tail_grace_base_out+1u||
     w->mask_restored[0]!=s->tail_grace_base_restored+1u||
     a->sreg[S_I]!=s->tail_grace_prior_i)s->tail_grace_bad++;
  else s->tail_grace_restored=1;
}
static void s50_emit(S50 *s,avr_t *a,avr_cycle_count_t start,
                     unsigned event_index,unsigned event_count,
                     uint8_t in_menu,uint8_t in_action,unsigned long twi) {
  const char *log=getenv("PERPOMPA_SOFT50_AUDIT_LOG");if(!log)return;
  FILE *f=fopen(log,"a");if(!f)exit(2);
  fprintf(f,"SOFT50_REACH startup=%u other=%u after_edit=%u guard_edit=%u "
    "guard_edit_mismatch=%u guard_in_menu=%u other_pre_pc=%u other_post_pc=%u "
    "other_cycles=%u other_i_pre=%u other_i_post=%u other_menu=%u "
    "other_seen=%u other_in_menu=%u other_edit_seen=%u "
    "after_edit_steps=%u first_edit_ms=%llu last_guard_ms=%llu "
    "first_guard_edit_ms=%llu terminal_ms=%llu terminal_pc=%u terminal_menu=%u "
    "terminal_seen=%u terminal_in_menu=%u terminal_in_action=%u "
    "events=%u/%u twi=%lu tail_grace=%u/%u/%u "
    "tail_grace_cycles=%llu tail_atomic_cycles=%llu op800=%u/%u/%u/%u bad800=%u\n",
    s->startup_changes,s->other_changes,s->after_edit_changes,s->guard_after_edit,
    s->guard_after_edit_mismatch,s->guard_in_menu,
    s->first_other_pre_pc,s->first_other_post_pc,s->first_other_cycles,
    s->first_other_i_pre,s->first_other_i_post,s->first_other_menu,
    s->first_other_seen,s->first_other_in_menu,s->first_other_edit_seen,
    s->after_edit_steps,
    (unsigned long long)(s->first_edit_cycle?(s->first_edit_cycle-start)*1000u/a->frequency:0),
    (unsigned long long)(s->last_guard_cycle?(s->last_guard_cycle-start)*1000u/a->frequency:0),
    (unsigned long long)(s->first_guard_edit_cycle?(s->first_guard_edit_cycle-start)*1000u/a->frequency:0),
    (unsigned long long)((s->last_cycle-start)*1000u/a->frequency),
    s->last_pc,s->last_menu,s->last_seen,in_menu,in_action,event_index,event_count,twi,
    s->tail_grace_seen,s->tail_grace_restored,s->tail_grace_bad,
    (unsigned long long)(s->tail_grace_seen?s->tail_grace_until-s->tail_grace_from:0),
    (unsigned long long)(s->tail_grace_seen?s->tail_grace_until-s->tail_grace_atomic_begin:0),
    s->op800_in,s->op800_cli,s->op800_out,s->op800_restored,s->op800_bad);
  fclose(f);
}
/* The historical SOFT47/SOFT49 gate writes at avr_terminate(). Its operator
 * path returns before that call. Report this exact operator return separately,
 * never changing the historical fixture or calling avr_terminate ourselves. */
static void s50_operator_emit(S50 *s,S49 *p,S47 *w,avr_t *a,
  avr_cycle_count_t start,const char *scenario,unsigned events,unsigned total,
  unsigned mode_changed,unsigned save_seen,unsigned d5_low,unsigned d5_high,
  uint8_t in_menu,uint8_t in_action,unsigned long twi) {
  const char *log=getenv("PERPOMPA_SOFT50_OPERATOR_AUDIT_LOG");if(!log)return;
  FILE *f=fopen(log,"a");if(!f)exit(2);
  fprintf(f,"SOFT50_OPERATOR scenario=%s hz=%u events=%u/%u changed=%u saved=%u "
   "d5=%u/%u step=%u mismatch=%u guard=%u guard_mismatch=%u "
   "guard_edit=%u guard_edit_mismatch=%u after_edit_steps=%u "
   "edit_ctx=%u/%u mode_transitions=%u after_edit_transitions=%u "
   "store_pc=%u/%u store_span=%u store_i=%u/%u "
   "first_edit_ms=%llu last_guard_ms=%llu first_guard_edit_ms=%llu "
   "terminal_ms=%llu pc=%u menu=%u mode_seen=%u in_menu=%u in_action=%u "
   "atomic336=%u/%u/%u/%u atomic800=%u/%u/%u/%u "
   "opcode800=%u/%u/%u/%u op_bad=%u op_mask_cycles=%u op_incomplete=%u "
   "op_pc=%u/%u/%u op_cycles=%llu/%llu/%llu/%llu "
   "op_i_ones=%u/%u multi_callback_step=%u exit_entry_same_run=%u "
   "irq=%u/%u any=%u same=%u active336=%u "
   "twi=%lu\n",
   scenario,(unsigned)a->frequency,events,total,mode_changed,save_seen,
   d5_low,d5_high,w->step,p->mismatch,p->guard_pc,p->guard_mismatch,
   s->guard_after_edit,s->guard_after_edit_mismatch,s->after_edit_steps,
   s->first_edit_menu,s->first_edit_action,s->other_changes,s->after_edit_changes,
   s->first_edit_store_pre_pc,s->first_edit_store_post_pc,s->first_edit_store_cycles,
   s->first_edit_store_i_pre,s->first_edit_store_i_post,
   (unsigned long long)(s->first_edit_cycle?(s->first_edit_cycle-start)*1000u/a->frequency:0),
   (unsigned long long)(s->last_guard_cycle?(s->last_guard_cycle-start)*1000u/a->frequency:0),
   (unsigned long long)(s->first_guard_edit_cycle?(s->first_guard_edit_cycle-start)*1000u/a->frequency:0),
   (unsigned long long)((a->cycle-start)*1000u/a->frequency),a->pc,s->last_menu,s->last_seen,
   in_menu,in_action,w->hits[0],w->cli[0],w->out[0],w->mask_restored[0],
   w->hits[1],w->cli[1],w->out[1],w->mask_restored[1],
   s->op800_in,s->op800_cli,s->op800_out,s->op800_restored,
   s->op800_bad,s->op800_mask_cycles,s->op800_phase,
   w->entry_pc[1],w->entry_pc[1]+2u,w->entry_pc[1]+28u,
   (unsigned long long)s->op800_begin,(unsigned long long)s->op800_mask_begin,
   (unsigned long long)s->op800_out_before,(unsigned long long)s->op800_mask_end,
   s->op800_pre_i_one,s->op800_end_i_one,
   s->callback_multi_step,s->callback_exit_entry_same_run,
   w->vector_entries,w->vector_exits,w->any_events,w->same_step,
   (w->have_active&&w->active==0u)?1u:0u,twi);
  fclose(f);
}
#endif
