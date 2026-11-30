/* SOFT-56 disposable QA overlay. Included in a COPY of the SHA-pinned
 * SOFT-34 probe, never in firmware or the historical probe itself.
 * The stock archive has no inline I-write hooks: compare only the external
 * witness with the instrumented archive, never its internal hook counters.
 */
#ifndef PERPOMPA_SOFT56_INLINE_FIRMWARE_H
#define PERPOMPA_SOFT56_INLINE_FIRMWARE_H
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include "sim_avr.h"

static uint64_t soft56_witness = UINT64_C(14695981039346656037);
static uint64_t soft56_steps, soft56_i_writes, soft56_i_flips;
static uint64_t soft56_in_step_flips, soft56_total_in_step_flips;
static uint64_t soft56_same_step_transients;
static uint64_t soft56_before_cycle;
static uint8_t soft56_before_i;
static unsigned soft56_in_step;
static unsigned soft56_armed;
static uint64_t soft56_irq_any, soft56_irq_vector, soft56_irq_bad;
static uint64_t soft56_irq_end, soft56_irq_begin, soft56_irq_inside;
static uint64_t soft56_irq_digest = UINT64_C(14695981039346656037);
static unsigned soft56_irq_pending,soft56_irq_kind,soft56_irq_vector_id;
static unsigned soft56_irq_pc,soft56_irq_i;
static uint64_t soft56_irq_cycle;
static unsigned soft56_step_events;
static struct { unsigned kind; uint64_t cycle; } soft56_events[4];
typedef struct { avr_t *avr; unsigned vector; } Soft56Vector;
static Soft56Vector soft56_vectors[26];

static void soft56_irq_mix(uint64_t x) {
    soft56_irq_digest ^= x;
    soft56_irq_digest *= UINT64_C(1099511628211);
}
static void soft56_vector_cb(struct avr_irq_t *irq,uint32_t value,void *arg) {
    (void)irq;
    Soft56Vector *v = (Soft56Vector *)arg;
    avr_t *avr = v->avr;
    soft56_irq_vector++;
    if (value>1u || soft56_irq_pending || !soft56_in_step || soft56_step_events>=4u)
        soft56_irq_bad++;
    if (value && avr->pc != v->vector*avr->vector_size) soft56_irq_bad++;
    if (avr->sreg[S_I] != (value?0u:1u)) soft56_irq_bad++;
    if (soft56_step_events<4u) {
        soft56_events[soft56_step_events].kind=value?1u:0u;
        soft56_events[soft56_step_events].cycle=avr->cycle;
        soft56_step_events++;
    }
    soft56_irq_pending=1;
    soft56_irq_kind=value;
    soft56_irq_vector_id=v->vector;
    soft56_irq_pc=avr->pc;
    soft56_irq_i=avr->sreg[S_I];
    soft56_irq_cycle=avr->cycle;
    soft56_irq_mix(v->vector);
    soft56_irq_mix(value);
    soft56_irq_mix(avr->pc);
    soft56_irq_mix(avr->cycle);
    soft56_irq_mix(avr->sreg[S_I]);
}
static void soft56_any_cb(struct avr_irq_t *irq,uint32_t value,void *arg) {
    (void)irq;
    avr_t *avr = (avr_t *)arg;
    soft56_irq_any++;
    if (!soft56_irq_pending || value!=(soft56_irq_kind?soft56_irq_vector_id:0u) ||
        avr->pc!=soft56_irq_pc || avr->cycle!=soft56_irq_cycle ||
        avr->sreg[S_I]!=soft56_irq_i) soft56_irq_bad++;
    if (soft56_irq_kind && (!value || avr->pc!=value*avr->vector_size))
        soft56_irq_bad++;
    if (!soft56_irq_kind && value) soft56_irq_bad++;
    soft56_irq_pending=0;
}
static void soft56_register_irq(avr_t *avr) {
    avr_irq_t *all=avr_get_interrupt_irq(avr,AVR_INT_ANY);
    if (!all || avr->interrupts.vector_count>26u) _Exit(2);
    avr_irq_register_notify(all+AVR_INT_IRQ_RUNNING,soft56_any_cb,avr);
    for(unsigned k=0;k<avr->interrupts.vector_count;k++) {
        avr_int_vector_t *v=avr->interrupts.vector[k];
        if(!v)continue;
        if(v->vector>=26u) _Exit(2);
        soft56_vectors[v->vector]=(Soft56Vector){avr,v->vector};
        avr_irq_t *one=avr_get_interrupt_irq(avr,v->vector);
        if(one)avr_irq_register_notify(one+AVR_INT_IRQ_RUNNING,
            soft56_vector_cb,&soft56_vectors[v->vector]);
    }
}

