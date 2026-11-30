/* SOFT-43: pin-checked simavr UART_IRQ_INPUT ring capacity differential.
 * DECLARE_FIFO(...,64) reserves one sentinel, capacity 63; DOR is
 * synthesized on the 64th byte. NOT the ATmega328P 2 RXB + shift model. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include "sim_avr.h"
#include "avr_uart.h"

int main(int argc,char **argv) {
  if(argc!=3)return 2;
  const unsigned count=(unsigned)atoi(argv[1]);
  const unsigned hz=(unsigned)atoi(argv[2]);
  if((hz!=8000000u&&hz!=16000000u)||
     (count!=2u&&count!=3u&&count!=4u&&
      count!=63u&&count!=64u&&count!=65u))return 2;
  avr_t *avr=avr_make_mcu_by_name("atmega328p");
  if(!avr)return 2;
  avr->frequency=hz;
  if(avr_init(avr)<0)return 2;
  avr->data[0xc1u]|=0x10u; /* RXEN0 */
  avr_irq_t *input=avr_io_getirq(avr,AVR_IOCTL_UART_GETIRQ('0'),
    UART_IRQ_INPUT);
  if(!input)return 2;
  for(unsigned k=0;k<count;k++)
    avr_raise_irq(input,(uint32_t)('a'+k%26));
  const int dor=!!(avr->data[0xc0u]&0x08u);
  const int expected=count>=(getenv("PERPOMPA_SOFT43_BAD_FIFO_65TH")?
    65u:64u);
  if(dor!=expected) {
    fprintf(stderr,"SOFT43_SIMAVR_FIFO_DOR_THRESHOLD_RED count=%u dor=%d\n",
      count,dor);
    return 2;
  }
  printf("SOFT43_SIMAVR_FIFO_DOR=PASS AVR_HZ=%u BYTE_IRQ_COUNT=%u "
    "DOR=%d CAPACITY_USABLE=63 REAL_2_RXB_SHIFT_NOT_SIMULATED "
    "RELEASE_BLOCKED\n",hz,count,dor);
  avr_terminate(avr);
  return 0;
}
