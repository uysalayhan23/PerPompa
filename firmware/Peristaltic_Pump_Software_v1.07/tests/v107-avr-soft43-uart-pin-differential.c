/* SOFT-43 QA only: pinned simavr 8N1 does NOT decode electrical PD0 RXD.
 * Compare an actual GPIO 10-bit 9600 8N1 wave with UART_IRQ_INPUT byte FIFO.
 * This is synthetic AVR/peripheral evidence, NEVER a physical UART PASS.
 * Does not link to or modify PerPompa production firmware. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "sim_avr.h"
#include "avr_ioport.h"
#include "avr_uart.h"

#define UCSR0A_ADDR 0xc0u
#define UCSR0B_ADDR 0xc1u
#define RXC0_MASK 0x80u
#define FE0_MASK 0x10u
#define UPE0_MASK 0x04u
#define DOR0_MASK 0x08u

static void require_run_to(avr_t *a, uint64_t target) {
  unsigned count = 0;
  while(a->cycle < target) {
    avr_run(a);
    if(++count > 100000u) {
      fputs("SOFT43_AVR_STALLED_RED\n",stderr);
      exit(2);
    }
  }
}

int main(int argc,char **argv) {
  if(argc != 4) return 2;
  const int phase=atoi(argv[1]),stop_low=atoi(argv[2]);
  const int hz=atoi(argv[3]);
  if(phase < -1||phase > 1||stop_low < 0||stop_low > 1||
     (hz != 8000000&&hz != 16000000)) return 2;
  avr_t *avr=avr_make_mcu_by_name("atmega328p");
  if(!avr)return 2;
  avr->frequency=(uint32_t)hz;
  if(avr_init(avr)<0)return 2;
  memset(avr->flash,0,avr->flashend+1);
  /* Three NOPs, then RJMP -4: bounded synthetic instruction loop. A
   * flash-sized all-NOP fixture would erroneously run beyond the end. */
  avr->flash[6]=0xfcu;
  avr->flash[7]=0xcfu;
  avr->data[UCSR0B_ADDR] |= (1u<<4); /* RXEN0 */
  avr_irq_t *pd0=avr_io_getirq(avr,AVR_IOCTL_IOPORT_GETIRQ('D'),0);
  avr_irq_t *uart=avr_io_getirq(avr,AVR_IOCTL_UART_GETIRQ('0'),UART_IRQ_INPUT);
  if(!pd0||!uart)return 2;
  const uint8_t value='x';
  const uint64_t bit_cycles=hz==8000000?832u:1664u;
  const uint64_t start=(uint64_t)(32+phase);
  uint64_t max_edge_quantization=0;
  avr_raise_irq(pd0,1);
  for(unsigned bit=0;bit<10;bit++) {
    const uint64_t expected=start+bit*bit_cycles;
    require_run_to(avr,expected);
    const uint64_t quantization=avr->cycle-expected;
    if(quantization>max_edge_quantization)max_edge_quantization=quantization;
    if((bit==0&&quantization!=0)||quantization>1) {
      fputs("SOFT43_GPIO_EDGE_PHASE_RED\n",stderr);return 2;
    }
    const int level=bit==0?0:(bit==9?!stop_low:
      ((value>>(bit-1))&1));
    avr_raise_irq(pd0,(uint32_t)level);
  }
  require_run_to(avr,start+bit_cycles*11);
  uint8_t after_pin=avr->data[UCSR0A_ADDR];
  if(getenv("PERPOMPA_SOFT43_BAD_PIN_ORACLE"))after_pin|=RXC0_MASK;
  if(after_pin&RXC0_MASK) {
    fputs("SOFT43_PD0_RXC_UNEXPECTED_RED\n",stderr);
    return 2;
  }
  /* FE is a synthetic SIDE-BAND flag on a byte injector, not a STOP-low
   * decision computed from the PD0 waveform above. */
  avr_raise_irq(uart,(uint32_t)value|(stop_low?UART_INPUT_FE:0u));
  require_run_to(avr,start+bit_cycles*13);
  uint8_t after_byte=avr->data[UCSR0A_ADDR];
  if(getenv("PERPOMPA_SOFT43_BAD_BYTE_ORACLE"))after_byte&=(uint8_t)~RXC0_MASK;
  if(!(after_byte&RXC0_MASK)||(after_byte&DOR0_MASK)) {
    fputs("SOFT43_UART_BYTE_RXC_MISSING_RED\n",stderr);
    return 2;
  }
  const unsigned io_index=AVR_DATA_TO_IO(UCSR0A_ADDR);
  if(!avr->io[io_index].r.c) {
    fputs("SOFT43_NO_UART_STATUS_CALLBACK_RED\n",stderr);return 2;
  }
  /* The simavr register read callback produces status flags; the direct
   * backing RAM copy is NOT sufficient evidence for FE/DOR/UPE. */
  const uint8_t status=avr->io[io_index].r.c(avr,UCSR0A_ADDR,
    avr->io[io_index].r.param);
  if(!!(status&FE0_MASK)!=!!stop_low||(status&UPE0_MASK)) {
    fputs("SOFT43_SYNTHETIC_FE_MARKER_RED\n",stderr);return 2;
  }
  printf("SOFT43_PINLEVEL_INPUT_DIFF=PASS AVR_HZ=%d PD0_FRAME=%u "
    "PHASE_CYCLES=%d STOP_LOW=%d MAX_EDGE_QUANTIZATION_CYCLES=%llu "
    "RXC_AFTER_PD0=0 RXC_AFTER_UART_BYTE=1 "
    "FE_SYNTHETIC_BYTE_MARKER=%d UPE=0 DOR=0 "
    "NO_PHYSICAL_RXD_SAMPLING DOR_FE_UPE_NOT_PHYSICAL RELEASE_BLOCKED\n",
    hz,value,phase,stop_low,
    (unsigned long long)max_edge_quantization,stop_low);
  avr_terminate(avr);
  return 0;
}
