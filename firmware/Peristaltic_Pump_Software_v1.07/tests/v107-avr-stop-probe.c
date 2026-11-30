/* SOFT-10/11/12/13/14/15/16: bounded AVR-image STOP/Dose/USB/time probe.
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
static uint32_t dword(const avr_t *a,uint16_t addr) {
  return (uint32_t)a->data[addr] | ((uint32_t)a->data[addr+1]<<8) |
         ((uint32_t)a->data[addr+2]<<16) | ((uint32_t)a->data[addr+3]<<24);
}

/* SOFT-19: bounded, coherent per-instruction AVR SP observation. An OUT SPH
 * before OUT SPL temporarily exposes a false combined stack address; never
 * count that intermediate value as an actual stack high-water mark. */
typedef struct {
  unsigned high_writes,pairs_completed,interim_skipped,pending,interim;
  unsigned samples,lowest_sp,lowest_heap_gap,highest_heap;
  int initialized,collision;
} SpWatermark;
static int sp_out_register(uint16_t opcode) {
  if((opcode&0xf800u)!=0xb800u)return -1;
  const unsigned reg=((opcode>>5)&0x30u)|(opcode&0x0fu);
  return reg==0x3du||reg==0x3eu?(int)reg:-1;
}
static int sp_unclassified_store(uint16_t opcode,uint16_t next_word) {
  /* Direct 32-bit STS to the data-space SPH/SPL registers is not an OUT pair;
   * reject it instead of measuring a torn value. Indirect data stores remain
   * outside this static classifier's coverage and are declared REVIEW. */
  return (opcode&0xfe0fu)==0x9200u&&
         (next_word==0x005du||next_word==0x005eu);
}
static int sp_sample_classify(SpWatermark *s,uint16_t opcode) {
  const int reg=sp_out_register(opcode);
  if(reg==0x3e) {
    if(s->pending)return -1;
    s->pending=1;s->interim=0;s->high_writes++;return 0;
  }
  if(!s->pending)return reg==0x3d?-1:s->initialized;
  if(reg==0x3d) {
    s->pending=0;s->initialized=1;s->pairs_completed++;return 1;
  }
  s->interim_skipped++;
  return ++s->interim<=4?0:-1;
}
static int sp_account(SpWatermark *s,unsigned sp,unsigned heap) {
  if(sp<0x100u||sp>0x8ffu||heap<0x100u||heap>0x8ffu||sp<=heap) {
    s->collision=1;return -1;
  }
  if(sp<s->lowest_sp)s->lowest_sp=sp;
  if(heap>s->highest_heap)s->highest_heap=heap;
  if(sp-heap<s->lowest_heap_gap)s->lowest_heap_gap=sp-heap;
  s->samples++;return 0;
}
static int sp_self_test(void) {
  SpWatermark s={.lowest_sp=0xffffu,.lowest_heap_gap=0xffffu};
  if(sp_sample_classify(&s,0xbfde)!=0||
     sp_sample_classify(&s,0xbe0f)!=0||
     sp_sample_classify(&s,0xbfcd)!=1||!s.initialized||
     sp_account(&s,0x8f0u,0x675u)||s.samples!=1||
     s.lowest_heap_gap!=0x27bu)return 2;
  SpWatermark incomplete={0};
  if(sp_sample_classify(&incomplete,0xbfde)!=0||
     sp_sample_classify(&incomplete,0xbe0f)!=0||!incomplete.pending)return 2;
  if(sp_sample_classify(&incomplete,0xbfde)!=-1)return 2;
  SpWatermark collision={0};
  if(sp_account(&collision,0x670u,0x675u)!=-1||!collision.collision)return 2;
  if(!sp_unclassified_store(0x9200u,0x005eu)||
     !sp_unclassified_store(0x9200u,0x005du)||
     sp_unclassified_store(0x9200u,0x0060u)||
     sp_sample_classify(&s,0xbfcd)!=-1)return 2;
  puts("SOFT19_SP_SELFTEST=PASS INCOMPLETE_PAIR_NEGATIVE=CAUGHT DOUBLE_SPH_NEGATIVE=CAUGHT HEAP_COLLISION_NEGATIVE=CAUGHT UNCLASSIFIED_STS_SP_NEGATIVE=CAUGHT UNPAIRED_SPL_NEGATIVE=CAUGHT");
  return 0;
}

