/* SOFT-10/11/12: bounded real-AVR-image STOP/Dose/permit + encoder probe.
 * Virtual I2C ACK, synthetic authorized EEPROM, GPIO/UART inputs ONLY.
 * No physical motor, EEPROM write-time, SREG-all-path or stop-latency proof.
 */
#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "sim_avr.h"
#include "sim_io.h"
#include "avr_uart.h"
#include "avr_twi.h"
#include "avr_eeprom.h"
#include "avr_ioport.h"

typedef struct {avr_irq_t *input;uint8_t latch;unsigned long ack;} Lcd;
static void lcd_hook(struct avr_irq_t *irq,uint32_t data,void *opaque) {
  (void)irq;
  Lcd *dev=opaque;
  avr_twi_msg_irq_t msg;msg.u.v=data;
  unsigned f=msg.u.twi.msg,addr=msg.u.twi.addr;
  if((addr>>1)!=0x27)return;
  if(f&TWI_COND_START) {
    avr_raise_irq(dev->input,avr_twi_irq_msg(TWI_COND_ACK,addr,1));dev->ack++;
  } else if(f&TWI_COND_WRITE) {
    dev->latch=msg.u.twi.data;
    avr_raise_irq(dev->input,avr_twi_irq_msg(TWI_COND_ACK,addr,1));dev->ack++;
  } else if(f&TWI_COND_READ) {
    avr_raise_irq(dev->input,avr_twi_irq_msg(TWI_COND_READ|TWI_COND_ACK,addr,dev->latch));
    dev->ack++;
  }
}

static unsigned long read_num(const char *s,unsigned long max) {
  char *end=NULL;errno=0;unsigned long n=strtoul(s,&end,0);
  if(errno||!end||end==s||*end||n>max){fprintf(stderr,"INVALID_ARG %s\n",s);exit(2);}return n;
}
static uint16_t word(const avr_t *a,uint16_t addr) {
  return (uint16_t)a->data[addr] | ((uint16_t)a->data[addr+1]<<8);
}

enum {ENC_A=0,ENC_B,ENC_BTN,REMOTE,UART};
typedef struct {int ms;uint8_t kind,value;} Event;
static Event events[110];static int event_count;
static void add(int ms,int kind,int val) {
  if(event_count>=110){fputs("EVENT_OVERFLOW\n",stderr);exit(2);}
  events[event_count++]=(Event){ms,(uint8_t)kind,(uint8_t)val};
}
static int compare_events(const void *a,const void *b) {
  const Event *x=a,*y=b;return (x->ms>y->ms)-(x->ms<y->ms);
}
static void button(int from) {add(from,ENC_BTN,0);add(from+100,ENC_BTN,1);}
static void navigate(int start,int notches) {
  int a=1,b=1;
  for(int k=0;k<notches*4;k++) {
    const int phase=(k%4+1)%4;
    a=(phase==0||phase==1)?1:0;
    b=(phase==0||phase==3)?1:0;
    add(start+k*8,ENC_A,a);add(start+k*8,ENC_B,b);
  }
}
static uint16_t crc(const char *s) {
  uint16_t v=0xffff;
  for(;*s;s++) {
    v^=(uint16_t)(uint8_t)*s<<8;
    for(int b=0;b<8;b++)v=(v&0x8000)?(uint16_t)((v<<1)^0x1021):(uint16_t)(v<<1);
  }
  return v;
}
static void serial_pump(int ms) {
  const char *payload="@2|p|1000|0";char frame[40];
  snprintf(frame,sizeof(frame),"%s|%04X\n",payload,crc(payload));
  for(int i=0;frame[i];i++)add(ms+i*3,UART,(uint8_t)frame[i]);
}

