/* SOFT-06: bounded AVR instruction-level SP/ISR observation via simavr.
 * Uses an unmodified AVR binary image; no firmware instrumentation or upload.
 * Not a worst-case/all-path, real-time, EEPROM power-cut or hardware proof.
 */
#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "sim_avr.h"
#include "sim_io.h"
#include "avr_uart.h"

typedef struct {
    unsigned long high_writes;
    unsigned long interim_skipped;
    unsigned long pairs_completed;
    unsigned interim_count;
    unsigned pending;
} SpSampler;

static int out_sp_register(uint16_t instr) {
    if ((instr & 0xF800u) != 0xB800u) return -1;
    unsigned addr = ((instr >> 5) & 0x30u) | (instr & 0x0fu);
    return addr == 0x3du || addr == 0x3eu ? (int)addr : -1;
}

/* 0 = incomplete SPH/SPL transaction, 1 = completed SP is safe to sample,
 * -1 = unexpected write sequence. Sampling between SPH and SPL gave the
 * demonstrably false 0x071c minimum in the initial diagnostic attempt.
 */
static int sp_sample_ready(SpSampler *sampler, uint16_t instr) {
    int reg = out_sp_register(instr);
    if (reg == 0x3e) {
        if (sampler->pending) return -1;
        sampler->pending = 1;
        sampler->interim_count = 0;
        sampler->high_writes++;
        return 0;
    }
    if (!sampler->pending) return 1;
    if (reg == 0x3d) {
        sampler->pending = 0;
        sampler->pairs_completed++;
        return 1;
    }
    sampler->interim_skipped++;
    return ++sampler->interim_count <= 4 ? 0 : -1;
}

static int classifier_self_test(void) {
    SpSampler sampler = {0};
    const uint16_t sequence[] = {0xbfde, 0xbe0f, 0xbfcd, 0x93ff};
    const int expected[] = {0, 0, 1, 1};
    for (unsigned i = 0; i < 4; i++) {
        if (sp_sample_ready(&sampler, sequence[i]) != expected[i]) return 2;
    }
    if (sampler.pending || sampler.high_writes != 1 || sampler.pairs_completed != 1 ||
        sampler.interim_skipped != 1) return 2;
    /* Intentional negative: an incomplete high/SREG sequence must remain
     * pending and cannot be reported as a coherent stack measurement. */
    SpSampler incomplete = {0};
    if (sp_sample_ready(&incomplete, 0xbfde) != 0 ||
        sp_sample_ready(&incomplete, 0xbe0f) != 0 || !incomplete.pending) return 2;
    /* Intentional negative: another high write before low is invalid. */
    if (sp_sample_ready(&incomplete, 0xbfde) != -1) return 2;
    puts("SP_SAMPLER_CLASSIFIER=PASS; NEGATIVE_INCOMPLETE_PAIR=CAUGHT; NEGATIVE_DOUBLE_SPH=CAUGHT");
    return 0;
}

static unsigned long read_number(const char *arg, unsigned long maximum) {
    char *end = NULL;
    errno = 0;
    unsigned long n = strtoul(arg, &end, 0);
    if (errno || !end || *end || end == arg || n > maximum) {
        fprintf(stderr, "SOFT06_PROBE=FAIL INVALID_ARGUMENT %s\n", arg);
        exit(2);
    }
    return n;
}

static uint16_t read_u16(const avr_t *avr, uint16_t address) {
    return (uint16_t)avr->data[address] | ((uint16_t)avr->data[address + 1] << 8);
}