enum {ENC_A=0,ENC_B,ENC_BTN,REMOTE,UART};
typedef struct {int ms;uint8_t kind,value;} Event;
static Event events[270];static int event_count;
typedef struct {uint32_t us;uint8_t value;} WireEvent;
static WireEvent wire_events[110];static int wire_count;
static void add_wire(uint32_t us,int value) {
  if(wire_count>=110){fputs("WIRE_EVENT_OVERFLOW\n",stderr);exit(2);}
  wire_events[wire_count++]=(WireEvent){us,(uint8_t)value};
}
static void add(int ms,int kind,int val) {
  if(event_count>=270){fputs("EVENT_OVERFLOW\n",stderr);exit(2);}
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
static void serial_text(int ms,const char *frame,int pace) {
  for(int i=0;frame[i];i++)add(ms+i*pace,UART,(uint8_t)frame[i]);
}
static void serial_pump_payload(int ms,int pace,const char *payload) {
  char frame[40];
  snprintf(frame,sizeof(frame),"%s|%04X\n",payload,crc(payload));
  serial_text(ms,frame,pace);
}
static void serial_pump(int ms) {serial_pump_payload(ms,3,"@2|p|1000|0");}
static void serial_bad_crc(int ms) {
  const char *payload="@2|p|1000|0";char frame[40];
  snprintf(frame,sizeof(frame),"%s|%04X\n",payload,(uint16_t)(crc(payload)^1u));
  serial_text(ms,frame,3);
}
typedef struct {unsigned xoff,xon;} UartFlow;
static void uart_xoff_hook(struct avr_irq_t *irq,uint32_t value,void *opaque) {
  (void)irq;if(value)((UartFlow *)opaque)->xoff++;
}
static void uart_xon_hook(struct avr_irq_t *irq,uint32_t value,void *opaque) {
  (void)irq;if(value)((UartFlow *)opaque)->xon++;
}

int main(int argc,char **argv) {
  if(argc==2&&!strcmp(argv[1],"--soft19-self-test"))return sp_self_test();
  if(argc!=12&&argc!=14) {
    fputs("USAGE: probe image.bin fcpu seed.eep lcd menu action remote_started usb_start rng mode phase [timer0_millis_addr simulated_roll_ms]\n",stderr);
    return 2;
  }
  unsigned long fcpu=read_num(argv[2],16000000);
  if(fcpu!=8000000&&fcpu!=16000000)return 2;
  const uint16_t lcd_addr=(uint16_t)read_num(argv[4],2047);
  const uint16_t menu_addr=(uint16_t)read_num(argv[5],2047);
  const uint16_t action_addr=(uint16_t)read_num(argv[6],2047);
  const uint16_t remote_addr=(uint16_t)read_num(argv[7],2047);
  const uint16_t usb_addr=(uint16_t)read_num(argv[8],2047);
  const uint16_t rng_addr=(uint16_t)read_num(argv[9],2047);
  const char *mode=argv[10];const int phase=(int)read_num(argv[11],4);
  const int rollover_mode=argc==14;
  const uint16_t timer_millis_addr=rollover_mode?(uint16_t)read_num(argv[12],2044):0;
  const unsigned long rollover_at_ms=rollover_mode?read_num(argv[13],2900):0;
  if(rollover_mode&&rollover_at_ms<=101)return 2;
  const int dose_mode=!strncmp(mode,"dose_",5);
  const int usb_roll_mode=!strncmp(mode,"usb_roll_",9);
  const int usb_budget_mode=!strncmp(mode,"usb_budget_",11);
  const int usb_irq_mode=!strncmp(mode,"usb_irq_",8);
  const int usb_wire_mode=!strncmp(mode,"usb_wire_",9);
  const int soft40=!strncmp(mode,"usb_wire_s40_",13);
  // Only the pinned, OLD SOFT-14R negative ELF may replay the original
  // pre-USB RX timeline. Current firmware tests must always start after entry.
  const int historic_usb_start=getenv("PERPOMPA_SOFT14R_HISTORIC_UART_TIMELINE")?1000:1150;
  if(strcmp(mode,"local")&&strcmp(mode,"remote")&&strcmp(mode,"remote_only")&&
     strcmp(mode,"remote_fresh")&&strcmp(mode,"usb")&&
     strcmp(mode,"usb_roll_valid")&&strcmp(mode,"usb_roll_faststop")&&
     strcmp(mode,"usb_roll_timeout")&&strcmp(mode,"usb_roll_timeout_only")&&
     strcmp(mode,"usb_roll_reset")&&strcmp(mode,"usb_roll_badcrc")&&
     strcmp(mode,"usb_budget_31")&&strcmp(mode,"usb_budget_32")&&
     strcmp(mode,"usb_budget_33")&&strcmp(mode,"usb_budget_63")&&
     strcmp(mode,"usb_budget_stop")&&strcmp(mode,"usb_budget_validstop")&&
     strcmp(mode,"usb_irq_pace0")&&strcmp(mode,"usb_irq_pace1")&&
     strcmp(mode,"usb_irq_pace2")&&strcmp(mode,"usb_irq_pace3")&&
     strcmp(mode,"usb_irq_silent0")&&strcmp(mode,"usb_irq_silent3")&&
     strcmp(mode,"usb_wire_white_fast")&&strcmp(mode,"usb_wire_white_slow")&&
     strcmp(mode,"usb_wire_junk_slow")&&
     strcmp(mode,"usb_wire_stop_fast")&&strcmp(mode,"usb_wire_stop_slow")&&
     strcmp(mode,"usb_wire_s40_single")&&strcmp(mode,"usb_wire_s40_no_x")&&
     strcmp(mode,"usb_wire_s40_white_x")&&strcmp(mode,"usb_wire_s40_white_no_x")&&
     strcmp(mode,"usb_wire_s40_x_first")&&strcmp(mode,"usb_wire_s40_x_last")&&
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
  UartFlow uart_flow={0};
  if(usb_irq_mode||usb_wire_mode) {
    avr_irq_t *xoff=avr_io_getirq(avr,AVR_IOCTL_UART_GETIRQ('0'),UART_IRQ_OUT_XOFF);
    avr_irq_t *xon=avr_io_getirq(avr,AVR_IOCTL_UART_GETIRQ('0'),UART_IRQ_OUT_XON);
    if(!xoff||!xon)return 2;
    avr_irq_register_notify(xoff,uart_xoff_hook,&uart_flow);
    avr_irq_register_notify(xon,uart_xon_hook,&uart_flow);
  }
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
  } else if(usb_wire_mode) {
    navigate(200,9);button(650);
    if(soft40) {
      /* QA opt-in only: a genuinely running Pump, one unique STOP or its
       * deliberately omitted negative. No second Pump or fallback 'x'.
       * Whitespace is parser-neutral, unlike arbitrary reject-producing data. */
      serial_pump(1150);
      const uint32_t begin_us=1500000u+(uint32_t)phase*7350u;
      if(!strcmp(mode,"usb_wire_s40_single"))add_wire(begin_us,'x');
      else if(!strcmp(mode,"usb_wire_s40_no_x"))add_wire(begin_us,' ');
      else {
        const int no_x=!strcmp(mode,"usb_wire_s40_white_no_x");
        const int first=!strcmp(mode,"usb_wire_s40_x_first");
        const int last=!strcmp(mode,"usb_wire_s40_x_last");
        char frames[4]={' ','\r',no_x?' ':'x','\n'};
        if(first){frames[0]='x';frames[2]=' ';}
        if(last){frames[2]=' ';frames[3]='x';}
        for(unsigned i=0;i<4;i++)add_wire(begin_us+i*1040u,(uint8_t)frames[i]);
      }
      stop_ms=(int)(begin_us/1000u);
    } else {
      const int slow=strcmp(mode,"usb_wire_white_fast")!=0&&
                     strcmp(mode,"usb_wire_stop_fast")!=0;
      /* USB Clicked is recognized around 1048 ms. Source SOFT-20 intentionally
       * drops any RX data buffered BEFORE that boundary; start after entry. */
      if(slow)serial_pump_payload(1150,3,"@2|p|79|0");
      else serial_pump(1150);
      const uint32_t begin_us=1230000u+(uint32_t)phase*7350u;
      const int isolated=!strncmp(mode,"usb_wire_stop_",14);
      if(isolated)add_wire(begin_us,'x');
      else {
        const int junk=!strcmp(mode,"usb_wire_junk_slow");
        for(unsigned i=0;i<96;i++)
          add_wire(begin_us+i*1042u,junk?'z':' ');
        add_wire(begin_us+96u*1042u,'x');
      }
      serial_pump(1900);stop_ms=2360+offset;add(stop_ms,UART,'x');
    }
  } else if(usb_irq_mode) {
    navigate(200,9);button(650);serial_pump(1150);
    const int silent=!strncmp(mode,"usb_irq_silent",14);
    const int pace=mode[silent?14:12]-'0';
    if(pace<0||pace>3)return 2;
    // Silent-STOP probes sample motor activity 150 ms before STOP; keep that
    // sample after the now-explicit, post-entry START (1150 ms).
    const int burst_start=(silent?1350:1230)+phase*7;
    for(int i=0;i<96;i++)add(burst_start+i*pace,UART,silent?' ':'z');
    if(silent) {
      stop_ms=burst_start+96*pace+1;
      add(stop_ms,UART,'x');
    } else {
      add(burst_start+96*pace+10+phase*3,UART,'x');
      serial_pump(1900);stop_ms=2360+offset;add(stop_ms,UART,'x');
    }
  } else if(usb_budget_mode) {
    navigate(200,9);button(650);serial_pump(1150);
    serial_pump(1720);stop_ms=2300+offset;add(stop_ms,UART,'x');
  } else if(usb_roll_mode) {
    navigate(200,9);button(650);
    if(!strcmp(mode,"usb_roll_valid")) {
      serial_pump(historic_usb_start);stop_ms=1820+offset;add(stop_ms,UART,'x');
    } else if(!strcmp(mode,"usb_roll_faststop")) {
      serial_pump(historic_usb_start);stop_ms=1250+phase*5;add(stop_ms,UART,'x');
    } else if(!strcmp(mode,"usb_roll_timeout")||
              !strcmp(mode,"usb_roll_timeout_only")) {
      serial_text(1000,"@2|p|1000|0|",3);
      serial_text(1170,"0000\n",3); /* late stale tail, after 40ms idle */
      if(strcmp(mode,"usb_roll_timeout_only"))serial_pump(1720);
      stop_ms=2300+offset;add(stop_ms,UART,'x');
    } else if(!strcmp(mode,"usb_roll_reset")) {
      serial_pump(historic_usb_start);
      serial_text(1300,"@2|p|",3); /* pending frame cancels running pump */
      add(1350,UART,'x'); /* immediate reset of incomplete frame */
      serial_pump(1720);
      stop_ms=2300+offset;add(stop_ms,UART,'x');
    } else {
      serial_bad_crc(1000); /* exactly one CRC bit intentionally corrupted */
      serial_pump(1720);
      stop_ms=2300+offset;add(stop_ms,UART,'x');
    }
  } else {
    navigate(200,9);button(650);serial_pump(1150);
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
  unsigned usb_starts=0,usb_stops=0;
  unsigned long first_usb_start_ms=0,last_usb_start_ms=0;
  unsigned long first_usb_stop_ms=0,last_usb_stop_ms=0;
  unsigned long step_rises_at_first_usb_stop=0,step_rises_at_last_usb_stop=0;
  unsigned long step_rises_at_first_usb_start=0;
  unsigned long step_rises_at_second_usb_start=0;
  int was_usb_start=0;
  /* SOFT-15 QA-only direct HardwareSerial RX-ring saturation. The ring is
   * populated as though its ISR had received the bytes; this does NOT model
   * a physical UART baud rate, UART overrun flag or electrical STOP latency. */
  const char *serial_addr_text=getenv("PERPOMPA_SOFT15_SERIAL_ADDR");
  const char *budget_drop_text=getenv("PERPOMPA_SOFT15_DROP_ADDR");
  const int budget_instrumented=usb_budget_mode&&serial_addr_text&&budget_drop_text;
  const uint16_t budget_serial=budget_instrumented?
    (uint16_t)read_num(serial_addr_text,1930):0;
  const uint16_t budget_drop=budget_instrumented?
    (uint16_t)read_num(budget_drop_text,2047):0;
  int budget_injected=0,budget_drop_seen=0,budget_drop_cleared=0;
  int budget_rx_size=0,budget_stop_offset=-1;
  /* SOFT-16: count every input IRQ injected versus every actual AVR
   * HardwareSerial RX ring head/tail advance. simavr has its own 64-byte
   * receiver FIFO and XOFF/DOR modeling; this is not a physical baud trace. */
  const char *irq_serial_text=getenv("PERPOMPA_SOFT16_SERIAL_ADDR");
  const int irq_instrumented=(usb_irq_mode||usb_wire_mode)&&irq_serial_text;
  const uint16_t irq_serial=irq_instrumented?
    (uint16_t)read_num(irq_serial_text,1930):0;
  unsigned irq_sent=0,irq_stored=0,irq_read=0,irq_dor_seen=0,irq_peak=0;
  unsigned irq_prev_head=0,irq_prev_tail=0;
  int irq_sample_ready=0;
  int next_wire=0;
  uint32_t wire_stop_us=0;
  unsigned soft40_x_count=0,soft40_pre_usb=0,soft40_pre_action=0;
  unsigned soft40_pre_rng=0,soft40_pre_menu=0,soft40_pre_inchar=0;
  unsigned soft40_pre_guard=0,soft40_pre_drop=0,soft40_pre_head=0,soft40_pre_tail=0;
  unsigned long soft40_pre_steps=0;
  int soft40_pre_seen=0;
  avr_cycle_count_t soft40_first_wire_cycle=0,soft40_x_inject_cycle=0;
  avr_cycle_count_t soft40_last_wire_cycle=0;
  avr_cycle_count_t soft40_min_wire_gap=0,soft40_max_wire_gap=0;
  /* The real compiled AVR's UCSR0A load and UDR0 load PCs are supplied by
   * AVR disassembly. This traces CPU read order, not faithful UART silicon. */
  const char *soft40_status_text=soft40?getenv("PERPOMPA_SOFT40_STATUS_PC"):NULL;
  const char *soft40_udr_text=soft40?getenv("PERPOMPA_SOFT40_UDR_PC"):NULL;
  const char *soft40_inchar_text=soft40?getenv("PERPOMPA_SOFT40_INCHAR_ADDR"):NULL;
  const char *soft40_guard_text=soft40?getenv("PERPOMPA_SOFT40_GUARD_ADDR"):NULL;
  const char *soft40_drop_text=soft40?getenv("PERPOMPA_SOFT40_DROP_ADDR"):NULL;
  if(soft40&&(!soft40_status_text||!soft40_udr_text||
              !soft40_inchar_text||!soft40_guard_text||!soft40_drop_text))return 2;
  const uint32_t soft40_status_pc=soft40?
    (uint32_t)read_num(soft40_status_text,32767u):0u;
  const uint32_t soft40_udr_pc=soft40?
    (uint32_t)read_num(soft40_udr_text,32767u):0u;
  const uint16_t soft40_inchar=soft40?
    (uint16_t)read_num(soft40_inchar_text,2047u):0u;
  const uint16_t soft40_guard=soft40?
    (uint16_t)read_num(soft40_guard_text,2047u):0u;
  const uint16_t soft40_drop=soft40?
    (uint16_t)read_num(soft40_drop_text,2047u):0u;
  unsigned soft40_status_reads=0,soft40_udr_reads=0,soft40_paired=0;
  unsigned soft40_dor=0,soft40_fe=0,soft40_upe=0;
  unsigned soft40_latest_status=0,soft40_x_udr_status=0;
  avr_cycle_count_t soft40_last_status=0,soft40_max_gap=0;
  avr_cycle_count_t soft40_x_udr_cycle=0;
  /* SOFT-18 read-only fault model: force a documented TWI STOP-wait loop's
   * TWSTO bit high during an LCD repaint while the USB pump is running.
   * Only enabled by explicit QA environment variables and NOT electrical. */
  const char *fault_val_text=getenv("PERPOMPA_SOFT18_VAL_CHANGE_ADDR");
  const char *fault_cache_text=getenv("PERPOMPA_SOFT18_LCD_CACHE_ADDR");
  const char *fault_stop_text=getenv("PERPOMPA_SOFT18_TWI_STOP_ADDR");
  const char *fault_timeout_text=getenv("PERPOMPA_SOFT18_TWI_TIMEOUT_ADDR");
  const int fault_enabled=usb_wire_mode&&fault_val_text&&fault_cache_text&&
                           fault_stop_text&&fault_timeout_text;
  const char *fault_at_text=getenv("PERPOMPA_SOFT18_FAULT_AT_MS");
  const unsigned long fault_at_ms=fault_at_text?
    read_num(fault_at_text,2900):1160ul;
  const uint16_t fault_val=fault_enabled?(uint16_t)read_num(fault_val_text,2047):0;
  const uint16_t fault_cache=fault_enabled?(uint16_t)read_num(fault_cache_text,2047):0;
  const uint32_t fault_stop=fault_enabled?(uint32_t)read_num(fault_stop_text,32767):0;
  const uint32_t fault_timeout=fault_enabled?(uint32_t)read_num(fault_timeout_text,32767):0;
  int fault_refresh=0,fault_active=0,fault_timeout_hit=0;
  unsigned long fault_wait_hits=0;
  avr_cycle_count_t fault_start_cycle=0,fault_timeout_cycle=0;
  /* SOFT-18: instruction-level ISR entry/RETI + global IRQ mask duration.
   * This samples tested execution paths, not every possible ISR/stack path. */
  const char *rx_vec_text=getenv("PERPOMPA_SOFT18_RX_VECTOR_ADDR");
  const char *timer_vec_text=getenv("PERPOMPA_SOFT18_TIMER1_VECTOR_ADDR");
  const char *twi_vec_text=getenv("PERPOMPA_SOFT18_TWI_VECTOR_ADDR");
  const int timing_enabled=usb_wire_mode&&rx_vec_text&&timer_vec_text&&twi_vec_text;
  const uint32_t isr_vec[3]={
    timing_enabled?(uint32_t)read_num(rx_vec_text,32767):0,
    timing_enabled?(uint32_t)read_num(timer_vec_text,32767):0,
    timing_enabled?(uint32_t)read_num(twi_vec_text,32767):0
  };
  avr_uart_t *uart_model=NULL;
  if(timing_enabled) {
    for(avr_io_t *io=avr->io_port;io;io=io->next)
      if(io->kind&&!strcmp(io->kind,"uart")) {uart_model=(avr_uart_t *)io;break;}
    if(!uart_model)return 2;
  }
  unsigned long isr_hits[3]={0},isr_reti[3]={0};
  avr_cycle_count_t max_isr_cycles[3]={0},max_rx_irq_lag=0,max_irq_mask=0;
  avr_cycle_count_t mask_since=0,isr_since=0,first_x_ring_cycle=0;
  avr_cycle_count_t first_usb_stop_cycle=0;
  int mask_active=0,active_isr=-1;
  int had_action=0,was_action=0,started_steps=0;
  int inhibit_injected=0;
  int rollover_injected=0;
  uint32_t injected_timer_millis=0;
  uint32_t previous_timer_millis=0;
  unsigned long rollover_observed_ms=0;
  unsigned long previous_timer_sample_ms=0;
  /* Optional, read-only SOFT-14R diagnostics. Production firmware remains
   * untouched; normal acceptance-gate execution emits no trace. */
  const char *trace_addr_text=getenv("PERPOMPA_SOFT14R_PARSER_ADDR");
  const char *drop_addr_text=getenv("PERPOMPA_SOFT14R_DROP_ADDR");
  const int trace_enabled=trace_addr_text&&drop_addr_text&&usb_roll_mode;
  const uint16_t trace_parser=trace_enabled?(uint16_t)read_num(trace_addr_text,1960):0;
  const uint16_t trace_drop=trace_enabled?(uint16_t)read_num(drop_addr_text,2047):0;
  unsigned long last_trace_ms=(unsigned long)-1;
  unsigned trace_previous_n=256,trace_previous_held=256,trace_previous_active=256;
  unsigned trace_previous_drop=256;
  const char *stack_brk_text=getenv("PERPOMPA_SOFT19_BRKVAL_ADDR");
  const char *stack_end_text=getenv("PERPOMPA_SOFT19_BSS_END");
  const int stack_enabled=stack_brk_text&&stack_end_text;
  const uint16_t stack_brk=stack_enabled?(uint16_t)read_num(stack_brk_text,2046):0;
  const uint16_t stack_end=stack_enabled?(uint16_t)read_num(stack_end_text,2047):0;
  SpWatermark watermark={.lowest_sp=0xffffu,.lowest_heap_gap=0xffffu};
  avr_cycle_count_t start=0;unsigned long steps=0;
  for(;steps<110000000u&&avr->state==cpu_Running;steps++) {
    if(!start&&avr->data[lcd_addr]==1)start=avr->cycle;
    if(start) {
      const unsigned long ms=(unsigned long)((avr->cycle-start)*1000u/fcpu);
      if(rollover_mode&&ms>=100&&!rollover_injected) {
        // QA-only: move real AVR Arduino Timer0's 32-bit millis counter near
        // wrap while keeping the simulated GPIO schedule on independent cycles.
        // This is NOT a long-uptime hardware endurance test.
        injected_timer_millis=UINT32_MAX-(uint32_t)(rollover_at_ms-100u);
        for(unsigned k=0;k<4;k++)
          avr->data[timer_millis_addr+k]=(uint8_t)(injected_timer_millis>>(k*8));
        previous_timer_millis=injected_timer_millis;
        previous_timer_sample_ms=ms;
        rollover_injected=1;
      }
      /* Sample once per simulated millisecond: AVR's 32-bit volatile
       * timer0_millis is written bytewise by its ISR, so per-instruction
       * host reads may observe a torn intermediate value. */
      if(rollover_mode&&rollover_injected&&!rollover_observed_ms&&
         ms!=previous_timer_sample_ms) {
        const uint32_t sampled=dword(avr,timer_millis_addr);
        if(previous_timer_millis>0xffff0000u&&sampled<10000u)
          rollover_observed_ms=ms;
        previous_timer_millis=sampled;
        previous_timer_sample_ms=ms;
      }
      while(next_event<event_count && ms>=(unsigned long)events[next_event].ms) {
        const Event *ev=&events[next_event++];
        if(trace_enabled&&ev->kind==UART)
          fprintf(stderr,"SOFT14R_TX ms=%lu char=0x%02x\n",ms,ev->value);
        if(ev->kind==UART) {
          if(irq_instrumented)irq_sent++;
          avr_raise_irq(uart,ev->value);
        }
        else {
          const unsigned bit=ev->kind==ENC_A?4:ev->kind==ENC_B?3:
                             ev->kind==ENC_BTN?2:5;
          if(ev->value)ext.value|=1u<<bit;else ext.value&=~(1u<<bit);
          if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&ext))return 2;
          avr_raise_irq(gpio[ev->kind],ev->value);
        }
      }
      if(usb_wire_mode) {
        const uint64_t elapsed=avr->cycle-start;
        const uint32_t cycles_per_us=(uint32_t)(fcpu/1000000UL);
        while(next_wire<wire_count &&
              elapsed >= (uint64_t)wire_events[next_wire].us*cycles_per_us) {
          const WireEvent *w=&wire_events[next_wire++];
          if(soft40&&!soft40_pre_seen) {
            soft40_pre_seen=1;soft40_pre_usb=avr->data[usb_addr];
            soft40_pre_action=avr->data[action_addr];
            soft40_pre_rng=avr->data[rng_addr];soft40_pre_steps=step_rises;
            soft40_pre_menu=word(avr,menu_addr);
            soft40_pre_inchar=avr->data[soft40_inchar];
            soft40_pre_guard=avr->data[soft40_guard];
            soft40_pre_drop=avr->data[soft40_drop];
            soft40_pre_head=avr->data[irq_serial+25u];
            soft40_pre_tail=avr->data[irq_serial+26u];
            soft40_first_wire_cycle=avr->cycle;
          }
          if(w->value=='x'){
            wire_stop_us=w->us;
            if(soft40){soft40_x_count++;soft40_x_inject_cycle=avr->cycle;}
          }
          if(soft40&&soft40_last_wire_cycle) {
            const avr_cycle_count_t gap=avr->cycle-soft40_last_wire_cycle;
            if(!soft40_min_wire_gap||gap<soft40_min_wire_gap)soft40_min_wire_gap=gap;
            if(gap>soft40_max_wire_gap)soft40_max_wire_gap=gap;
          }
          if(soft40)soft40_last_wire_cycle=avr->cycle;
          irq_sent++;avr_raise_irq(uart,w->value);
        }
      }
      if(fault_enabled&&ms>=fault_at_ms&&!fault_refresh&&avr->data[usb_addr]) {
        avr->data[fault_cache]=0;
        avr->data[fault_val]=1;
        fault_refresh=1;
      }
      if(fault_enabled&&fault_refresh&&!fault_timeout_hit) {
        if(avr->pc==fault_timeout) {
          fault_timeout_hit=1;
          fault_timeout_cycle=avr->cycle;
          fault_active=0;
        } else if(avr->pc==fault_stop+0x2au) {
          fault_wait_hits++;
          if(!fault_active) {
            fault_active=1;
            fault_start_cycle=avr->cycle;
          }
        }
        if(fault_active)avr->data[0xbcu]|=0x10u;
      }
      if(irq_instrumented&&!irq_sample_ready&&ms>=950) {
        irq_prev_head=avr->data[irq_serial+25];
        irq_prev_tail=avr->data[irq_serial+26];
        irq_sample_ready=1;
      }
      if(trace_enabled&&ms!=last_trace_ms&&
         ((ms%25==0&&ms>=975&&ms<=2350)||
          (ms>=1754&&ms<=1774))) {
        last_trace_ms=ms;
        const uint8_t *parser=avr->data+trace_parser;
        fprintf(stderr,"SOFT14R_STATE ms=%lu active=%u n=%u last=%lu held=%u drop=%u start=%u inChar=%c head=%u tail=%u action=%u uartA=0x%02x buf=%.30s\n",
          ms,parser[50],parser[49],(unsigned long)dword(avr,(uint16_t)(trace_parser+51)),
          parser[68],avr->data[trace_drop],avr->data[usb_addr],
          avr->data[0x38c]?avr->data[0x38c]:'.',avr->data[0x543],avr->data[0x544],
          avr->data[action_addr],
          avr->data[0xc0],(const char *)parser);
      }
      if(trace_enabled&&ms>=1700&&ms<=1800&&
         (trace_previous_n!=avr->data[trace_parser+49]||
          trace_previous_active!=avr->data[trace_parser+50]||
          trace_previous_held!=avr->data[trace_parser+68])) {
        const uint8_t *parser=avr->data+trace_parser;
        fprintf(stderr,"SOFT14R_PROGRESS ms=%lu n=%u active=%u held=%u drop=%u start=%u inChar=%c head=%u tail=%u buf=%.30s\n",
          ms,parser[49],parser[50],parser[68],avr->data[trace_drop],
          avr->data[usb_addr],avr->data[0x38c]?avr->data[0x38c]:'.',
          avr->data[0x543],avr->data[0x544],(const char *)parser);
        trace_previous_n=parser[49];trace_previous_active=parser[50];
        trace_previous_held=parser[68];
      }
      if(trace_enabled&&ms>=1720&&ms<=1780&&
         trace_previous_drop!=avr->data[trace_drop]) {
        fprintf(stderr,"SOFT14R_DROP ms=%lu pc=0x%04x flag=%u parser_n=%u active=%u head=%u tail=%u\n",
          ms,(unsigned)avr->pc,avr->data[trace_drop],avr->data[trace_parser+49],
          avr->data[trace_parser+50],avr->data[0x543],avr->data[0x544]);
        trace_previous_drop=avr->data[trace_drop];
      }
      if(budget_instrumented) {
        if(avr->data[budget_drop])budget_drop_seen=1;
        if(budget_drop_seen&&!avr->data[budget_drop])budget_drop_cleared=1;
        if(!budget_injected&&ms>=(unsigned long)(1290+phase*17)) {
          uint8_t queued[63];int n=0;
          if(!strcmp(mode,"usb_budget_validstop")) {
            const char *p="@2|p|1000|0";
            n=snprintf((char *)queued,sizeof(queued),"%s|%04X\nx",p,crc(p));
          } else {
            n=!strcmp(mode,"usb_budget_31")?31:
              !strcmp(mode,"usb_budget_32")?32:
              !strcmp(mode,"usb_budget_33")?33:63;
            memset(queued,'z',(size_t)n);
            if(!strcmp(mode,"usb_budget_stop")) {
              budget_stop_offset=phase*15;
              queued[budget_stop_offset]='x';
            }
          }
          if(n<1||n>63)return 2;
          const uint16_t head=(uint16_t)(budget_serial+25u);
          const uint16_t tail=(uint16_t)(budget_serial+26u);
          const uint16_t data=(uint16_t)(budget_serial+29u);
          const unsigned start_head=avr->data[head];
          if(start_head!=avr->data[tail]||start_head>=64u)return 2;
          for(int i=0;i<n;i++)avr->data[data+(start_head+(unsigned)i)%64u]=queued[i];
          avr->data[head]=(uint8_t)((start_head+(unsigned)n)%64u);
          budget_rx_size=n;budget_injected=1;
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
      const int running_usb=avr->data[usb_addr]!=0;
      if(running_usb&&!was_usb_start) {
        usb_starts++;
        if(usb_starts==2)step_rises_at_second_usb_start=step_rises;
        last_usb_start_ms=ms;
        if(!first_usb_start_ms) {
          first_usb_start_ms=ms;
          step_rises_at_first_usb_start=step_rises;
        }
      }
      if(was_usb_start&&!running_usb) {
        usb_stops++;
        if(timing_enabled&&!first_usb_stop_cycle)first_usb_stop_cycle=avr->cycle;
        last_usb_stop_ms=ms;
        step_rises_at_last_usb_stop=step_rises;
        if(!first_usb_stop_ms) {
          first_usb_stop_ms=ms;
          step_rises_at_first_usb_stop=step_rises;
        }
      }
      was_usb_start=running_usb;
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
    int completing_reti=0;
    if(timing_enabled&&start) {
      if(!avr->sreg[S_I]) {
        if(!mask_active){mask_active=1;mask_since=avr->cycle;}
      } else if(mask_active) {
        const avr_cycle_count_t masked=avr->cycle-mask_since;
        if(masked>max_irq_mask)max_irq_mask=masked;
        mask_active=0;
      }
      for(int k=0;k<3;k++)if(avr->pc==isr_vec[k]) {
        isr_hits[k]++;
        active_isr=k;isr_since=avr->cycle;
        if(k==0&&uart_model->rxc_raise_time &&
           avr->cycle>=uart_model->rxc_raise_time) {
          const avr_cycle_count_t lag=avr->cycle-uart_model->rxc_raise_time;
          if(lag>max_rx_irq_lag)max_rx_irq_lag=lag;
        }
      }
      if(active_isr>=0&&avr->pc<32766u&&
         avr->flash[avr->pc]==0x18&&avr->flash[avr->pc+1]==0x95)
        completing_reti=1;
    }
    const uint16_t sp_opcode=stack_enabled&&avr->pc<32766u?
      (uint16_t)avr->flash[avr->pc]|((uint16_t)avr->flash[avr->pc+1]<<8):0;
    if(stack_enabled&&avr->pc<32764u&&
       sp_unclassified_store(sp_opcode,(uint16_t)avr->flash[avr->pc+2]|((uint16_t)avr->flash[avr->pc+3]<<8))) {
      fputs("SOFT19_UNCLASSIFIED_STACK_POINTER_STORE\n",stderr);return 2;
    }
    const int sp_ready=stack_enabled?sp_sample_classify(&watermark,sp_opcode):0;
    if(sp_ready<0){fputs("SOFT19_STACK_INCOHERENT_SPH_SPL\n",stderr);return 2;}
    int soft40_status_returned=0,soft40_udr_returned=0;
    if(soft40&&start) {
      if(avr->pc==soft40_status_pc) {
        soft40_status_reads++;soft40_last_status=avr->cycle;
        soft40_status_returned=1;
      }
      if(avr->pc==soft40_udr_pc) {
        soft40_udr_reads++;
        soft40_udr_returned=1;
        if(soft40_last_status<avr->cycle&&
           soft40_status_reads==soft40_udr_reads) {
          soft40_paired++;
          const avr_cycle_count_t gap=avr->cycle-soft40_last_status;
          if(gap>soft40_max_gap)soft40_max_gap=gap;
        }
      }
    }
    avr->run_cycle_count=0;avr_run(avr);
    if(soft40_status_returned) {
      /* After the AVR executes 'ld r24,Z', r24 contains the status value
       * actually returned by the simulator's UCSR0A read hook. */
      const uint8_t status=avr->data[24u];
      soft40_latest_status=status;
      soft40_dor+=(status&0x08u)!=0u;
      soft40_fe+=(status&0x10u)!=0u;
      soft40_upe+=(status&0x04u)!=0u;
    }
    if(soft40_udr_returned&&avr->data[25u]=='x'&&!soft40_x_udr_cycle) {
      soft40_x_udr_cycle=avr->cycle;
      soft40_x_udr_status=soft40_latest_status;
    }
    if(stack_enabled&&sp_ready&&avr->state==cpu_Running) {
      const unsigned sp=(unsigned)avr->data[0x5du]|((unsigned)avr->data[0x5eu]<<8);
      const unsigned brk=word(avr,stack_brk);
      const unsigned heap=brk>stack_end?brk:stack_end;
      if(sp_account(&watermark,sp,heap)) {
        fprintf(stderr,"SOFT19_STACK_HEAP_COLLISION sp=0x%x heap=0x%x\n",sp,heap);
        return 2;
      }
    }
    if(completing_reti) {
      const avr_cycle_count_t spent=avr->cycle-isr_since;
      isr_reti[active_isr]++;
      if(spent>max_isr_cycles[active_isr])max_isr_cycles[active_isr]=spent;
      active_isr=-1;
    }
    if(irq_instrumented&&irq_sample_ready) {
      const unsigned h=avr->data[irq_serial+25];
      const unsigned t=avr->data[irq_serial+26];
      if(h>=64||t>=64)return 2;
      if(timing_enabled&&!first_x_ring_cycle&&h!=irq_prev_head &&
         avr->cycle>start && avr->cycle-start<(avr_cycle_count_t)1700u*(fcpu/1000u)) {
        const unsigned previous=(h+63u)%64u;
        if(avr->data[irq_serial+29u+previous]=='x')first_x_ring_cycle=avr->cycle;
      }
      irq_stored+=(h+64u-irq_prev_head)%64u;
      irq_read+=(t+64u-irq_prev_tail)%64u;
      const unsigned occupancy=(h+64u-t)%64u;
      if(occupancy>irq_peak)irq_peak=occupancy;
      irq_prev_head=h;irq_prev_tail=t;
      if(avr->data[0xc0]&0x08u)irq_dor_seen=1;
    }
    const int step_high=(avr->data[0x2b]&(1<<7))!=0;
    if(step_high&&!old_step){step_rises++;started_steps=1;}
    old_step=step_high;
  }
  if(timing_enabled&&mask_active&&avr->cycle>=mask_since) {
    const avr_cycle_count_t masked=avr->cycle-mask_since;
    if(masked>max_irq_mask)max_irq_mask=masked;
  }
  if(stack_enabled) {
    if(!watermark.samples||!watermark.pairs_completed||watermark.pending||
       watermark.collision||watermark.lowest_sp==0xffffu)return 2;
    printf("SOFT19_STACK min_sp=0x%04x watermark_bytes=%u min_heap_gap=%u max_heap=0x%04x samples=%u sph_spl_pairs=%u skipped_interim=%u collision=%d\n",
      watermark.lowest_sp,0x8ffu-watermark.lowest_sp,
      watermark.lowest_heap_gap,watermark.highest_heap,
      watermark.samples,watermark.pairs_completed,
      watermark.interim_skipped,watermark.collision);
  }
  ee.ee=after;if(avr_ioctl(avr,AVR_IOCTL_EEPROM_GET,&ee))return 2;
  unsigned ee_diff=0;for(unsigned i=0;i<1024;i++)if(before[i]!=after[i])ee_diff++;
  printf("SOFT10_RESULT mode=%s phase=%d events=%d/%d instructions=%lu lcd=%u menu=%u action=%u remote_started=%u usb_start=%u rng=%u rng_port=%u step_port=%u first_action_ms=%lu last_stop_ms=%lu step_rises_at_stop=%lu step_rises=%lu resumes=%u resume_ms=%lu step_rises_at_resume=%lu pre_stop_rises=%lu quiet_rises=%lu end_rises=%lu eeprom_changed=%u i2c_acks=%lu inhibit_injected=%u first_stop_remote_latched=%u first_stop_step_rises=%lu rollover_injected=%d millis_initial=%lu millis_final=%lu rollover_observed_ms=%lu usb_starts=%u usb_stops=%u first_usb_start_ms=%lu last_usb_start_ms=%lu first_usb_stop_ms=%lu last_usb_stop_ms=%lu step_rises_at_first_usb_start=%lu step_rises_at_first_usb_stop=%lu step_rises_at_last_usb_stop=%lu budget_injected=%d budget_rx_size=%d budget_drop_seen=%d budget_drop_cleared=%d budget_stop_offset=%d step_rises_at_second_usb_start=%lu irq_sent=%u irq_stored=%u irq_read=%u irq_dor_seen=%u irq_xoff=%u irq_xon=%u irq_peak=%u wire_events=%d/%d wire_stop_us=%lu fault_refresh=%d fault_wait_hits=%lu fault_timeout_hit=%d fault_cycles=%llu isr_rx=%lu/%lu isr_timer1=%lu/%lu isr_twi=%lu/%lu isr_max_rx=%llu isr_max_timer1=%llu isr_max_twi=%llu max_irq_mask=%llu max_rxc_rxirq_lag=%llu first_x_ring_cycle=%llu first_usb_stop_cycle=%llu\n",
    mode,phase,next_event,event_count,steps,avr->data[lcd_addr],word(avr,menu_addr),
    avr->data[action_addr],avr->data[remote_addr],avr->data[usb_addr],
    avr->data[rng_addr],(avr->data[0x28]&1)!=0,(avr->data[0x2b]&(1<<7))!=0,
    first_action_ms,last_action_stop_ms,step_rises_at_stop,step_rises,
    resumes,resume_ms,step_rises_at_resume,
    at_pre_stop,at_quiet,at_end,ee_diff,lcd.ack,inhibit_injected,
    first_stop_remote_latched,first_stop_step_rises,rollover_injected,
    (unsigned long)injected_timer_millis,
    (unsigned long)(rollover_mode?dword(avr,timer_millis_addr):0),
    rollover_observed_ms,usb_starts,usb_stops,
    first_usb_start_ms,last_usb_start_ms,first_usb_stop_ms,last_usb_stop_ms,
    step_rises_at_first_usb_start,step_rises_at_first_usb_stop,step_rises_at_last_usb_stop,
    budget_injected,budget_rx_size,budget_drop_seen,budget_drop_cleared,
    budget_stop_offset,step_rises_at_second_usb_start,
    irq_sent,irq_stored,irq_read,irq_dor_seen,uart_flow.xoff,uart_flow.xon,
    irq_peak,next_wire,wire_count,(unsigned long)wire_stop_us,
    fault_refresh,fault_wait_hits,fault_timeout_hit,
    (unsigned long long)(fault_active?(avr->cycle-fault_start_cycle):
       (fault_timeout_cycle>fault_start_cycle?fault_timeout_cycle-fault_start_cycle:0)),
    isr_hits[0],isr_reti[0],isr_hits[1],isr_reti[1],isr_hits[2],isr_reti[2],
    (unsigned long long)max_isr_cycles[0],(unsigned long long)max_isr_cycles[1],
    (unsigned long long)max_isr_cycles[2],(unsigned long long)max_irq_mask,
    (unsigned long long)max_rx_irq_lag,
    (unsigned long long)first_x_ring_cycle,(unsigned long long)first_usb_stop_cycle);
  if(soft40)printf("SOFT40_SINGLE_STOP_RESULT mode=%s phase=%d wire_bytes=%d x_count=%u pre_seen=%d pre_usb=%u pre_action=%u pre_rng=%u pre_menu=%u pre_inchar=%u pre_guard=%u pre_drop=%u pre_head=%u pre_tail=%u final_inchar=%u pre_steps=%lu steps_at_stop=%lu final_steps=%lu stop_us=%lu first_wire_cycle=%llu x_inject_cycle=%llu x_udr_cycle=%llu x_udr_status=%u min_wire_gap_cycles=%llu max_wire_gap_cycles=%llu twi_fault_start_cycle=%llu twi_timeout_cycle=%llu status_reads=%u udr_reads=%u status_udr_pairs=%u max_status_udr_gap=%llu dor_at_status=%u fe_at_status=%u upe_at_status=%u\n",
    mode,phase,wire_count,soft40_x_count,soft40_pre_seen,soft40_pre_usb,
    soft40_pre_action,soft40_pre_rng,soft40_pre_menu,soft40_pre_inchar,
    soft40_pre_guard,soft40_pre_drop,soft40_pre_head,soft40_pre_tail,
    avr->data[soft40_inchar],soft40_pre_steps,
    step_rises_at_first_usb_stop,step_rises,(unsigned long)wire_stop_us,
    (unsigned long long)soft40_first_wire_cycle,
    (unsigned long long)soft40_x_inject_cycle,
    (unsigned long long)soft40_x_udr_cycle,soft40_x_udr_status,
    (unsigned long long)soft40_min_wire_gap,
    (unsigned long long)soft40_max_wire_gap,
    (unsigned long long)fault_start_cycle,
    (unsigned long long)fault_timeout_cycle,
    soft40_status_reads,soft40_udr_reads,soft40_paired,
    (unsigned long long)soft40_max_gap,soft40_dor,soft40_fe,soft40_upe);
  if(!start||!had_action||(!started_steps&&!usb_roll_mode)||
      (!dose_mode&&!at_pre_stop&&!usb_roll_mode)||
      ((!at_quiet||!at_end)&&!usb_roll_mode)||
      !lcd.ack||next_event!=event_count||
      ee_diff!=(!strcmp(mode,"dose_hold_inhibit")?1u:0u)||
      inhibit_injected!=(!strcmp(mode,"dose_hold_inhibit")?1:0)||
      (rollover_mode&&(!rollover_injected||!rollover_observed_ms||
        dword(avr,timer_millis_addr)>=injected_timer_millis))||
      avr->state!=cpu_Running)return 2;
  if(usb_budget_mode&&(!budget_instrumented||!budget_injected))return 2;
  if(usb_irq_mode&&(!irq_instrumented||!irq_sample_ready))return 2;
  if(usb_wire_mode&&(!irq_instrumented||!irq_sample_ready||
     next_wire!=wire_count||(!soft40&&!wire_stop_us)))return 2;
  if(soft40&&(!soft40_status_reads||
     soft40_status_reads!=soft40_udr_reads||
     soft40_status_reads!=soft40_paired))return 2;
  return 0;
}