static void soft56_mix(uint64_t value) {
    soft56_witness ^= value;
    soft56_witness *= UINT64_C(1099511628211);
}
static void soft56_finished(void) {
    const char *filename = getenv("PERPOMPA_SOFT56_WITNESS");
    if (!filename || !soft56_armed) return;
    FILE *out = fopen(filename, "a");
    if (!out) { perror("SOFT56_WITNESS_OPEN_RED"); _Exit(2); }
    fprintf(out, "SOFT56_WITNESS steps=%" PRIu64 " digest=%016" PRIx64
        " i_writes=%" PRIu64 " i_flips=%" PRIu64
        " in_step_flips=%" PRIu64 " transient=%" PRIu64
        " irq_any=%" PRIu64 " irq_vector=%" PRIu64 " irq_bad=%" PRIu64
        " irq_digest=%016" PRIx64 " irq_end=%" PRIu64
        " irq_begin=%" PRIu64 " irq_inside=%" PRIu64 "\n",
        soft56_steps, soft56_witness, soft56_i_writes,
        soft56_i_flips, soft56_total_in_step_flips,
        soft56_same_step_transients,soft56_irq_any,soft56_irq_vector,
        soft56_irq_bad,soft56_irq_digest,soft56_irq_end,soft56_irq_begin,
        soft56_irq_inside);
    if (fclose(out)) { perror("SOFT56_WITNESS_CLOSE_RED"); _Exit(2); }
}
static void soft56_before_run(avr_t *avr) {
    if (!soft56_armed) {
        soft56_armed = 1;
        if (atexit(soft56_finished)) _Exit(2);
    }
    soft56_in_step = 1;
    soft56_in_step_flips = 0;
    soft56_step_events = 0;
    soft56_before_cycle = avr->cycle;
    soft56_before_i = avr->sreg[S_I];
    soft56_mix(avr->pc);
    soft56_mix(avr->cycle);
    soft56_mix(avr->sreg[S_I]);
    soft56_mix(avr->data[0x2b]); /* D5/STEP observed GPIO */
    soft56_mix(avr->data[0xc0]); /* UART status */
    soft56_mix(avr->data[0xbc]); /* TWI status */
}
static void soft56_after_run(avr_t *avr) {
    soft56_in_step = 0;
    soft56_steps++;
    if(soft56_irq_pending)soft56_irq_bad++;
    for(unsigned k=0;k<soft56_step_events;k++) {
        const unsigned kind=soft56_events[k].kind;
        const uint64_t cycle=soft56_events[k].cycle;
        if(cycle<soft56_before_cycle || cycle>avr->cycle) soft56_irq_bad++;
        if(kind && cycle==avr->cycle)soft56_irq_end++;
        else if(!kind && cycle==soft56_before_cycle)soft56_irq_begin++;
        else soft56_irq_inside++;
    }
    soft56_mix(avr->pc);
    soft56_mix(avr->cycle);
    soft56_mix(avr->sreg[S_I]);
    soft56_mix(avr->data[0x2b]);
    soft56_mix(avr->data[0xc0]);
    soft56_mix(avr->data[0xbc]);
    if (soft56_in_step_flips >= 2 && soft56_before_i == avr->sreg[S_I])
        soft56_same_step_transients++;
    /* Nothing about the absence of a callback proves the absence of an
     * unobserved write inside an uninstrumented function. */
}
/* The alternate archive's patched inline avr_sreg_set calls this function.
 * The stock archive never calls it; both binaries link the same C probe. */
void perpompa_s55_sreg_hook(avr_t *avr, uint8_t before, uint8_t after) {
    (void)avr;
    soft56_i_writes++;
    if (before != after) {
        soft56_i_flips++;
        if (soft56_in_step) {
            soft56_in_step_flips++;
            soft56_total_in_step_flips++;
        }
    }
}
#endif