int main(int argc, char **argv) {
    if (argc == 2 && !strcmp(argv[1], "--self-test")) return classifier_self_test();
    if (argc != 11) {
        fputs("USAGE: probe image.bin freq instruction_limit ISR13 ISR16 ISR18 ISR19 ISR24 brkval_addr bss_end\n", stderr);
        return 2;
    }
    if (classifier_self_test()) return 2;
    unsigned long clock = read_number(argv[2], 16000000u);
    unsigned long limit = read_number(argv[3], 10000000u);
    if ((clock != 16000000u && clock != 8000000u) || limit < 300000u) return 2;
    uint32_t vector_pc[5];
    for (unsigned i = 0; i < 5; i++) vector_pc[i] = (uint32_t)read_number(argv[4+i], 32767u);
    uint16_t brkval_address = (uint16_t)read_number(argv[9], 2047u);
    uint16_t bss_end = (uint16_t)read_number(argv[10], 2047u);
    if (brkval_address < 0x0100 || bss_end < 0x0100 || brkval_address+1 >= bss_end) return 2;

    FILE *input = fopen(argv[1], "rb");
    if (!input || fseek(input, 0, SEEK_END)) { perror("firmware_image"); return 2; }
    long length = ftell(input);
    if (length < 20000 || length > 30720 || fseek(input, 0, SEEK_SET)) return 2;
    uint8_t *image = malloc((size_t)length);
    if (!image || fread(image, 1, (size_t)length, input) != (size_t)length) return 2;
    fclose(input);

    avr_t *avr = avr_make_mcu_by_name("atmega328p");
    if (!avr) { fputs("SOFT06_PROBE=FAIL MCU_UNAVAILABLE\n",stderr); return 2; }
    avr->frequency = (uint32_t)clock;
    if (avr_init(avr) < 0 || avr->ramend != 0x08ffu) return 2;
    avr_loadcode(avr, image, (uint32_t)length, 0);
    free(image);

    avr_irq_t *uart_input = avr_io_getirq(avr, AVR_IOCTL_UART_GETIRQ('0'), UART_IRQ_INPUT);
    if (!uart_input) return 2;
    const uint16_t initial_sp = read_u16(avr, 0x005d);
    unsigned long observed[5] = {0}, injected = 0, invalid_sp = 0, collision = 0;
    uint16_t lowest_sp = UINT16_MAX, highest_brkval = 0, min_heap_gap = UINT16_MAX;
    uint32_t lowest_pc = 0;
    avr_cycle_count_t lowest_cycle = 0;
    SpSampler sampler = {0};
    unsigned long step = 0;

    for (; step < limit && avr->state == cpu_Running; step++) {
        /* Harmless delimiter bytes; no START frame or motor operation is sent. */
        if (step >= 100000u && (step - 100000u) % 10000u == 0 && injected < 20) {
            avr_raise_irq(uart_input, (uint32_t)'\n');
            injected++;
        }
        uint32_t pc_before = avr->pc;
        if (pc_before+1 >= (uint32_t)length) { fputs("PC_OUT_OF_CODE\n",stderr); return 2; }
        uint16_t instruction = (uint16_t)avr->flash[pc_before] | ((uint16_t)avr->flash[pc_before+1] << 8);
        /* Force the simavr execution fast-path to stop after this instruction.
         * Timers/interrupts may then fire before the next observation. */
        avr->run_cycle_count = 0;
        avr_run(avr);
        for (unsigned i = 0; i < 5; i++) if (avr->pc == vector_pc[i]) observed[i]++;

        int ready = sp_sample_ready(&sampler, instruction);
        if (ready < 0) { fputs("SP_PAIR_SEQUENCE_INVALID\n",stderr); return 2; }
        if (!ready) continue;
        uint16_t sp = read_u16(avr, 0x005d);
        if (sp > avr->ramend) { invalid_sp++; continue; }
        if (sp < lowest_sp) { lowest_sp = sp; lowest_pc = avr->pc; lowest_cycle = avr->cycle; }
        uint16_t brkval = read_u16(avr, brkval_address);
        if (brkval > highest_brkval) highest_brkval = brkval;
        uint16_t heap_top = brkval > bss_end ? brkval : bss_end;
        if (sp < heap_top) collision++;
        else if (sp - heap_top < min_heap_gap) min_heap_gap = sp - heap_top;
    }
    printf("SOFT06_RESULT clock=%lu instructions=%lu cycles=%llu cpu_state=%d initial_sp=0x%04x min_completed_sp=0x%04x min_pc=0x%05x min_cycle=%llu min_sim_heap_gap=%u highest_brkval=0x%04x high_writes=%lu interim_skipped=%lu completed_pairs=%lu pending_pair=%u invalid_sp=%lu heap_collision=%lu injected_uart=%lu timer1=%lu timer0=%lu uart_rx=%lu uart_udre=%lu twi=%lu\n",
        clock, step, (unsigned long long)avr->cycle, avr->state, initial_sp, lowest_sp,
        lowest_pc, (unsigned long long)lowest_cycle, min_heap_gap, highest_brkval,
        sampler.high_writes, sampler.interim_skipped, sampler.pairs_completed,
        sampler.pending, invalid_sp, collision, injected,
        observed[0], observed[1], observed[2], observed[3], observed[4]);
    avr_terminate(avr);
    if (step != limit || sampler.pending || invalid_sp || collision || injected != 20 ||
        lowest_sp == UINT16_MAX || observed[0] == 0 || observed[1] == 0 ||
        observed[2] != 20 || observed[4] == 0) {
        fputs("SOFT06_PROBE=FAIL_BOUNDED_SCENARIO\n",stderr);
        return 2;
    }
    puts("BOUNDED_SIM_SCENARIO=PASS; ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED");
    return 0;
}