int main(int argc,char **argv) {
  if(argc!=12) {fputs("USAGE: probe image.bin fcpu seed.eep lcd menu action remote_started usb_start rng mode phase\n",stderr);return 2;}
  unsigned long fcpu=read_num(argv[2],16000000);
  if(fcpu!=8000000&&fcpu!=16000000)return 2;
  const uint16_t lcd_addr=(uint16_t)read_num(argv[4],2047);
  const uint16_t menu_addr=(uint16_t)read_num(argv[5],2047);
  const uint16_t action_addr=(uint16_t)read_num(argv[6],2047);
  const uint16_t remote_addr=(uint16_t)read_num(argv[7],2047);
  const uint16_t usb_addr=(uint16_t)read_num(argv[8],2047);
  const uint16_t rng_addr=(uint16_t)read_num(argv[9],2047);
  const char *mode=argv[10];const int phase=(int)read_num(argv[11],4);
  const int dose_mode=!strncmp(mode,"dose_",5);
  if(strcmp(mode,"local")&&strcmp(mode,"remote")&&strcmp(mode,"remote_only")&&
     strcmp(mode,"remote_fresh")&&strcmp(mode,"usb")&&
     strcmp(mode,"dose_hold_idle")&&strcmp(mode,"dose_hold_stale")&&
     strcmp(mode,"dose_hold_fresh")&&strcmp(mode,"dose_hold_reclose")&&
     strcmp(mode,"dose_pulse_reclose")&&strcmp(mode,"dose_remote_overlap")&&
     strcmp(mode,"dose_hold_fresh_release")&&strcmp(mode,"dose_hold_inhibit"))return 2;
  FILE *f=fopen(argv[1],"rb");if(!f||fseek(f,0,SEEK_END))return 2;
  long length=ftell(f);if(length<20000||length>30720||fseek(f,0,SEEK_SET))return 2;
  uint8_t *flash=malloc((size_t)length);
  if(!flash||fread(flash,1,(size_t)length,f)!=(size_t)length||fclose(f))return 2;
  avr_t *avr=avr_make_mcu_by_name("atmega328p");if(!avr)return 2;
  avr->frequency=(uint32_t)fcpu;if(avr_init(avr)<0)return 2;
  avr_loadcode(avr,flash,(uint32_t)length,0);free(flash);
  uint8_t before[1024],after[1024];
  f=fopen(argv[3],"rb");if(!f||fread(before,1,1024,f)!=1024||fclose(f))return 2;
  avr_eeprom_desc_t ee={.ee=before,.offset=0,.size=1024};
  if(avr_ioctl(avr,AVR_IOCTL_EEPROM_SET,&ee))return 2;
  Lcd lcd={0};lcd.latch=0xff;
  lcd.input=avr_io_getirq(avr,AVR_IOCTL_TWI_GETIRQ(0),TWI_IRQ_INPUT);
  avr_irq_t *out=avr_io_getirq(avr,AVR_IOCTL_TWI_GETIRQ(0),TWI_IRQ_OUTPUT);
  if(!lcd.input||!out)return 2;
  avr_irq_register_notify(out,lcd_hook,&lcd);
  avr_irq_t *gpio[4]={
    avr_io_getirq(avr,AVR_IOCTL_IOPORT_GETIRQ('D'),4),
    avr_io_getirq(avr,AVR_IOCTL_IOPORT_GETIRQ('D'),3),
    avr_io_getirq(avr,AVR_IOCTL_IOPORT_GETIRQ('D'),2),
    avr_io_getirq(avr,AVR_IOCTL_IOPORT_GETIRQ('D'),5)
  };
  avr_irq_t *uart=avr_io_getirq(avr,AVR_IOCTL_UART_GETIRQ('0'),UART_IRQ_INPUT);
  if(!uart||!gpio[0]||!gpio[1]||!gpio[2]||!gpio[3])return 2;
  avr_raise_irq(gpio[ENC_A],1);avr_raise_irq(gpio[ENC_B],1);
  avr_raise_irq(gpio[ENC_BTN],1);avr_raise_irq(gpio[REMOTE],1);
  /* Keep externally driven D2-D5 levels persistent when firmware toggles D7.
   * simavr's internal pull-up fallback otherwise overwrites a held LOW pin
   * whenever PORTD is rewritten. The external mask models real contact drive. */
  avr_ioport_external_t ext={.name='D',.mask=0x3c,.value=0x3c};
  if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&ext))return 2;
  const int offset=(phase-2)*20;
  int stop_ms;
  if(dose_mode) {
    add(200,REMOTE,0);
    stop_ms=250;
    if(!strcmp(mode,"dose_hold_stale")||!strcmp(mode,"dose_remote_overlap"))
      button(225+phase*2);
    if(!strcmp(mode,"dose_hold_fresh")||!strcmp(mode,"dose_hold_fresh_release"))
      button(900+phase*20);
    if(!strcmp(mode,"dose_hold_fresh_release"))add(1900,REMOTE,1);
    if(!strcmp(mode,"dose_hold_inhibit")) {
      button(1000+phase*20);
      add(1900,REMOTE,1);add(2100,REMOTE,0);
    }
    if(!strcmp(mode,"dose_hold_reclose")||!strcmp(mode,"dose_pulse_reclose")) {
      add(900,REMOTE,1);add(1050+phase*20,REMOTE,0);
    }
    if(!strcmp(mode,"dose_remote_overlap"))add(232+phase*2,REMOTE,1);
  } else if(!strcmp(mode,"local")) {
    button(200);button(1100+offset);stop_ms=1200+offset;
    add(1050,REMOTE,0);add(1060,REMOTE,1); /* rejected 10ms bounce */
  } else if(!strncmp(mode,"remote",6)) {
    add(200,REMOTE,0);
    if(strcmp(mode,"remote_only"))button(1480);
    add(1580+offset,REMOTE,1);stop_ms=1580+offset;
    if(!strcmp(mode,"remote_fresh"))button(2250);
  } else {
    navigate(200,9);button(650);serial_pump(1000);
    button(1700);add(1800+offset,UART,'x');stop_ms=1800+offset;
  }
  qsort(events,(size_t)event_count,sizeof(events[0]),compare_events);
  int next_event=0,old_step=0;
  unsigned long step_rises=0;
  unsigned long at_quiet=0,at_end=0,at_pre_stop=0;
  unsigned long first_action_ms=0,last_action_stop_ms=0,step_rises_at_stop=0;
  unsigned first_stop_remote_latched=0;
  unsigned long first_stop_step_rises=0;
  unsigned long resume_ms=0,step_rises_at_resume=0;
  unsigned resumes=0;
  int had_action=0,was_action=0,started_steps=0;
  int inhibit_injected=0;
  avr_cycle_count_t start=0;unsigned long steps=0;
  for(;steps<110000000u&&avr->state==cpu_Running;steps++) {
    if(!start&&avr->data[lcd_addr]==1)start=avr->cycle;
    if(start) {
      const unsigned long ms=(unsigned long)((avr->cycle-start)*1000u/fcpu);
      while(next_event<event_count && ms>=(unsigned long)events[next_event].ms) {
        const Event *ev=&events[next_event++];
        if(ev->kind==UART)avr_raise_irq(uart,ev->value);
        else {
          const unsigned bit=ev->kind==ENC_A?4:ev->kind==ENC_B?3:
                             ev->kind==ENC_BTN?2:5;
          if(ev->value)ext.value|=1u<<bit;else ext.value&=~(1u<<bit);
          if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&ext))return 2;
          avr_raise_irq(gpio[ev->kind],ev->value);
        }
      }
      if(!strcmp(mode,"dose_hold_inhibit")&&ms>=850&&!inhibit_injected) {
        uint8_t contents[1024];
        avr_eeprom_desc_t state={.ee=contents,.offset=0,.size=1024};
        if(avr_ioctl(avr,AVR_IOCTL_EEPROM_GET,&state)||contents[64]!=0x6c)return 2;
        contents[64]=0x00;
        if(avr_ioctl(avr,AVR_IOCTL_EEPROM_SET,&state))return 2;
        inhibit_injected=1;
      }
      if(ms>=3000)break;
      if(ms==((unsigned long)stop_ms-150u)&&!at_pre_stop)at_pre_stop=step_rises;
      if(ms>=((unsigned long)stop_ms+150u)&&!at_quiet)at_quiet=step_rises;
      if(ms>=((unsigned long)stop_ms+500u)&&!at_end)at_end=step_rises;
      const int action=avr->data[action_addr]!=0;
      if(action&&!had_action){had_action=1;first_action_ms=ms;}
      if(had_action&&!was_action&&action&&last_action_stop_ms) {
        resume_ms=ms;step_rises_at_resume=step_rises;resumes++;
      }
      if(had_action&&was_action&&!action) {
        if(!last_action_stop_ms) {
          first_stop_remote_latched=avr->data[remote_addr]!=0;
          first_stop_step_rises=step_rises;
        }
        last_action_stop_ms=ms;step_rises_at_stop=step_rises;
      }
      was_action=action;
    }
    avr->run_cycle_count=0;avr_run(avr);
    const int step_high=(avr->data[0x2b]&(1<<7))!=0;
    if(step_high&&!old_step){step_rises++;started_steps=1;}
    old_step=step_high;
  }
  ee.ee=after;if(avr_ioctl(avr,AVR_IOCTL_EEPROM_GET,&ee))return 2;
  unsigned ee_diff=0;for(unsigned i=0;i<1024;i++)if(before[i]!=after[i])ee_diff++;
  printf("SOFT10_RESULT mode=%s phase=%d events=%d/%d instructions=%lu lcd=%u menu=%u action=%u remote_started=%u usb_start=%u rng=%u rng_port=%u step_port=%u first_action_ms=%lu last_stop_ms=%lu step_rises_at_stop=%lu step_rises=%lu resumes=%u resume_ms=%lu step_rises_at_resume=%lu pre_stop_rises=%lu quiet_rises=%lu end_rises=%lu eeprom_changed=%u i2c_acks=%lu inhibit_injected=%u first_stop_remote_latched=%u first_stop_step_rises=%lu\n",
    mode,phase,next_event,event_count,steps,avr->data[lcd_addr],word(avr,menu_addr),
    avr->data[action_addr],avr->data[remote_addr],avr->data[usb_addr],
    avr->data[rng_addr],(avr->data[0x28]&1)!=0,(avr->data[0x2b]&(1<<7))!=0,
    first_action_ms,last_action_stop_ms,step_rises_at_stop,step_rises,
    resumes,resume_ms,step_rises_at_resume,
    at_pre_stop,at_quiet,at_end,ee_diff,lcd.ack,inhibit_injected,
    first_stop_remote_latched,first_stop_step_rises);
  if(!start||!had_action||!started_steps||(!dose_mode&&!at_pre_stop)||!at_quiet||!at_end||
      !lcd.ack||next_event!=event_count||
      ee_diff!=(!strcmp(mode,"dose_hold_inhibit")?1u:0u)||
      inhibit_injected!=(!strcmp(mode,"dose_hold_inhibit")?1:0)||
      avr->state!=cpu_Running)return 2;
  return 0;
}
