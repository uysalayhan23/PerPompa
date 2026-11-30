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
#include "avr_twi.h"
#include "avr_eeprom.h"
#include "avr_ioport.h"

typedef struct {
    avr_irq_t *input;
    uint8_t latch;
    int ack_enabled;
    unsigned long starts;
    unsigned long address_acks;
    unsigned long data_acks;
    unsigned long reads;
} VirtualLcd;

/* SOFT-07 software-only PCF8574-style ACK/latch stand-in, not an LCD model.
 * NACK other 7-bit I2C addresses; no device protocol or electrical behavior. */
static void virtual_lcd_twi_hook(struct avr_irq_t *irq, uint32_t value, void *param) {
    (void)irq;
    VirtualLcd *lcd = param;
    avr_twi_msg_irq_t frame;
    frame.u.v = value;
    uint8_t flags = frame.u.twi.msg, addr = frame.u.twi.addr;
    if (flags & TWI_COND_START) {
        lcd->starts++;
        if (lcd->ack_enabled && (addr >> 1) == 0x27) {
            avr_raise_irq(lcd->input, avr_twi_irq_msg(TWI_COND_ACK,addr,1));
            lcd->address_acks++;
        }
    } else if (lcd->ack_enabled && (flags & TWI_COND_WRITE) && (addr >> 1) == 0x27) {
        lcd->latch = frame.u.twi.data;
        avr_raise_irq(lcd->input, avr_twi_irq_msg(TWI_COND_ACK,addr,1));
        lcd->data_acks++;
    } else if (lcd->ack_enabled && (flags & TWI_COND_READ) && (addr >> 1) == 0x27) {
        avr_raise_irq(lcd->input, avr_twi_irq_msg(TWI_COND_READ | TWI_COND_ACK,addr,lcd->latch));
        lcd->reads++;
    }
}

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
static uint32_t read_u32(const avr_t *avr, uint16_t address) {
    return (uint32_t)avr->data[address] |
        ((uint32_t)avr->data[address+1] << 8) |
        ((uint32_t)avr->data[address+2] << 16) |
        ((uint32_t)avr->data[address+3] << 24);
}
static void write_u32(avr_t *avr, uint16_t address, uint32_t value) {
    for (unsigned i = 0; i < 4; i++) avr->data[address+i]=(uint8_t)(value>>(i*8));
}

/* SOFT-20: valid CRC V2 UART frame, queued only while local EEPROM Save is
 * active and USB mode is closed. This is a model input, not an electrical UART. */
static uint16_t soft20_crc(const char *s) {
    uint16_t c=0xffff;
    for(;*s;s++){
        c^=(uint16_t)(uint8_t)*s<<8;
        for(unsigned b=0;b<8;b++)c=(c&0x8000)?(uint16_t)((c<<1)^0x1021):(uint16_t)(c<<1);
    }
    return c;
}

int main(int argc, char **argv) {
    if (argc == 2 && !strcmp(argv[1], "--self-test")) return classifier_self_test();
    if (argc != 11 && argc != 13 && argc != 19 && argc != 20) {
        fputs("USAGE: probe image.bin freq instruction_limit ISR13 ISR16 ISR18 ISR19 ISR24 brkval_addr bss_end [--virtual-lcd lcd_addr | --soft08-menu lcd_addr fixture menu in_menu in_action boot out.eep | --soft09-timing lcd_addr fixture menu in_menu in_action boot out.eep click_phase_ms]\n", stderr);
        return 2;
    }
    int soft09 = argc == 20;
    /* SOFT-24/25 use source-generated synthetic EEPROM interruption images;
     * neither mode models real power cuts, contact bounce or EEPE busy time. */
    int soft31 = argc == 19 && !strcmp(argv[11],"--soft31-encoder");
    int soft31_reboot = argc == 19 && !strcmp(argv[11],"--soft31-reboot");
    int soft30 = argc == 19 && !strcmp(argv[11],"--soft30-mode");
    int soft29 = argc == 19 && (!strcmp(argv[11],"--soft29-close")||soft30);
    int soft28 = argc == 19 && (!strcmp(argv[11],"--soft28-pulse")||soft29);
    int soft26 = argc == 19 && (!strcmp(argv[11],"--soft26-stop")||soft28);
    int soft27 = soft26 && getenv("PERPOMPA_SOFT27_CONCURRENT") != NULL;
    int soft25 = argc == 19 && (!strcmp(argv[11],"--soft25-remote")||soft26);
    int soft24 = argc == 19 && (!strcmp(argv[11],"--soft24-reboot")||soft25||soft31_reboot);
    int soft22 = argc == 19 && !strcmp(argv[11],"--soft22-boundary");
    int soft21 = argc == 19 && (!strcmp(argv[11],"--soft21-boundary") || soft22);
    int soft20 = argc == 19 && (!strcmp(argv[11],"--soft20-stale") || soft21);
    int soft08 = argc == 19 || soft09;
    int use_virtual_lcd = argc == 13 || soft08;
    if (soft09 && strcmp(argv[11],"--soft09-timing"))return 2;
    if (soft08 && !soft09 && strcmp(argv[11], "--soft08-menu") &&
        strcmp(argv[11],"--soft08-no-save") && !soft20 && !soft24 && !soft31)return 2;
    if (use_virtual_lcd && !soft08 && strcmp(argv[11], "--virtual-lcd") &&
        strcmp(argv[11], "--virtual-lcd-nack")) return 2;
    if (classifier_self_test()) return 2;
    unsigned long clock = read_number(argv[2], 16000000u);
    unsigned long limit = read_number(argv[3], soft08 ?
        (getenv("PERPOMPA_SOFT35_EEPE_US")?160000000u:120000000u):10000000u);
    if ((clock != 16000000u && clock != 8000000u) || limit < 300000u) return 2;
    uint32_t vector_pc[5];
    for (unsigned i = 0; i < 5; i++) vector_pc[i] = (uint32_t)read_number(argv[4+i], 32767u);
    uint16_t brkval_address = (uint16_t)read_number(argv[9], 2047u);
    uint16_t bss_end = (uint16_t)read_number(argv[10], 2047u);
    if (brkval_address < 0x0100 || bss_end < 0x0100 || brkval_address+1 >= bss_end) return 2;
    uint16_t lcd_ready_address = use_virtual_lcd ? (uint16_t)read_number(argv[12],2047u) : 0;
    uint16_t menu_addr = soft08 ? (uint16_t)read_number(argv[14],2047u) : 0;
    uint16_t in_menu_addr = soft08 ? (uint16_t)read_number(argv[15],2047u) : 0;
    uint16_t in_action_addr = soft08 ? (uint16_t)read_number(argv[16],2047u) : 0;
    uint16_t boot_addr = soft08 ? (uint16_t)read_number(argv[17],2047u) : 0;
    unsigned phase_ms = soft09 ? (unsigned)read_number(argv[19],120) : 0;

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

    VirtualLcd lcd = { .latch = 0xff, .ack_enabled = soft08 || (use_virtual_lcd && !strcmp(argv[11],"--virtual-lcd")) };
    uint8_t ee_before[1024], ee_after[1024];
    avr_eeprom_desc_t ee_desc = { .ee = ee_before, .offset = 0, .size = 1024 };
    if (use_virtual_lcd) {
        if (soft08) {
            FILE *e=fopen(argv[13],"rb");
            if(!e || fread(ee_before,1,1024,e)!=1024 || fclose(e)) return 2;
            if(avr_ioctl(avr,AVR_IOCTL_EEPROM_SET,&ee_desc))return 2;
        }
        lcd.input = avr_io_getirq(avr,AVR_IOCTL_TWI_GETIRQ(0),TWI_IRQ_INPUT);
        avr_irq_t *out = avr_io_getirq(avr,AVR_IOCTL_TWI_GETIRQ(0),TWI_IRQ_OUTPUT);
        if (!lcd.input || !out || avr_ioctl(avr,AVR_IOCTL_EEPROM_GET,&ee_desc)) return 2;
        avr_irq_register_notify(out, virtual_lcd_twi_hook, &lcd);
    }

    avr_irq_t *enc_a=soft08 ? avr_io_getirq(avr,AVR_IOCTL_IOPORT_GETIRQ('D'),4) : NULL;
    avr_irq_t *enc_b=soft08 ? avr_io_getirq(avr,AVR_IOCTL_IOPORT_GETIRQ('D'),3) : NULL;
    avr_irq_t *enc_btn=soft08 ? avr_io_getirq(avr,AVR_IOCTL_IOPORT_GETIRQ('D'),2) : NULL;
    avr_irq_t *soft25_d5=soft25 ? avr_io_getirq(avr,AVR_IOCTL_IOPORT_GETIRQ('D'),5):NULL;
    avr_ioport_external_t soft25_ext={.name='D',.mask=0x3c,.value=0x1c};
    avr_irq_t *soft31_d5=soft31 ? avr_io_getirq(avr,AVR_IOCTL_IOPORT_GETIRQ('D'),5):NULL;
    avr_ioport_external_t soft31_ext={.name='D',.mask=0x20,.value=0x20};
    if(soft08) {
        if(!enc_a||!enc_b||!enc_btn)return 2;
        avr_raise_irq(enc_a,1);avr_raise_irq(enc_b,1);avr_raise_irq(enc_btn,1);
    }
    if(soft25){
        if(!soft25_d5||avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft25_ext))return 2;
        /* Drive LOW before setup() executes INPUT_PULLUP/digitalRead(D5). */
        avr_raise_irq(soft25_d5,0);
    }
    if(soft31){
        if(!soft31_d5||avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
        avr_raise_irq(soft31_d5,1);
    }

    avr_irq_t *uart_input = avr_io_getirq(avr, AVR_IOCTL_UART_GETIRQ('0'), UART_IRQ_INPUT);
    if (!uart_input) return 2;
    const uint16_t initial_sp = read_u16(avr, 0x005d);
    unsigned long observed[5] = {0}, injected = 0, invalid_sp = 0, collision = 0;
    uint16_t lowest_sp = UINT16_MAX, highest_brkval = 0, min_heap_gap = UINT16_MAX;
    uint32_t lowest_pc = 0;
    avr_cycle_count_t lowest_cycle = 0;
    SpSampler sampler = {0};
    unsigned long step = 0;
    uint8_t ee_last[1024],ee_checkpoint[1024];
    if(soft08) memcpy(ee_last,ee_before,sizeof(ee_last));
    unsigned eeprom_change_batches=0;
    unsigned long eeprom_first_step=0,eeprom_last_step=0;
    unsigned long first_twi=0,first_timer1=0,first_uart_rx=0;
    unsigned long last_twi=0,last_timer1=0,last_uart_rx=0;
    /* SOFT-09 uses exact instruction-level EEPROM image transitions for a
       bounded 300k-instruction action window. This is NOT EEPE timing. */
    uint8_t ee_fine_previous[1024],ee_fine_current[1024];
    unsigned long fine_start_step=0,fine_first_step=0,fine_last_step=0;
    unsigned fine_samples=0,fine_changed_bytes=0;
    unsigned long fine_twi_first=0,fine_twi_last=0,fine_timer_first=0,fine_timer_last=0;
    avr_cycle_count_t fine_first_cycle=0,fine_last_cycle=0;
    avr_cycle_count_t twi_before_first_cycle=0,twi_after_last_cycle=0,last_twi_cycle=0;
    avr_cycle_count_t soft08_start=0;
    int soft08_event_index=-1;
    int previous_menu=-1,previous_in_menu=-1,previous_action=-1;

    /* Pin-level operator action sequence: Cal menu, edit one notch, exit,
       Save Settings. Every edge goes via simavr D2/D3/D4 GPIO input IRQ. */
    struct Soft08Event {uint16_t ms;int a,b,btn;};
    struct Soft08Event events[128];
    int event_count=0;
    int a=1,b=1;
    for(int segment=0;segment<3;segment++) {
        int rotations=segment==0?7:1;
        int startms=segment==0?200:(segment==1?1500:2700);
        for(int k=0;k<rotations*4;k++){
            int phase=(k%4+1)%4;
            a=(phase==0||phase==1)?1:0;
            b=(phase==0||phase==3)?1:0;
            events[event_count++]=(struct Soft08Event){(uint16_t)(startms+k*8),a,b,1};
        }
        int pressed=segment==0?500:(segment==1?1700:2900+(int)phase_ms);
        events[event_count++]=(struct Soft08Event){(uint16_t)pressed,a,b,0};
        events[event_count++]=(struct Soft08Event){(uint16_t)(pressed+100),a,b,1};
    }
    if(soft08 && !strcmp(argv[11],"--soft08-no-save"))event_count-=2;
    if(soft24)event_count=0;
    /* SOFT-31 deliberately uses pin-level D2/D3/D4, not a menu SRAM edit:
     * 10 detents -> Remote, Clicked -> edit, 1 detent Hold to Pulse, Clicked
     * -> exit, 10 detents -> Save, Clicked -> persist. The original SOFT-08
     * seven-detent calibration oracle remains unchanged.
     */
    if(soft31){
        event_count=0;a=1;b=1;
        const int slow=getenv("PERPOMPA_SOFT31_SLOW")!=NULL;
        const int starts[]={200,slow?3000:1300,slow?3950:2050};
        const int detents[]={10,1,10};
        const int pressed[]={slow?1900:630,slow?3300:1500,slow?5700:2550};
        for(int segment=0;segment<3;segment++){
            for(int k=0;k<detents[segment]*4;k++){
                int phase=(k%4+1)%4;
                a=(phase==0||phase==1)?1:0;
                b=(phase==0||phase==3)?1:0;
                events[event_count++]=(struct Soft08Event){(uint16_t)(starts[segment]+k*(slow?40:8)),a,b,1};
            }
            events[event_count++]=(struct Soft08Event){(uint16_t)pressed[segment],a,b,0};
            events[event_count++]=(struct Soft08Event){(uint16_t)(pressed[segment]+100),a,b,1};
        }
        if(event_count!=90)return 2;
        /* Deliberate QA negative: exercise editing without the Save click. */
        if(getenv("PERPOMPA_SOFT31_SKIP_SAVE"))event_count-=2;
        /* SOFT-35 opt-in: physically rotate D3/D4 eight detents backward
         * from Save (item 8) to idle item 0 before attempting fresh D5.
         * The SOFT-34 main-screen guard must not be bypassed via SRAM. */
        if(getenv("PERPOMPA_SOFT35_RETURN_HOME")){
            if(event_count!=90)return 2;
            const int start=slow?8000:4300;
            for(int k=0;k<32;k++){
                const int phase=(4-((k%4+1)%4))%4;
                a=(phase==0||phase==1)?1:0;
                b=(phase==0||phase==3)?1:0;
                events[event_count++]=(struct Soft08Event){
                    (uint16_t)(start+k*(slow?40:8)),a,b,1};
            }
            if(event_count!=122)return 2;
        }
    }

    const char *soft24_rng_text=getenv("PERPOMPA_SOFT24_RNG_ADDR");
    const char *soft24_usb_text=getenv("PERPOMPA_SOFT24_USB_ADDR");
    const char *soft24_remote_text=getenv("PERPOMPA_SOFT24_REMOTE_ADDR");
    const uint16_t soft24_rng_addr=soft24&&soft24_rng_text?
        (uint16_t)read_number(soft24_rng_text,2047u):0;
    const uint16_t soft24_usb_addr=soft24&&soft24_usb_text?
        (uint16_t)read_number(soft24_usb_text,2047u):0;
    const uint16_t soft24_remote_addr=soft24&&soft24_remote_text?
        (uint16_t)read_number(soft24_remote_text,2047u):0;
    if(soft24&&(!soft24_rng_addr||!soft24_usb_addr||!soft24_remote_addr))return 2;
    const char *soft25_started_text=getenv("PERPOMPA_SOFT25_STARTED_ADDR");
    const char *soft25_stable_text=getenv("PERPOMPA_SOFT25_STABLE_ADDR");
    const uint16_t soft25_started_addr=soft25&&soft25_started_text?
        (uint16_t)read_number(soft25_started_text,2047u):0;
    const uint16_t soft25_stable_addr=soft25&&soft25_stable_text?
        (uint16_t)read_number(soft25_stable_text,2047u):0;
    if(soft25&&(!soft25_started_addr||!soft25_stable_addr))return 2;
    const char *soft26_stop_text=getenv("PERPOMPA_SOFT26_STOP_MS");
    const unsigned soft26_stop_ms=soft26&&soft26_stop_text?
        (unsigned)read_number(soft26_stop_text,650):0;
    const int soft26_wrap=soft26&&getenv("PERPOMPA_SOFT26_WRAP")!=NULL;
    const char *soft26_millis_text=getenv("PERPOMPA_SOFT26_MILLIS_ADDR");
    const uint16_t soft26_millis_addr=soft26&&soft26_millis_text?
        (uint16_t)read_number(soft26_millis_text,2043u):0;
    if(soft26&&(!soft26_stop_ms||soft26_stop_ms<=200||!soft26_millis_addr))return 2;
    const char *soft29_last_read_text=getenv("PERPOMPA_SOFT29_LAST_READ_ADDR");
    const char *soft29_last_change_text=getenv("PERPOMPA_SOFT29_LAST_CHANGE_ADDR");
    const uint16_t soft29_last_read_addr=soft29&&soft29_last_read_text?
        (uint16_t)read_number(soft29_last_read_text,2047u):0;
    const uint16_t soft29_last_change_addr=soft29&&soft29_last_change_text?
        (uint16_t)read_number(soft29_last_change_text,2043u):0;
    if(soft29&&(!soft29_last_read_addr||!soft29_last_change_addr))return 2;
    const char *soft30_name=soft30?getenv("PERPOMPA_SOFT30_SCENARIO"):NULL;
    const char *soft30_pending_text=soft30?getenv("PERPOMPA_SOFT30_PENDING_ADDR"):NULL;
    const char *soft30_overflow_text=soft30?getenv("PERPOMPA_SOFT30_OVERFLOW_ADDR"):NULL;
    const uint16_t soft30_pending_addr=soft30&&soft30_pending_text?
        (uint16_t)read_number(soft30_pending_text,2047u):0;
    const uint16_t soft30_overflow_addr=soft30&&soft30_overflow_text?
        (uint16_t)read_number(soft30_overflow_text,2047u):0;
    const int soft30_hold_entry=soft30_name&&
        (!strcmp(soft30_name,"hold_to_pulse_stale")||!strcmp(soft30_name,"hold_to_pulse_fresh"));
    const int soft30_fresh=soft30_name&&
        (!strcmp(soft30_name,"hold_to_pulse_fresh")||!strcmp(soft30_name,"pulse_boot_low"));
    const int soft30_overrun=soft30_name&&!strcmp(soft30_name,"pulse_overflow");
    if(soft30&&(!soft30_name||!soft30_pending_addr||!soft30_overflow_addr||
       (strcmp(soft30_name,"pulse_to_hold")&&strcmp(soft30_name,"hold_to_pulse_stale")&&
        strcmp(soft30_name,"hold_to_pulse_fresh")&&strcmp(soft30_name,"pulse_overflow")&&
        strcmp(soft30_name,"pulse_boot_low"))))return 2;
    const char *soft31_name=soft31?getenv("PERPOMPA_SOFT31_SCENARIO"):NULL;
    const char *soft31_pending_text=soft31?getenv("PERPOMPA_SOFT31_PENDING_ADDR"):NULL;
    const char *soft31_started_text=(soft31||soft31_reboot)?
        getenv("PERPOMPA_SOFT31_STARTED_ADDR"):NULL;
    const char *soft31_rng_text=soft31?getenv("PERPOMPA_SOFT31_RNG_ADDR"):NULL;
    const char *soft31_mode_text=soft31?getenv("PERPOMPA_SOFT31_MODE_ADDR"):NULL;
    const char *soft31_table_text=(soft31||soft31_reboot)?
        getenv("PERPOMPA_SOFT31_MENU_TABLE_ADDR"):NULL;
    const uint16_t soft31_pending=soft31&&soft31_pending_text?
        (uint16_t)read_number(soft31_pending_text,2047u):0;
    const uint16_t soft31_started=(soft31||soft31_reboot)&&soft31_started_text?
        (uint16_t)read_number(soft31_started_text,2047u):0;
    const uint16_t soft31_rng=soft31&&soft31_rng_text?
        (uint16_t)read_number(soft31_rng_text,2047u):0;
    const uint16_t soft31_mode=soft31&&soft31_mode_text?
        (uint16_t)read_number(soft31_mode_text,2047u):0;
    const uint16_t soft31_table=(soft31||soft31_reboot)&&soft31_table_text?
        (uint16_t)read_number(soft31_table_text,2047u):0;
    if(soft31_reboot&&(!soft31_table||!soft31_started))return 2;
    const int soft31_fresh=soft31_name&&
        (!strcmp(soft31_name,"hold_to_pulse_fresh")||
         !strcmp(soft31_name,"pulse_to_hold_contact"));
    const int soft31_slow=soft31&&getenv("PERPOMPA_SOFT31_SLOW")!=NULL;
    /* SOFT-33 test-only D5 phase sweep: real pin IRQ, never seeded SRAM. */
    const char *soft33_low_text=soft31?getenv("PERPOMPA_SOFT33_LOW_MS"):NULL;
    const int soft33_contact=soft33_low_text!=NULL;
    const unsigned soft33_low_ms=soft33_contact?
        (unsigned)read_number(soft33_low_text,6500u):0;
    const unsigned soft33_width_ms=soft33_contact&&getenv("PERPOMPA_SOFT33_WIDTH_MS")?
        (unsigned)read_number(getenv("PERPOMPA_SOFT33_WIDTH_MS"),500u):100u;
    const uint32_t soft33_lcd_pc=soft33_contact&&getenv("PERPOMPA_SOFT33_LCD_PC")?
        (uint32_t)read_number(getenv("PERPOMPA_SOFT33_LCD_PC"),32767u):0;
    const int soft33_stall=soft33_contact&&getenv("PERPOMPA_SOFT33_STALL_STOP")!=NULL;
    const uint32_t soft33_stop=soft33_stall&&getenv("PERPOMPA_SOFT33_TWI_STOP_PC")?
        (uint32_t)read_number(getenv("PERPOMPA_SOFT33_TWI_STOP_PC"),32767u):0;
    const uint32_t soft33_timeout=soft33_stall&&getenv("PERPOMPA_SOFT33_TWI_TIMEOUT_PC")?
        (uint32_t)read_number(getenv("PERPOMPA_SOFT33_TWI_TIMEOUT_PC"),32767u):0;
    const unsigned soft33_max_stalls=soft33_stall&&getenv("PERPOMPA_SOFT33_STALL_COUNT")?
        (unsigned)read_number(getenv("PERPOMPA_SOFT33_STALL_COUNT"),100u):100u;
    if(soft33_contact&&(!soft33_low_ms||soft33_width_ms<35u||
        soft33_low_ms+soft33_width_ms>=8000u||!soft33_lcd_pc))return 2;
    if(soft33_stall&&(!soft33_stop||!soft33_timeout||!soft33_max_stalls))return 2;
    /* SOFT-34 is an opt-in real-D5 GPIO burst during encoder Save navigation.
     * Each qualified ISR LOW must originate from the pin, not a pending-byte
     * write. Timeout injection is bounded at the firmware's TWSTO wait site. */
    const char *soft34_start_text=soft31?getenv("PERPOMPA_SOFT34_START_MS"):NULL;
    const int soft34_contact=soft34_start_text!=NULL;
    const unsigned soft34_start=soft34_contact?
        (unsigned)read_number(soft34_start_text,7000u):0;
    const unsigned soft34_count=soft34_contact?
        (unsigned)read_number(getenv("PERPOMPA_SOFT34_COUNT"),8u):0;
    const unsigned soft34_period=soft34_contact?
        (unsigned)read_number(getenv("PERPOMPA_SOFT34_PERIOD_MS"),500u):0;
    const unsigned soft34_width=soft34_contact?
        (unsigned)read_number(getenv("PERPOMPA_SOFT34_WIDTH_MS"),500u):0;
    const uint16_t soft34_stable=soft34_contact?
        (uint16_t)read_number(getenv("PERPOMPA_SOFT34_STABLE_ADDR"),2047u):0;
    const uint16_t soft34_overflow=soft34_contact?
        (uint16_t)read_number(getenv("PERPOMPA_SOFT34_OVERFLOW_ADDR"),2047u):0;
    const uint32_t soft34_lcd=soft34_contact?
        (uint32_t)read_number(getenv("PERPOMPA_SOFT34_LCD_PC"),32767u):0;
    const uint32_t soft34_stop=soft34_contact?
        (uint32_t)read_number(getenv("PERPOMPA_SOFT34_STOP_PC"),32767u):0;
    const uint32_t soft34_timeout=soft34_contact?
        (uint32_t)read_number(getenv("PERPOMPA_SOFT34_TIMEOUT_PC"),32767u):0;
    const unsigned soft34_fault_limit=soft34_contact&&getenv("PERPOMPA_SOFT34_FAULT_LIMIT")?
        (unsigned)read_number(getenv("PERPOMPA_SOFT34_FAULT_LIMIT"),9u):9u;
    /* SOFT-35 QA-only extended EEPE-busy stress. An emulated EECR.EEPE
     * hold exceeds the physical 3.4ms/byte bound on purpose; never call it
     * measured hardware timing. D5 remains pin/Timer1-ISR driven. */
    const int soft35=soft34_contact&&getenv("PERPOMPA_SOFT35_EEPE_US")!=NULL;
    const unsigned soft35_busy_us=soft35?
        (unsigned)read_number(getenv("PERPOMPA_SOFT35_EEPE_US"),800000u):0;
    /* SOFT-36: passively inspect the separately linked, patched simavr
     * 3400us/byte driver. No arbitrary EECR latch or pending SRAM edit. */
    const int soft36_nominal=soft35&&getenv("PERPOMPA_SOFT36_NOMINAL")!=NULL;
    /* SOFT-37: opt-in phase sweep, strictly on the nominal (unforced) EEPE
     * driver. Inject TWSTO stuck only at real compiled twi_stop wait PC;
     * normal UART chars retain 1042us spacing. A separate 80-byte burst
     * intentionally exceeds the simulator FIFO and is NOT 9600-baud wire. */
    const int soft37=soft36_nominal&&getenv("PERPOMPA_SOFT37_PHASE_US")!=NULL;
    const unsigned soft37_phase_us=soft37?
        (unsigned)read_number(getenv("PERPOMPA_SOFT37_PHASE_US"),650000u):0u;
    const unsigned soft37_span_us=soft37?
        (unsigned)read_number(getenv("PERPOMPA_SOFT37_SPAN_US"),650000u):0u;
    const unsigned soft37_uart_us=soft37?
        (unsigned)read_number(getenv("PERPOMPA_SOFT37_UART_US"),650000u):50000u;
    const int soft37_dor=soft37&&getenv("PERPOMPA_SOFT37_DOR_BURST")!=NULL;
    const char *soft38_udr_text=soft37?getenv("PERPOMPA_SOFT38_UDR_PC"):NULL;
    const int soft38=soft38_udr_text!=NULL;
    const uint32_t soft38_udr_pc=soft38?
        (uint32_t)read_number(soft38_udr_text,32767u):0u;
    const int soft35_fresh=soft35&&getenv("PERPOMPA_SOFT35_FRESH")!=NULL;
    const uint32_t soft35_eeread_pc=soft35&&getenv("PERPOMPA_SOFT35_EEREAD_PC")?
        (uint32_t)read_number(getenv("PERPOMPA_SOFT35_EEREAD_PC"),32767u):0;
    const uint32_t soft35_eewrite_pc=soft35&&getenv("PERPOMPA_SOFT35_EEWRITE_PC")?
        (uint32_t)read_number(getenv("PERPOMPA_SOFT35_EEWRITE_PC"),32767u):0;
    if(soft34_contact&&(!soft34_start||soft34_count<4u||soft34_count>8u||
        soft34_width<5u||soft34_width>=soft34_period||
        soft34_start+(soft34_count-1u)*soft34_period+soft34_width>=6500u||
        !soft34_stable||!soft34_overflow||!soft34_lcd||!soft34_stop||
        !soft34_timeout||soft33_contact))return 2;
    if(soft35&&(soft35_busy_us!=0u&&
        (soft35_busy_us<450000u||soft35_busy_us>800000u)))return 2;
    if(soft36_nominal&&soft35_busy_us!=0u)return 2;
    if(soft37&&(!soft37_span_us||soft37_phase_us+soft37_span_us>650000u||
        soft37_uart_us>600000u))return 2;
    if(soft38&&!soft38_udr_pc)return 2;
    if(soft35&&(!soft35_eeread_pc||!soft35_eewrite_pc))return 2;
    /* SOFT-32 adds opt-in instruction-level faults to the *pin-driven*
     * SOFT-31 operator path. Legacy/historical modes remain untouched. */
    const int soft32_fault=soft31&&getenv("PERPOMPA_SOFT32_TWI_FAULT")!=NULL;
    const int soft32_wrap=soft31&&getenv("PERPOMPA_SOFT32_TIMER0_WRAP")!=NULL;
    const char *soft32_millis_text=getenv("PERPOMPA_SOFT32_MILLIS_ADDR");
    const char *soft32_val_text=getenv("PERPOMPA_SOFT32_TWI_VAL_ADDR");
    const char *soft32_cache_text=getenv("PERPOMPA_SOFT32_TWI_CACHE_ADDR");
    const char *soft32_stop_text=getenv("PERPOMPA_SOFT32_TWI_STOP_PC");
    const char *soft32_timeout_text=getenv("PERPOMPA_SOFT32_TWI_TIMEOUT_PC");
    const uint16_t soft32_millis=soft32_wrap&&soft32_millis_text?
        (uint16_t)read_number(soft32_millis_text,2043u):0;
    const uint16_t soft32_val=soft32_fault&&soft32_val_text?
        (uint16_t)read_number(soft32_val_text,2047u):0;
    const uint16_t soft32_cache=soft32_fault&&soft32_cache_text?
        (uint16_t)read_number(soft32_cache_text,2047u):0;
    const uint32_t soft32_stop=soft32_fault&&soft32_stop_text?
        (uint32_t)read_number(soft32_stop_text,32767u):0;
    const uint32_t soft32_timeout=soft32_fault&&soft32_timeout_text?
        (uint32_t)read_number(soft32_timeout_text,32767u):0;
    if((soft32_wrap&&!soft32_millis)||
       (soft32_fault&&(!soft32_val||!soft32_cache||!soft32_stop||!soft32_timeout)))return 2;
    if(soft31&&(!soft31_name||!soft31_pending||!soft31_started||!soft31_rng||
        !soft31_mode||!soft31_table||(strcmp(soft31_name,"hold_to_pulse_idle")&&
        strcmp(soft31_name,"hold_to_pulse_fresh")&&
        strcmp(soft31_name,"pulse_to_hold_idle")&&
        strcmp(soft31_name,"pulse_to_hold_contact"))))return 2;
    const char *soft27_twi_val=getenv("PERPOMPA_SOFT27_TWI_VAL_ADDR");
    const char *soft27_twi_cache=getenv("PERPOMPA_SOFT27_TWI_CACHE_ADDR");
    const char *soft27_twi_stop=getenv("PERPOMPA_SOFT27_TWI_STOP_PC");
    const char *soft27_twi_timeout=getenv("PERPOMPA_SOFT27_TWI_TIMEOUT_PC");
    const uint16_t soft27_val_addr=soft27&&soft27_twi_val?
        (uint16_t)read_number(soft27_twi_val,2047u):0;
    const uint16_t soft27_cache_addr=soft27&&soft27_twi_cache?
        (uint16_t)read_number(soft27_twi_cache,2047u):0;
    const uint32_t soft27_stop_pc=soft27&&soft27_twi_stop?
        (uint32_t)read_number(soft27_twi_stop,32767u):0;
    const uint32_t soft27_timeout_pc=soft27&&soft27_twi_timeout?
        (uint32_t)read_number(soft27_twi_timeout,32767u):0;
    if(soft27&&(!soft27_val_addr||!soft27_cache_addr||!soft27_stop_pc||
                !soft27_timeout_pc||soft26_stop_ms<210))return 2;

    /* One fresh encoder detent after Save exits, then Clicked to open USB.
     * This makes pre-entry UART replay observable in actual compiled firmware. */
    if(soft20){
        for(int k=0;k<4;k++){
            int phase=(k%4+1)%4;
            a=(phase==0||phase==1)?1:0;
            b=(phase==0||phase==3)?1:0;
            events[event_count++]=(struct Soft08Event){(uint16_t)(4300+k*8),a,b,1};
        }
        events[event_count++]=(struct Soft08Event){4450,a,b,0};
        events[event_count++]=(struct Soft08Event){4550,a,b,1};
    }
    const char *soft20_pc_text=getenv("PERPOMPA_SOFT20_EEPE_PC");
    const uint32_t soft20_eepe_pc=soft20&&soft20_pc_text?
       (uint32_t)read_number(soft20_pc_text,32767u):0;
    const int soft23_trace=soft20&&getenv("PERPOMPA_SOFT23_EEPE_TRACE")!=NULL;
    const char *soft20_phase_text=getenv("PERPOMPA_SOFT20_PHASE_US");
    const unsigned soft20_phase_us=soft20&&soft20_phase_text?
       (unsigned)read_number(soft20_phase_text,8000u):0;
    if(soft20&&!soft20_eepe_pc)return 2;
    const char *soft20_usb_text=getenv("PERPOMPA_SOFT20_USB_ADDR");
    const uint16_t soft20_usb_addr=soft20&&soft20_usb_text?
        (uint16_t)read_number(soft20_usb_text,2047u):0;
    if(soft20&&!soft20_usb_addr)return 2;
    const char *soft20_rng_text=getenv("PERPOMPA_SOFT20_RNG_ADDR");
    const uint16_t soft20_rng_addr=soft20&&soft20_rng_text?
        (uint16_t)read_number(soft20_rng_text,2047u):0;
    if(soft20&&!soft20_rng_addr)return 2;
    /* SOFT-21: calibrate the actual Clicked transition once, then begin a
     * simavr UART byte before that transition. simavr queues UART_IRQ_INPUT
     * and delivers RXC after one complete 9600-baud character interval. */
    const char *soft21_target_text=getenv("PERPOMPA_SOFT21_TARGET_ENTRY_CYCLE");
    const avr_cycle_count_t soft21_target=soft21&&soft21_target_text?
        (avr_cycle_count_t)read_number(soft21_target_text,100000000u):0;
    const char *soft21_lead_text=getenv("PERPOMPA_SOFT21_LEAD_US");
    const unsigned soft21_lead=soft21&&soft21_lead_text?
        (unsigned)read_number(soft21_lead_text,6000u):0;
    if(soft21&&!soft22&&soft21_target&&(!soft21_lead||
        soft21_target<(avr_cycle_count_t)soft21_lead*(clock/1000000u)))return 2;
    const char *soft22_offset_text=getenv("PERPOMPA_SOFT22_OFFSET_US");
    char *soft22_end=NULL;
    long soft22_offset=soft22&&soft22_offset_text?
        strtol(soft22_offset_text,&soft22_end,10):0;
    if(soft22&&soft21_target&&(!soft22_offset_text ||
        !soft22_end || *soft22_end || soft22_offset < -3000 || soft22_offset > 50000 ||
        (int64_t)soft21_target+(int64_t)soft22_offset*(clock/1000000u)<1))return 2;
    const int soft22_wrap=soft22&&getenv("PERPOMPA_SOFT22_TIMER0_WRAP")!=NULL;
    const char *soft22_millis_text=getenv("PERPOMPA_SOFT22_TIMER0_MILLIS_ADDR");
    const char *soft22_guard_text=getenv("PERPOMPA_SOFT22_GUARD_ADDR");
    const char *soft22_start_text=getenv("PERPOMPA_SOFT22_GUARD_START_ADDR");
    const uint16_t soft22_millis_addr=soft22&&soft22_millis_text?
        (uint16_t)read_number(soft22_millis_text,2043u):0;
    const uint16_t soft22_guard_addr=soft22&&soft22_guard_text?
        (uint16_t)read_number(soft22_guard_text,2047u):0;
    const uint16_t soft22_start_addr=soft22&&soft22_start_text?
        (uint16_t)read_number(soft22_start_text,2043u):0;
    if(soft22&&(!soft22_millis_addr||!soft22_guard_addr||!soft22_start_addr))return 2;
    const int soft22_fault=soft22&&getenv("PERPOMPA_SOFT22_TWI_FAULT")!=NULL;
    const char *soft22_val_text=getenv("PERPOMPA_SOFT22_TWI_VAL_ADDR");
    const char *soft22_cache_text=getenv("PERPOMPA_SOFT22_TWI_CACHE_ADDR");
    const char *soft22_stop_text=getenv("PERPOMPA_SOFT22_TWI_STOP_PC");
    const char *soft22_timeout_text=getenv("PERPOMPA_SOFT22_TWI_TIMEOUT_PC");
    const uint16_t soft22_val=soft22_fault&&soft22_val_text?
        (uint16_t)read_number(soft22_val_text,2047u):0;
    const uint16_t soft22_cache=soft22_fault&&soft22_cache_text?
        (uint16_t)read_number(soft22_cache_text,2047u):0;
    const uint32_t soft22_stop=soft22_fault&&soft22_stop_text?
        (uint32_t)read_number(soft22_stop_text,32767u):0;
    const uint32_t soft22_timeout=soft22_fault&&soft22_timeout_text?
        (uint32_t)read_number(soft22_timeout_text,32767u):0;
    const char *soft22_fault_us_text=getenv("PERPOMPA_SOFT22_FAULT_AT_US");
    const unsigned long soft22_fault_us=soft22_fault&&soft22_fault_us_text?
        read_number(soft22_fault_us_text,7000u):1000u;
    if(soft22_fault&&(!soft22_val||!soft22_cache||!soft22_stop||!soft22_timeout))return 2;
    const char *pump_payload="@2|p|1000|0";
    char pump_frame[40];
    int pump_frame_len=snprintf(pump_frame,sizeof(pump_frame),"%s|%04X\n",
       pump_payload,soft20_crc(pump_payload));
    if(pump_frame_len<1||pump_frame_len>=(int)sizeof(pump_frame))return 2;
    unsigned preentry_sent=0,fresh_sent=0,soft20_eepe_count=0;
    avr_cycle_count_t soft20_first_eepe=0;
    int fresh_stop_sent=0,prefresh_sampled=0;
    unsigned pre_fresh_usb=0,pre_fresh_step=0;
    unsigned long soft20_step_rises=0;
    int soft20_old_step=0;
    unsigned long soft24_step_rises=0;
    int soft24_old_step=0;
    /* Steps: 90ms boot LOW, 190ms after a <30ms HIGH glitch, 250ms stable
     * released HIGH, 305ms LOW-before-debounce, 350ms new LOW START,
     * 410ms HIGH STOP, 580ms second START, 750ms second STOP. The second
     * LOW lasts 200ms to cover the 8MHz virtual-LCD repaint latency. */
    const unsigned soft25_checks_ms[]={90,190,250,305,350,410,580,750};
    const unsigned soft25_events_ms[]={100,115,200,280,360,450,650};
    const uint8_t soft25_events_value[]={1,0,1,0,1,0,1};
    unsigned soft25_next_event=0,soft25_next_check=0;
    const unsigned soft28_sample_ms[]={400,600,780,960,1140};
    const unsigned soft29_sample_ms[]={350,470,580,700,1000};
    const char *soft29_second_text=getenv("PERPOMPA_SOFT29_SECOND_LOW_MS");
    const char *soft29_width_text=getenv("PERPOMPA_SOFT29_SECOND_WIDTH_MS");
    const unsigned soft29_second=soft29&&soft29_second_text?
        (unsigned)read_number(soft29_second_text,900u):360u;
    const unsigned soft29_width=soft29&&soft29_width_text?
        (unsigned)read_number(soft29_width_text,300u):100u;
    if(soft29&&(soft29_second<=soft26_stop_ms||soft29_second+soft29_width>=1100u))return 2;
    unsigned soft28_next_edge=0,soft28_next_sample=0;
    unsigned soft28_states[5]={0},soft28_actions[5]={0};
    unsigned soft28_stable[5]={0},soft28_armed[5]={0};
    unsigned long soft28_steps[5]={0};
    unsigned soft29_last_reads[5]={0};
    uint32_t soft29_last_changes[5]={0},soft29_millis_samples[5]={0};
    uint32_t soft29_sample_pcs[5]={0};
    int soft30_switched=0,soft30_new_low=0,soft30_new_high=0;
    unsigned soft30_pre_started=0,soft30_pre_action=0,soft30_pre_pending=0;
    unsigned long soft25_steps[8]={0};
    uint8_t soft25_armed[8]={0},soft25_started[8]={0},soft25_action[8]={0};
    uint8_t soft25_rng[8]={0},soft25_stable[8]={0};
    int soft26_high_sent=0,soft26_low_sent=0,soft26_stop_sent=0;
    int soft26_clock_preset=0;
    avr_cycle_count_t soft26_first_start=0,soft26_first_step=0;
    avr_cycle_count_t soft26_release_cycle=0,soft26_stopped_cycle=0;
    avr_cycle_count_t soft26_last_post_release_step_cycle=0;
    unsigned soft26_start_events=0,soft26_stop_events=0;
    int soft26_old_started=0;
    unsigned long soft26_step_at_release=0,soft26_step_at_stop=0;
    unsigned long soft26_twi_at_release=0,soft26_twi_at_stop=0;
    unsigned soft27_uart_sent=0,soft27_fault_refresh=0;
    unsigned soft27_fault_wait_hits=0,soft27_fault_timeout_hit=0;
    int soft27_fault_active=0;
    unsigned long soft27_uart_at_release=0,soft27_uart_at_stop=0;
    int soft26_action_at_release=0,soft26_started_at_release=0;
    uint32_t soft26_millis_at_release=0,soft26_millis_at_stop=0;
    unsigned soft20_rx_at_eepe=0,soft20_timer_at_eepe=0;
    struct Soft23EepEvent {uint16_t addr;uint8_t byte;avr_cycle_count_t cycle;};
    struct Soft23EepEvent soft23_eep[64];
    unsigned soft23_count=0;
    avr_cycle_count_t soft21_entry_cycle=0,soft21_first_input_cycle=0;
    avr_cycle_count_t soft21_first_rx_cycle=0;
    avr_cycle_count_t soft22_arm_cycle=0,soft22_disarm_cycle=0;
    uint32_t soft22_arm_ms=0,soft22_disarm_ms=0,soft22_preset=0;
    int soft22_wrap_done=0;
    unsigned long soft22_arm_timer1=0,soft22_arm_twi=0;
    unsigned long soft22_disarm_timer1=0,soft22_disarm_twi=0;
    int soft22_fault_refresh=0,soft22_fault_active=0,soft22_fault_timeout_hit=0;
    unsigned long soft22_fault_wait_hits=0;
    avr_cycle_count_t soft22_fault_start=0,soft22_fault_end=0;
    int soft31_low=0,soft31_high=0,soft31_new_low=0,soft31_new_high=0;
    int soft31_pre_sample=0,soft31_mode_changed=0,soft31_save_seen=0;
    unsigned soft31_pre_pending=0,soft31_pre_mode=0,soft31_pre_in_menu=0;
    unsigned soft31_mode_change_in_menu=0,soft31_uart_sent=0;
    unsigned long soft31_steps=0;
    int soft31_old_step=0;
    int soft32_wrap_done=0,soft32_rollover_seen=0;
    int soft32_fault_refresh=0,soft32_fault_active=0,soft32_fault_in_menu=0;
    int soft32_fault_timeout_hit=0,soft32_replay_seen=0;
    unsigned long soft32_fault_wait_hits=0,soft32_mode_pending_max=0;
    unsigned long soft32_mode_pending_at_change=0;
    avr_cycle_count_t soft32_fault_start=0,soft32_fault_end=0;
    int soft33_low=0,soft33_high=0,soft33_epoch_seen=0;
    unsigned long soft33_pending_pre_epoch_max=0,soft33_pending_at_epoch=0;
    unsigned long soft33_lcd_entries=0,soft33_twi_at_change=0;
    avr_cycle_count_t soft33_change_cycle=0,soft33_epoch_cycle=0;
    avr_cycle_count_t soft33_first_pending_cycle=0;
    int soft33_stop_active=0;
    unsigned soft33_stalls=0,soft33_timeouts=0;
    unsigned soft34_low=0,soft34_high=0,soft34_qualified=0;
    unsigned soft34_max_pending=0,soft34_overflow_seen=0,soft34_started_seen=0;
    unsigned long soft34_lcd_entries=0;
    unsigned soft34_stalls=0,soft34_timeouts=0;
    int soft34_stop_active=0;
    uint8_t soft34_last_stable=1u;
    avr_cycle_count_t soft35_save_cycle=0;
    unsigned long soft35_busy_instructions=0;
    unsigned soft35_mode_at_save=255u,soft35_overflow_during_busy=0;
    unsigned soft35_busy_released=0;
    unsigned soft35_busy_uart_sent=0,soft35_busy_uart_rx_before=0;
    unsigned soft35_busy_uart_rx_end=0;
    unsigned long soft35_eeprom_wait_hits=0;
    avr_cycle_count_t soft36_eepe_begin=0,soft36_last_overflow=0;
    unsigned soft36_eepe_active=0,soft36_windows=0;
    unsigned soft36_min_window_us=UINT32_MAX,soft36_max_window_us=0;
    unsigned long soft36_wait_hits=0;
    unsigned soft36_uart_sent=0,soft36_uart_during_eepe=0;
    unsigned long soft36_rx_before=0;
    unsigned soft36_overflow_during_eepe=0;
    avr_cycle_count_t soft37_twi_start=0,soft37_first_stop=0;
    unsigned soft37_stop_wait=0,soft37_stall_wait=0;
    unsigned soft37_twi_eepe_stop=0,soft37_twi_eepe_isr=0;
    unsigned soft37_twi_timeout=0,soft37_timeout_min=UINT32_MAX;
    unsigned soft37_timeout_max=0,soft37_dor_seen=0,soft37_dor_sent=0;
    unsigned soft37_rx_during_fault=0,soft37_uart_sent_during_fault=0;
    unsigned long soft37_rx_before=0;
    unsigned soft37_twi_after_eeprom=0;
    unsigned long soft37_last_twi_observed=0;
    avr_cycle_count_t soft37_first_eepe=0,soft37_last_eepe_end=0;
    avr_cycle_count_t soft37_first_overflow=0;
    avr_cycle_count_t soft38_input_start[16]={0},soft38_udr_read[32]={0};
    unsigned soft38_input_count=0,soft38_read_count=0;
    avr_cycle_count_t soft35_fresh_cycle=0;
    unsigned soft35_fresh_low=0,soft35_fresh_high=0;
    unsigned soft35_stale_started=0,soft35_fresh_started=0;

    for (; step < limit && avr->state == cpu_Running; step++) {
        if (soft08) {
            if(!soft08_start && avr->data[lcd_ready_address] == 1 && observed[0] > 10) {
                soft08_start=avr->cycle;
                printf("SOFT08_START cycle=%llu menu=%u boot=%u\n",(unsigned long long)soft08_start,read_u16(avr,menu_addr),avr->data[boot_addr]);
            }
            if(soft08_start) {
                if(soft31){
                    const avr_cycle_count_t elapsed=avr->cycle-soft08_start;
                    const avr_cycle_count_t low_at=(avr_cycle_count_t)(soft31_slow?2400u:1000u)*clock/1000u;
                    const avr_cycle_count_t high_at=(avr_cycle_count_t)(soft31_slow?2550u:1100u)*clock/1000u;
                    if(!soft31_low&&elapsed>=low_at){
                        soft31_ext.value&=(uint8_t)~0x20u;
                        if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                        avr_raise_irq(soft31_d5,0);soft31_low=1;
                    }
                    if(soft31_low&&!soft31_high&&elapsed>=high_at){
                        soft31_ext.value|=0x20u;
                        if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                        avr_raise_irq(soft31_d5,1);soft31_high=1;
                    }
                    if(soft33_contact&&soft31_high&&!soft33_low&&elapsed>=
                        (avr_cycle_count_t)soft33_low_ms*clock/1000u){
                        soft31_ext.value&=(uint8_t)~0x20u;
                        if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                        avr_raise_irq(soft31_d5,0);soft33_low=1;
                    }
                    if(soft33_low&&!soft33_high&&elapsed>=
                        (avr_cycle_count_t)(soft33_low_ms+soft33_width_ms)*clock/1000u){
                        soft31_ext.value|=0x20u;
                        if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                        avr_raise_irq(soft31_d5,1);soft33_high=1;
                    }
                    if(soft34_contact){
                        if(soft35&&!soft35_save_cycle&&
                           read_u16(avr,menu_addr)==8&&avr->data[in_action_addr]){
                            soft35_save_cycle=avr->cycle;
                            soft35_mode_at_save=avr->data[soft31_mode];
                            soft35_busy_uart_rx_before=(unsigned)observed[2];
                            soft36_rx_before=observed[2];
                            soft37_rx_before=observed[2];
                        }
                        const avr_cycle_count_t contact_elapsed=soft35?
                            (soft35_save_cycle?avr->cycle-soft35_save_cycle:0):elapsed;
                        const unsigned start_ms=soft35?25u:soft34_start;
                        const unsigned next_low=start_ms+soft34_low*soft34_period;
                        if((!soft35||soft35_save_cycle)&&
                           soft34_low<soft34_count&&soft34_low==soft34_high&&
                           contact_elapsed>=(avr_cycle_count_t)next_low*clock/1000u){
                            soft31_ext.value&=(uint8_t)~0x20u;
                            if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                            avr_raise_irq(soft31_d5,0);soft34_low++;
                        }
                        const unsigned next_high=start_ms+
                            soft34_high*soft34_period+soft34_width;
                        if(soft34_high<soft34_low&&elapsed>=
                           (avr_cycle_count_t)next_high*clock/1000u&&!soft35){
                            soft31_ext.value|=0x20u;
                            if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                            avr_raise_irq(soft31_d5,1);soft34_high++;
                        }else if(soft35&&soft34_high<soft34_low&&contact_elapsed>=
                           (avr_cycle_count_t)next_high*clock/1000u){
                            soft31_ext.value|=0x20u;
                            if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                            avr_raise_irq(soft31_d5,1);soft34_high++;
                        }
                        if(soft35&&soft35_save_cycle&&soft35_busy_us&&
                           contact_elapsed<(avr_cycle_count_t)soft35_busy_us*clock/1000000u){
                            avr->data[0x3f]|=2u; /* EECR.EEPE, simulated HW-only */
                            soft35_busy_instructions++;
                            if(avr->pc==soft35_eeread_pc||avr->pc==soft35_eewrite_pc)
                                soft35_eeprom_wait_hits++;
                            if(avr->data[soft34_overflow])soft35_overflow_during_busy=1;
                            while(soft35_busy_uart_sent<12u&&contact_elapsed>=
                                  (avr_cycle_count_t)(50000u+soft35_busy_uart_sent*1042u)*
                                      (clock/1000000u)){
                                static const char rx[]="x\n@2|x\n@2|x\n";
                                avr_raise_irq(uart_input,(uint8_t)rx[soft35_busy_uart_sent++]);
                            }
                        }
                        if(soft35&&soft35_busy_instructions&&!soft35_busy_released&&
                           contact_elapsed>=(avr_cycle_count_t)soft35_busy_us*clock/1000000u){
                            soft35_busy_uart_rx_end=(unsigned)observed[2];
                            avr->data[0x3f]&=(uint8_t)~2u; /* emulated EEPE completion */
                            soft35_busy_released=1;
                        }
                        if(soft36_nominal&&soft35_save_cycle){
                            const unsigned busy=(avr->data[0x3f]&2u)!=0u;
                            if(soft37){
                                if((avr->data[0xc0]&0x08u)!=0u)soft37_dor_seen=1;
                                if(observed[2]>soft37_rx_before){
                                    if(soft34_stop_active)soft37_rx_during_fault+=(unsigned)(
                                        observed[2]-soft37_rx_before);
                                    soft37_rx_before=observed[2];
                                }
                                if(observed[4]>soft37_last_twi_observed){
                                    if(busy)soft37_twi_eepe_isr+=(unsigned)(
                                        observed[4]-soft37_last_twi_observed);
                                    soft37_last_twi_observed=observed[4];
                                }
                                if(avr->pc==soft34_stop+0x2au){
                                    soft37_stop_wait++;
                                    if(!soft37_first_stop)soft37_first_stop=avr->cycle;
                                    if(busy)soft37_twi_eepe_stop++;
                                    else if(soft36_windows)soft37_twi_after_eeprom++;
                                }
                            }
                            if(busy&&!soft36_eepe_active){
                                soft36_eepe_active=1;
                                soft36_eepe_begin=avr->cycle;
                                soft36_windows++;
                                if(soft37&&!soft37_first_eepe)
                                    soft37_first_eepe=avr->cycle;
                            }else if(!busy&&soft36_eepe_active){
                                const unsigned us=(unsigned)((avr->cycle-
                                    soft36_eepe_begin)*1000000u/clock);
                                if(us<soft36_min_window_us)soft36_min_window_us=us;
                                if(us>soft36_max_window_us)soft36_max_window_us=us;
                                soft36_eepe_active=0;
                                if(soft37)soft37_last_eepe_end=avr->cycle;
                            }
                            if(busy&&(avr->pc==soft35_eeread_pc||
                                       avr->pc==soft35_eewrite_pc))
                                soft36_wait_hits++;
                            if(busy&&avr->data[soft34_overflow])
                                soft36_overflow_during_eepe=1;
                            if(avr->data[soft34_overflow]&&!soft36_last_overflow)
                                soft36_last_overflow=avr->cycle;
                            if(soft37&&avr->data[soft34_overflow]&&
                               !soft37_first_overflow)soft37_first_overflow=avr->cycle;
                            if(observed[2]>soft36_rx_before){
                                if(busy)soft36_uart_during_eepe+=(unsigned)(
                                    observed[2]-soft36_rx_before);
                                soft36_rx_before=observed[2];
                            }
                            while(soft36_uart_sent<12u&&contact_elapsed>=
                                  (avr_cycle_count_t)((soft37?soft37_uart_us:50000u)+
                                      soft36_uart_sent*1042u)*
                                      (clock/1000000u)){
                                static const char rx[]="x\n@2|x\n@2|x\n";
                                if(soft38&&soft38_input_count<16u)
                                    soft38_input_start[soft38_input_count++]=avr->cycle;
                                avr_raise_irq(uart_input,(uint8_t)rx[soft36_uart_sent++]);
                                if(soft37&&soft34_stop_active)soft37_uart_sent_during_fault++;
                            }
                            if(soft37_dor&&!soft37_dor_sent&&contact_elapsed>=
                               (avr_cycle_count_t)(soft37_uart_us+1500u)*
                                    (clock/1000000u)){
                                /* 80 instantaneous bytes intentionally violate 9600 baud:
                                 * only a negative of the simulator's 64-byte FIFO. */
                                for(unsigned j=0;j<80u;j++)avr_raise_irq(uart_input,'\n');
                                soft37_dor_sent=80;
                                if(avr->data[0xc0]&0x08u)soft37_dor_seen=1;
                            }
                        }
                        if(soft35&&!soft35_fresh_low&&avr->data[soft31_started])
                            soft35_stale_started=1;
                        if(soft35_fresh&&soft35_save_cycle&&
                           !soft35_fresh_cycle&&soft34_high==soft34_count&&
                           contact_elapsed>=(avr_cycle_count_t)(soft35_busy_us+150000u)*
                               clock/1000000u&&
                           !avr->data[in_menu_addr]&&!avr->data[in_action_addr]&&
                           read_u16(avr,menu_addr)==0&&avr->data[soft31_mode]==1u&&
                           avr->data[soft31_pending]==0u&&!avr->data[soft34_overflow])
                            soft35_fresh_cycle=avr->cycle;
                        if(soft35_fresh_cycle&&!soft35_fresh_low){
                            soft31_ext.value&=(uint8_t)~0x20u;
                            if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                            avr_raise_irq(soft31_d5,0);soft35_fresh_low=1;
                        }
                        if(soft35_fresh_low&&!soft35_fresh_high&&avr->cycle>=
                           soft35_fresh_cycle+(avr_cycle_count_t)130u*clock/1000u){
                            soft31_ext.value|=0x20u;
                            if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                            avr_raise_irq(soft31_d5,1);soft35_fresh_high=1;
                        }
                        if(soft35_fresh_low&&avr->data[soft31_started])soft35_fresh_started=1;
                        if((!soft35||soft35_save_cycle)&&
                           (soft37||contact_elapsed>=
                               (avr_cycle_count_t)start_ms*clock/1000u)){
                            const uint8_t stable=avr->data[soft34_stable];
                            if(stable!=soft34_last_stable){
                                if(stable==0u)soft34_qualified++;
                                soft34_last_stable=stable;
                            }
                            if(avr->data[soft31_pending]>soft34_max_pending)
                                soft34_max_pending=avr->data[soft31_pending];
                            if(avr->data[soft34_overflow])soft34_overflow_seen=1;
                            if(avr->data[soft31_started])soft34_started_seen=1;
                            if(avr->pc==soft34_lcd)soft34_lcd_entries++;
                            const avr_cycle_count_t end=(avr_cycle_count_t)(
                                start_ms+(soft34_count-1u)*soft34_period+
                                soft34_width+100u)*clock/1000u;
                            if(soft37||contact_elapsed<end){
                                if(soft34_stop_active&&avr->pc==soft34_timeout){
                                    soft34_stop_active=0;soft34_timeouts++;
                                    if(soft37&&soft37_twi_start){
                                        const unsigned us=(unsigned)((avr->cycle-
                                            soft37_twi_start)*1000000u/clock);
                                        if(us<soft37_timeout_min)soft37_timeout_min=us;
                                        if(us>soft37_timeout_max)soft37_timeout_max=us;
                                        soft37_twi_timeout++;
                                        soft37_twi_start=0;
                                    }
                                }else if(!soft34_stop_active&&soft34_stalls<soft34_fault_limit&&
                                         avr->pc==soft34_stop+0x2au&&
                                         (!soft37||(contact_elapsed>=
                                            (avr_cycle_count_t)soft37_phase_us*clock/1000000u&&
                                           contact_elapsed<
                                            (avr_cycle_count_t)(soft37_phase_us+soft37_span_us)*
                                            clock/1000000u))){
                                    soft34_stop_active=1;soft34_stalls++;
                                    if(soft37){soft37_twi_start=avr->cycle;soft37_stall_wait++;}
                                }
                                if(soft34_stop_active)avr->data[0xbcu]|=0x10u;
                            }
                        }
                    }
                    if(!soft31_pre_sample&&elapsed>=
                       (avr_cycle_count_t)(soft31_slow?2700u:1180u)*clock/1000u){
                        soft31_pre_pending=avr->data[soft31_pending];
                        soft31_pre_mode=read_u16(avr,soft31_table+10u*20u+4u);
                        soft31_pre_in_menu=avr->data[in_menu_addr];
                        soft31_pre_sample=1;
                    }
                    if(soft31_pre_sample&&!soft31_mode_changed&&
                       read_u16(avr,soft31_table+10u*20u+4u)!=soft31_pre_mode){
                        soft31_mode_changed=1;
                        soft31_mode_change_in_menu=avr->data[in_menu_addr];
                        soft32_mode_pending_at_change=avr->data[soft31_pending];
                        soft33_change_cycle=avr->cycle;
                        soft33_twi_at_change=observed[4];
                    }
                    if(soft33_contact&&soft31_mode_changed&&!soft33_epoch_seen){
                        if(avr->data[soft31_pending]>soft33_pending_pre_epoch_max){
                            soft33_pending_pre_epoch_max=avr->data[soft31_pending];
                            if(!soft33_first_pending_cycle)
                                soft33_first_pending_cycle=avr->cycle;
                        }
                        if(avr->pc==soft33_lcd_pc)soft33_lcd_entries++;
                        if(avr->data[soft31_mode]!=(uint8_t)soft31_pre_mode){
                            soft33_epoch_seen=1;
                            soft33_epoch_cycle=avr->cycle;
                            soft33_pending_at_epoch=avr->data[soft31_pending];
                        }
                    }
                    if(soft33_stall&&soft31_mode_changed&&!soft33_epoch_seen){
                        if(soft33_stop_active&&avr->pc==soft33_timeout){
                            soft33_stop_active=0;
                            soft33_timeouts++;
                        }else if(!soft33_stop_active&&soft33_stalls<soft33_max_stalls&&
                                 avr->pc==soft33_stop+0x2au){
                            soft33_stop_active=1;
                            soft33_stalls++;
                        }
                        if(soft33_stop_active)avr->data[0xbcu]|=0x10u;
                    }
                    if(soft32_wrap&&!soft32_wrap_done&&elapsed>=
                        (avr_cycle_count_t)(soft31_slow?2850u:1200u)*clock/1000u){
                        /* Cross UINT32_MAX during real Remote Edit/Save. */
                        write_u32(avr,soft32_millis,UINT32_MAX-180u);
                        soft32_wrap_done=1;
                    }
                    if(soft32_wrap_done&&!soft32_rollover_seen&&
                       read_u32(avr,soft32_millis)<180u)
                        soft32_rollover_seen=1;
                    if(soft32_fault&&soft31_mode_changed&&!soft32_fault_refresh){
                        avr->data[soft32_cache]=0;
                        avr->data[soft32_val]=1;
                        soft32_fault_refresh=1;
                        soft32_fault_in_menu=avr->data[in_menu_addr];
                    }
                    if(soft32_fault_refresh&&!soft32_fault_timeout_hit){
                        if(avr->pc==soft32_timeout){
                            soft32_fault_timeout_hit=1;
                            soft32_fault_end=avr->cycle;
                            soft32_fault_active=0;
                        }else if(avr->pc==soft32_stop+0x2au){
                            soft32_fault_wait_hits++;
                            if(!soft32_fault_active){
                                soft32_fault_active=1;
                                soft32_fault_start=avr->cycle;
                            }
                        }
                        if(soft32_fault_active)avr->data[0xbcu]|=0x10u;
                    }
                    if(soft31_mode_changed){
                        if(avr->data[soft31_pending]>soft32_mode_pending_max)
                            soft32_mode_pending_max=avr->data[soft31_pending];
                        if(avr->data[soft31_started]&&avr->data[in_menu_addr])
                            soft32_replay_seen=1;
                    }
                    if(read_u16(avr,menu_addr)==8&&avr->data[in_action_addr])
                        soft31_save_seen=1;
                    if(soft31_fresh){
                        if(!soft31_new_low&&elapsed>=
                           (avr_cycle_count_t)(soft31_slow?7800u:3900u)*clock/1000u){
                            soft31_ext.value&=(uint8_t)~0x20u;
                            if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                            avr_raise_irq(soft31_d5,0);soft31_new_low=1;
                        }
                        if(soft31_new_low&&!soft31_new_high&&elapsed>=
                           (avr_cycle_count_t)(soft31_slow?8100u:4100u)*clock/1000u){
                            soft31_ext.value|=0x20u;
                            if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft31_ext))return 2;
                            avr_raise_irq(soft31_d5,1);soft31_new_high=1;
                        }
                    }
                    while(soft31_uart_sent<12u&&elapsed>=low_at+
                        (avr_cycle_count_t)soft31_uart_sent*1042u*(clock/1000000u)){
                        static const char rx[]="x\n@2|x\n@2|x\n";
                        avr_raise_irq(uart_input,(uint8_t)rx[soft31_uart_sent++]);
                    }
                }
                if(soft26){
                    const avr_cycle_count_t elapsed=avr->cycle-soft08_start;
                    if(soft27){
                        const avr_cycle_count_t start_at=
                            (avr_cycle_count_t)(soft26_stop_ms-6u)*clock/1000u;
                        const avr_cycle_count_t char_cycles=(avr_cycle_count_t)1042u*clock/1000000u;
                        while(soft27_uart_sent<12u&&elapsed>=
                              start_at+soft27_uart_sent*char_cycles){
                            static const char rx[]="x\n@2|x\n@2|x\n";
                            avr_raise_irq(uart_input,(uint8_t)rx[soft27_uart_sent++]);
                        }
                        if(!soft27_fault_refresh&&elapsed>=start_at){
                            avr->data[soft27_cache_addr]=0;
                            avr->data[soft27_val_addr]=1;
                            soft27_fault_refresh=1;
                        }
                    }
                    if(!soft26_clock_preset){
                        if(soft26_wrap)write_u32(avr,soft26_millis_addr,
                            UINT32_MAX-soft26_stop_ms+5u);
                        soft26_clock_preset=1;
                    }
                    if(!soft26_high_sent&&elapsed>=(avr_cycle_count_t)100*clock/1000){
                        soft25_ext.value|=0x20u;
                        if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft25_ext))return 2;
                        avr_raise_irq(soft25_d5,1);soft26_high_sent=1;
                    }
                    if(!soft26_low_sent&&elapsed>=(avr_cycle_count_t)200*clock/1000){
                        soft25_ext.value&=(uint8_t)~0x20u;
                        if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft25_ext))return 2;
                        avr_raise_irq(soft25_d5,0);soft26_low_sent=1;
                    }
                    if(!soft26_stop_sent&&elapsed>=
                        (avr_cycle_count_t)soft26_stop_ms*clock/1000){
                        soft25_ext.value|=0x20u;
                        if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft25_ext))return 2;
                        avr_raise_irq(soft25_d5,1);soft26_stop_sent=1;
                        soft26_release_cycle=avr->cycle;
                        soft26_step_at_release=soft24_step_rises;
                        soft26_twi_at_release=observed[4];
                        soft27_uart_at_release=observed[2];
                        soft26_action_at_release=avr->data[in_action_addr];
                        soft26_started_at_release=avr->data[soft25_started_addr];
                        soft26_millis_at_release=read_u32(avr,soft26_millis_addr);
                    }
                    if(soft28){
                        /* SOFT-29 deliberately moves a second, individually
                         * debounced contact toward the blocking LCD repaint.
                         * SOFT-28's wider-separated contacts stay unchanged. */
                        const unsigned later=soft30?0u:soft29?1u:(soft26_stop_ms<230u)?4u:3u;
                        while(soft28_next_edge<2u*later){
                            const unsigned i=soft28_next_edge;
                            const unsigned when=soft29?
                                soft29_second+(i%2u?soft29_width:0u):
                                450u+(i/2u)*180u+(i%2u?50u:0u);
                            if(elapsed<(avr_cycle_count_t)when*clock/1000u)break;
                            const unsigned state=i%2u?1u:0u;
                            if(state)soft25_ext.value|=0x20u;
                            else soft25_ext.value&=(uint8_t)~0x20u;
                            if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft25_ext))return 2;
                            avr_raise_irq(soft25_d5,state);
                            soft28_next_edge++;
                        }
                        while(soft28_next_sample<5u&&elapsed>=
                            (avr_cycle_count_t)(soft29?soft29_sample_ms[soft28_next_sample]:
                                soft28_sample_ms[soft28_next_sample])*clock/1000u){
                            const unsigned i=soft28_next_sample++;
                            soft28_states[i]=avr->data[soft25_started_addr];
                            soft28_actions[i]=avr->data[in_action_addr];
                            soft28_stable[i]=avr->data[soft25_stable_addr];
                            soft28_armed[i]=avr->data[soft24_remote_addr];
                            soft28_steps[i]=soft24_step_rises;
                            if(soft29){
                                soft29_last_reads[i]=avr->data[soft29_last_read_addr];
                                soft29_last_changes[i]=read_u32(avr,soft29_last_change_addr);
                                soft29_millis_samples[i]=read_u32(avr,soft26_millis_addr);
                                soft29_sample_pcs[i]=avr->pc;
                            }
                        }
                    }
                    if(soft30&&!soft30_switched&&elapsed>=
                       (avr_cycle_count_t)1100u*clock/1000u){
                        const unsigned initial=read_u16(avr,menu_addr+10u*20u+4u);
                        if(initial!=(unsigned)(soft30_hold_entry?0:1))return 2;
                        soft30_pre_started=avr->data[soft25_started_addr];
                        soft30_pre_action=avr->data[in_action_addr];
                        soft30_pre_pending=avr->data[soft30_pending_addr];
                        if(soft30_hold_entry){
                            /* QA-only stale IRQ queue image; the native gate
                             * generates it via Timer1 during blocked Hold. */
                            avr->data[soft30_pending_addr]=1;
                            avr->data[menu_addr+10u*20u+4u]=1;
                            avr->data[menu_addr+10u*20u+5u]=0;
                        }else if(!strcmp(soft30_name,"pulse_to_hold")){
                            avr->data[menu_addr+10u*20u+4u]=0;
                            avr->data[menu_addr+10u*20u+5u]=0;
                        }else if(soft30_overrun){
                            avr->data[soft30_pending_addr]=3;
                            avr->data[soft30_overflow_addr]=1;
                        }
                        soft30_switched=1;
                    }
                    if(soft30&&soft30_fresh&&soft30_switched){
                        if(!soft30_new_low&&elapsed>=
                           (avr_cycle_count_t)1250u*clock/1000u){
                            soft25_ext.value&=(uint8_t)~0x20u;
                            if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft25_ext))return 2;
                            avr_raise_irq(soft25_d5,0);soft30_new_low=1;
                        }
                        if(soft30_new_low&&!soft30_new_high&&elapsed>=
                           (avr_cycle_count_t)1370u*clock/1000u){
                            soft25_ext.value|=0x20u;
                            if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft25_ext))return 2;
                            avr_raise_irq(soft25_d5,1);soft30_new_high=1;
                        }
                    }
                    if(!soft26_first_start&&avr->data[soft25_started_addr])
                        soft26_first_start=avr->cycle;
                    const int started=avr->data[soft25_started_addr]!=0;
                    if(started&&!soft26_old_started)soft26_start_events++;
                    if(!started&&soft26_old_started)soft26_stop_events++;
                    soft26_old_started=started;
                    if(soft26_stop_sent&&!soft26_stopped_cycle&&
                        avr->data[soft25_stable_addr]&&
                        !avr->data[soft25_started_addr]&&
                        !avr->data[in_action_addr]&&
                        !avr->data[soft24_rng_addr]&&
                        (avr->data[0x2b]&(1u<<7))==0){
                        soft26_stopped_cycle=avr->cycle;
                        soft26_step_at_stop=soft24_step_rises;
                        soft26_twi_at_stop=observed[4];
                        soft27_uart_at_stop=observed[2];
                        soft26_millis_at_stop=read_u32(avr,soft26_millis_addr);
                    }
                } else if(soft25){
                    const avr_cycle_count_t elapsed=avr->cycle-soft08_start;
                    while(soft25_next_event<7&&elapsed>=
                        (avr_cycle_count_t)soft25_events_ms[soft25_next_event]*clock/1000){
                        const unsigned state=soft25_events_value[soft25_next_event++];
                        if(state)soft25_ext.value|=0x20u;
                        else soft25_ext.value&=(uint8_t)~0x20u;
                        if(avr_ioctl(avr,AVR_IOCTL_IOPORT_SET_EXTERNAL('D'),&soft25_ext))return 2;
                        avr_raise_irq(soft25_d5,state);
                    }
                    while(soft25_next_check<8&&elapsed>=
                        (avr_cycle_count_t)soft25_checks_ms[soft25_next_check]*clock/1000){
                        const unsigned i=soft25_next_check++;
                        soft25_steps[i]=soft24_step_rises;
                        soft25_armed[i]=avr->data[soft24_remote_addr];
                        soft25_started[i]=avr->data[soft25_started_addr];
                        soft25_action[i]=avr->data[in_action_addr];
                        soft25_rng[i]=avr->data[soft24_rng_addr];
                        soft25_stable[i]=avr->data[soft25_stable_addr];
                    }
                }
                if(soft27&&soft27_fault_refresh&&!soft27_fault_timeout_hit){
                    if(avr->pc==soft27_timeout_pc){
                        soft27_fault_timeout_hit=1;
                        soft27_fault_active=0;
                    }else if(avr->pc==soft27_stop_pc+0x2au){
                        soft27_fault_wait_hits++;
                        soft27_fault_active=1;
                    }
                    if(soft27_fault_active)avr->data[0xbcu]|=0x10u;
                }
                if(soft22&&soft22_wrap&&soft21_target&&!soft22_wrap_done){
                    /* Test-only SRAM clock setup: simulate millis() reaching
                     * UINT32_MAX during the actual USB entry quarantine. */
                    if(soft21_target<=soft08_start)return 2;
                    uint32_t to_entry=(uint32_t)((soft21_target-soft08_start)*1000/clock);
                    soft22_preset=UINT32_MAX-to_entry-5u;
                    write_u32(avr,soft22_millis_addr,soft22_preset);
                    soft22_wrap_done=1;
                }
                while(soft08_event_index+1<event_count &&
                  avr->cycle >= soft08_start + (avr_cycle_count_t)events[soft08_event_index+1].ms * clock / 1000) {
                    const struct Soft08Event *ev=&events[++soft08_event_index];
                    avr_raise_irq(enc_a,ev->a);avr_raise_irq(enc_b,ev->b);avr_raise_irq(enc_btn,ev->btn);
                }
                int m=read_u16(avr,menu_addr), im=avr->data[in_menu_addr], ia=avr->data[in_action_addr];
                if(soft21&&!soft21_entry_cycle&&m==9&&ia==1)
                    soft21_entry_cycle=avr->cycle;
                if(soft22&&soft21_entry_cycle){
                    if(!soft22_arm_cycle&&avr->data[soft22_guard_addr]){
                        soft22_arm_cycle=avr->cycle;
                        soft22_arm_ms=read_u32(avr,soft22_start_addr);
                        soft22_arm_timer1=observed[0];soft22_arm_twi=observed[4];
                    } else if(soft22_arm_cycle&&!soft22_disarm_cycle&&
                              !avr->data[soft22_guard_addr]){
                        soft22_disarm_cycle=avr->cycle;
                        soft22_disarm_ms=read_u32(avr,soft22_millis_addr);
                        soft22_disarm_timer1=observed[0];soft22_disarm_twi=observed[4];
                    }
                }
                if(soft22_fault&&soft22_arm_cycle&&!soft22_fault_refresh&&
                    avr->cycle>=soft22_arm_cycle+(avr_cycle_count_t)soft22_fault_us*(clock/1000000u)){
                    avr->data[soft22_cache]=0;
                    avr->data[soft22_val]=1;
                    soft22_fault_refresh=1;
                }
                if(soft22_fault&&soft22_fault_refresh&&!soft22_fault_timeout_hit){
                    if(avr->pc==soft22_timeout){
                        soft22_fault_timeout_hit=1;
                        soft22_fault_end=avr->cycle;
                        soft22_fault_active=0;
                    } else if(avr->pc==soft22_stop+0x2au){
                        soft22_fault_wait_hits++;
                        if(!soft22_fault_active){
                            soft22_fault_active=1;
                            soft22_fault_start=avr->cycle;
                        }
                    }
                    if(soft22_fault_active)avr->data[0xbcu]|=0x10u;
                }
                if((m!=previous_menu||im!=previous_in_menu||ia!=previous_action) && step%250==0) {
                    printf("SOFT08_MENU step=%lu ms=%llu menu=%d in_menu=%d in_action=%d boot=%u\n",
                    step,(unsigned long long)((avr->cycle-soft08_start)*1000/clock),m,im,ia,avr->data[boot_addr]);
                    previous_menu=m;previous_in_menu=im;previous_action=ia;
                }
                if(soft20){
                    const avr_cycle_count_t elapsed=avr->cycle-soft08_start;
                    const avr_cycle_count_t per_us=clock/1000000u;
                    if(soft21&&soft21_target){
                        const avr_cycle_count_t first_input=soft22?
                            (avr_cycle_count_t)((int64_t)soft21_target+
                                (int64_t)soft22_offset*(int64_t)per_us):
                            soft21_target-(avr_cycle_count_t)soft21_lead*per_us;
                        while(preentry_sent<(unsigned)pump_frame_len&&
                            avr->cycle>=first_input+
                                (avr_cycle_count_t)preentry_sent*1042u*per_us){
                            if(!preentry_sent)soft21_first_input_cycle=avr->cycle;
                            avr_raise_irq(uart_input,(uint8_t)pump_frame[preentry_sent++]);
                        }
                    } else if(!soft21&&soft20_first_eepe){
                        while(preentry_sent<(unsigned)pump_frame_len&&
                            avr->cycle>=soft20_first_eepe+
                              (soft20_phase_us+preentry_sent*1042u)*per_us){
                            avr_raise_irq(uart_input,(uint8_t)pump_frame[preentry_sent++]);
                        }
                    }
                    if(elapsed>=(avr_cycle_count_t)5000*clock/1000u&&
                        !prefresh_sampled){
                        pre_fresh_usb=avr->data[soft20_usb_addr];
                        pre_fresh_step=soft20_step_rises;
                        prefresh_sampled=1;
                    }
                    while(fresh_sent<(unsigned)pump_frame_len&&
                          elapsed>=(avr_cycle_count_t)5150*clock/1000u+
                          (avr_cycle_count_t)fresh_sent*1042u*per_us){
                        avr_raise_irq(uart_input,(uint8_t)pump_frame[fresh_sent++]);
                    }
                    if(!fresh_stop_sent&&elapsed>=(avr_cycle_count_t)5700*clock/1000u){
                        avr_raise_irq(uart_input,'x');fresh_stop_sent=1;
                    }
                    if(elapsed>=(avr_cycle_count_t)6000*clock/1000u)break;
                } else if(soft24){
                    if(avr->cycle>=soft08_start+(avr_cycle_count_t)(soft30?1700:soft28?1200:soft26?900:soft25?800:100)*clock/1000)break;
                } else if(avr->cycle >= soft08_start+
                   (avr_cycle_count_t)(soft35?(soft31_slow?10800:6200):
                       (soft31_slow?9000:4400))*clock/1000)break;
            }
        }
        /* Harmless delimiter bytes; no START frame or motor operation is sent. */
        if (!soft20 && !soft24 && step >= 100000u && (step - 100000u) % 10000u == 0 && injected < 20) {
            avr_raise_irq(uart_input, (uint32_t)'\n');
            injected++;
        }
        uint32_t pc_before = avr->pc;
        if(soft38&&soft35_save_cycle&&pc_before==soft38_udr_pc&&
           soft38_read_count<32u)
            soft38_udr_read[soft38_read_count++]=avr->cycle;
        if(soft20&&pc_before==soft20_eepe_pc){
            soft20_eepe_count++;
            if(soft23_trace){
                if(soft23_count>=sizeof(soft23_eep)/sizeof(soft23_eep[0]))return 2;
                soft23_eep[soft23_count++]=(struct Soft23EepEvent){
                    read_u16(avr,0x0041),avr->data[0x0040],avr->cycle};
            }
            if(!soft20_first_eepe){
                soft20_first_eepe=avr->cycle;
                soft20_rx_at_eepe=(unsigned)observed[2];
                soft20_timer_at_eepe=(unsigned)observed[0];
            }
        }
        if (pc_before+1 >= (uint32_t)length) { fputs("PC_OUT_OF_CODE\n",stderr); return 2; }
        uint16_t instruction = (uint16_t)avr->flash[pc_before] | ((uint16_t)avr->flash[pc_before+1] << 8);
        /* Force the simavr execution fast-path to stop after this instruction.
         * Timers/interrupts may then fire before the next observation. */
        avr->run_cycle_count = 0;
        avr_run(avr);
        if(soft20){
            const int step_high=(avr->data[0x2b]&(1u<<7))!=0;
            if(step_high&&!soft20_old_step)soft20_step_rises++;
            soft20_old_step=step_high;
        }
        if(soft24){
            const int step_high=(avr->data[0x2b]&(1u<<7))!=0;
            if(step_high&&!soft24_old_step){
                soft24_step_rises++;
                if(soft26&&soft26_stop_sent)
                    soft26_last_post_release_step_cycle=avr->cycle;
            }
            if(soft26&&!soft26_first_step&&step_high&&!soft24_old_step)
                soft26_first_step=avr->cycle;
            soft24_old_step=step_high;
        }
        if(soft31){
            const int step_high=(avr->data[0x2b]&(1u<<7))!=0;
            if(step_high&&!soft31_old_step)soft31_steps++;
            soft31_old_step=step_high;
        }
        for (unsigned i = 0; i < 5; i++) if (avr->pc == vector_pc[i]) observed[i]++;
        if(soft21&&preentry_sent&&!soft21_first_rx_cycle&&avr->pc==vector_pc[2])
            soft21_first_rx_cycle=avr->cycle;
        if(soft09 && avr->pc == vector_pc[4]) {
            last_twi_cycle=avr->cycle;
            if(fine_first_step && !twi_after_last_cycle) twi_after_last_cycle=avr->cycle;
        }

        if(soft09 && !fine_start_step && read_u16(avr,menu_addr)==8 && avr->data[in_action_addr]==1) {
            fine_start_step=step;
            avr_eeprom_desc_t first={.ee=ee_fine_previous,.offset=0,.size=1024};
            if(avr_ioctl(avr,AVR_IOCTL_EEPROM_GET,&first))return 2;
        }
        if(soft09 && fine_start_step && step-fine_start_step<300000u) {
            avr_eeprom_desc_t fine={.ee=ee_fine_current,.offset=0,.size=1024};
            if(avr_ioctl(avr,AVR_IOCTL_EEPROM_GET,&fine))return 2;
            unsigned changed=0;
            for(unsigned j=0;j<1024;j++) if(ee_fine_current[j]!=ee_fine_previous[j])changed++;
            if(changed) {
                if(!fine_first_step) {
                    fine_first_step=step;fine_first_cycle=avr->cycle;
                    fine_twi_first=observed[4];fine_timer_first=observed[0];
                    twi_before_first_cycle=last_twi_cycle;
                }
                fine_samples++;fine_changed_bytes+=changed;
                fine_last_step=step;fine_last_cycle=avr->cycle;
                fine_twi_last=observed[4];fine_timer_last=observed[0];
                twi_after_last_cycle=0;
                memcpy(ee_fine_previous,ee_fine_current,1024);
            }
        }

        if(soft08 && step%1024==0) {
            avr_eeprom_desc_t check={.ee=ee_checkpoint,.offset=0,.size=1024};
            if(avr_ioctl(avr,AVR_IOCTL_EEPROM_GET,&check))return 2;
            if(memcmp(ee_last,ee_checkpoint,1024)) {
                if(!eeprom_change_batches){eeprom_first_step=step;first_twi=observed[4];first_timer1=observed[0];first_uart_rx=observed[2];}
                eeprom_change_batches++;eeprom_last_step=step;
                last_twi=observed[4];last_timer1=observed[0];last_uart_rx=observed[2];
                memcpy(ee_last,ee_checkpoint,1024);
            }
        }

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
    if (use_virtual_lcd) {
        ee_desc.ee = ee_after;
        if (avr_ioctl(avr,AVR_IOCTL_EEPROM_GET,&ee_desc)) return 2;
        unsigned long different = 0;
        for (unsigned k = 0; k < 1024; k++) if (ee_before[k] != ee_after[k]) different++;
        unsigned lcd_ready = avr->data[lcd_ready_address];
        printf("SOFT07_LCD_RESULT ready=%u i2c_starts=%lu i2c_address_acks=%lu i2c_data_acks=%lu i2c_reads=%lu eeprom_changed=%lu\n",
            lcd_ready,lcd.starts,lcd.address_acks,lcd.data_acks,lcd.reads,different);
        if(soft24){
            FILE *reboot_record=fopen(argv[18],"wb");
            if(!reboot_record || fwrite(ee_after,1,1024,reboot_record)!=1024 ||
               fclose(reboot_record))return 2;
            if(soft31_reboot){
                printf("SOFT31_REBOOT_RESULT ready=%u boot=%u saved_mode=%u "
                    "menu=%u in_menu=%u in_action=%u rng=%u started=%u "
                    "step_high=%u eeprom_changed=%lu timer1=%lu heap_gap=%u\n",
                    avr->data[lcd_ready_address],avr->data[boot_addr],
                    read_u16(avr,soft31_table+10u*20u+4u),read_u16(avr,menu_addr),
                    avr->data[in_menu_addr],avr->data[in_action_addr],
                    avr->data[soft24_rng_addr],avr->data[soft31_started],
                    (unsigned)((avr->data[0x2b]&(1u<<7))!=0),different,
                    observed[0],min_heap_gap);
            }
            if(soft28){
                if(soft30){
                    printf("SOFT30_MODE_RESULT case=%s switched=%d initial_mode=%u final_mode=%u "
                        "pre_started=%u pre_action=%u pre_pending=%u fresh_low=%d fresh_high=%d "
                        "started=%u action=%u rng=%u step_high=%u pending=%u overflow=%u "
                        "armed=%u steps=%lu uart_sent=%u uart_rx=%lu twi_timeout=%u "
                        "eeprom_changed=%lu min_heap_gap=%u elapsed_ms=%llu\n",
                        soft30_name,soft30_switched,(unsigned)(soft30_hold_entry?0:1),
                        read_u16(avr,menu_addr+10u*20u+4u),
                        soft30_pre_started,soft30_pre_action,soft30_pre_pending,
                        soft30_new_low,soft30_new_high,
                        avr->data[soft25_started_addr],avr->data[in_action_addr],
                        avr->data[soft24_rng_addr],
                        (unsigned)((avr->data[0x2b]&(1u<<7))!=0),
                        avr->data[soft30_pending_addr],avr->data[soft30_overflow_addr],
                        avr->data[soft24_remote_addr],soft24_step_rises,
                        soft27_uart_sent,observed[2],soft27_fault_timeout_hit,
                        different,min_heap_gap,
                        soft08_start?(unsigned long long)((avr->cycle-soft08_start)*1000u/clock):0ull);
                }
                printf("%s ready=%u boot=%u cal=%u release_ms=%u wrap=%d high=%d low=%d released=%d edges=%u samples=%u start_events=%u stop_events=%u steps=%lu rng=%u action=%u started=%u stable=%u armed=%u usb=%u step_high=%u eeprom_changed=%lu uart_sent=%u uart_rx=%lu twi_fault=%u twi_wait=%u twi_timeout=%u min_heap_gap=%u second_low_ms=%u second_width_ms=%u first_start_us=%llu",
                    soft29?"SOFT29_CLOSE_RESULT":"SOFT28_PULSE_RESULT",
                    avr->data[lcd_ready_address],avr->data[boot_addr],
                    read_u16(avr,menu_addr+7u*20u+4u),soft26_stop_ms,
                    soft26_wrap,soft26_high_sent,soft26_low_sent,
                    soft26_stop_sent,soft28_next_edge,soft28_next_sample,
                    soft26_start_events,soft26_stop_events,soft24_step_rises,
                    avr->data[soft24_rng_addr],avr->data[in_action_addr],
                    avr->data[soft25_started_addr],avr->data[soft25_stable_addr],
                    avr->data[soft24_remote_addr],avr->data[soft24_usb_addr],
                    (unsigned)((avr->data[0x2b]&(1u<<7))!=0),different,
                    soft27_uart_sent,observed[2],soft27_fault_refresh,
                    soft27_fault_wait_hits,soft27_fault_timeout_hit,min_heap_gap,
                    soft29_second,soft29_width,
                    soft26_first_start?(unsigned long long)((soft26_first_start-soft08_start)*1000000u/clock):0ull);
                for(unsigned i=0;i<5u;i++)printf(" p%u=%u,%u,%lu,%u,%u",i,
                    soft28_states[i],soft28_actions[i],soft28_steps[i],
                    soft28_stable[i],soft28_armed[i]);
                if(soft29)for(unsigned i=0;i<5u;i++)
                    printf(" q%u=%u,%u,%u,%u",i,soft29_last_reads[i],
                        soft29_last_changes[i],soft29_millis_samples[i],soft29_sample_pcs[i]);
                putchar('\n');
                avr_terminate(avr);return 0;
            }
            if(soft26){
                printf("SOFT26_STOP_RESULT ready=%u boot=%u cal=%u stop_ms=%u wrap=%d clock_preset=%d high=%d low=%d released=%d armed=%u start_events=%u stop_events=%u start_cycle=%llu first_step_cycle=%llu release_cycle=%llu stopped_cycle=%llu last_post_release_step=%llu step_release=%lu step_stopped=%lu step_final=%lu twi_release=%lu twi_stopped=%lu action_release=%d started_release=%d millis_release=%u millis_stopped=%u rng_final=%u started_final=%u action_final=%u stable_final=%u step_high=%u usb=%u eeprom_changed=%lu timer1=%lu\n",
                    avr->data[lcd_ready_address],avr->data[boot_addr],
                    read_u16(avr,menu_addr+7u*20u+4u),soft26_stop_ms,
                    soft26_wrap,soft26_clock_preset,soft26_high_sent,
                    soft26_low_sent,soft26_stop_sent,
                    avr->data[soft24_remote_addr],
                    soft26_start_events,soft26_stop_events,
                    (unsigned long long)soft26_first_start,
                    (unsigned long long)soft26_first_step,
                    (unsigned long long)soft26_release_cycle,
                    (unsigned long long)soft26_stopped_cycle,
                    (unsigned long long)soft26_last_post_release_step_cycle,
                    soft26_step_at_release,soft26_step_at_stop,
                    soft24_step_rises,soft26_twi_at_release,
                    soft26_twi_at_stop,soft26_action_at_release,
                    soft26_started_at_release,soft26_millis_at_release,
                    soft26_millis_at_stop,avr->data[soft24_rng_addr],
                    avr->data[soft25_started_addr],avr->data[in_action_addr],
                    avr->data[soft25_stable_addr],
                    (unsigned)((avr->data[0x2b]&(1u<<7))!=0),
                    avr->data[soft24_usb_addr],different,observed[0]);
                if(soft27)printf("SOFT27_CONCURRENT_RESULT uart_sent=%u uart_rx=%lu uart_at_release=%lu uart_at_stop=%lu twi_at_release=%lu twi_at_stop=%lu twi_final=%lu fault_refresh=%u fault_wait_hits=%u fault_timeout_hit=%u\n",
                    soft27_uart_sent,observed[2],soft27_uart_at_release,
                    soft27_uart_at_stop,soft26_twi_at_release,
                    soft26_twi_at_stop,observed[4],soft27_fault_refresh,
                    soft27_fault_wait_hits,soft27_fault_timeout_hit);
                avr_terminate(avr);return 0;
            }
            if(soft25){
                printf("SOFT25_REMOTE_RESULT ready=%u boot=%u cal=%u checks=%u events=%u eeprom_changed=%lu timer1=%lu step_high=%u usb=%u",
                    avr->data[lcd_ready_address],avr->data[boot_addr],
                    read_u16(avr,menu_addr+7u*20u+4u),soft25_next_check,
                    soft25_next_event,different,observed[0],
                    (unsigned)((avr->data[0x2b]&(1u<<7))!=0),
                    avr->data[soft24_usb_addr]);
                for(unsigned i=0;i<8;i++)printf(" c%u=%lu,%u,%u,%u,%u,%u",i,
                    soft25_steps[i],soft25_armed[i],soft25_started[i],
                    soft25_action[i],soft25_rng[i],soft25_stable[i]);
                putchar('\n');
                avr_terminate(avr);
                return 0;
            }
            /* AVR ATmega328P ABI: menu has twelve 20-byte items, value is
             * its 16-bit field at offset four. The gate validates its size. */
            printf("SOFT24_REBOOT_RESULT ready=%u boot=%u cal=%u steps=%lu rng=%u usb=%u action=%u remote_armed=%u step_high=%u eeprom_changed=%lu timer1=%lu\n",
                avr->data[lcd_ready_address],avr->data[boot_addr],
                read_u16(avr,menu_addr+7u*20u+4u),soft24_step_rises,
                avr->data[soft24_rng_addr],avr->data[soft24_usb_addr],
                avr->data[in_action_addr],avr->data[soft24_remote_addr],
                (unsigned)((avr->data[0x2b]&(1u<<7))!=0),different,observed[0]);
            avr_terminate(avr);
            return 0;
        }
        if(soft08 && !soft24) {
            FILE *record=fopen(argv[18],"wb");
            if(!record || fwrite(ee_after,1,1024,record)!=1024 || fclose(record))return 2;
            if(soft31){
                printf("SOFT31_ENCODER_RESULT scenario=%s events=%d/%d "
                    "menu=%u in_menu=%u in_action=%u pre_mode=%u pre_pending=%u "
                    "pre_in_menu=%u mode_changed=%d changed_in_menu=%u final_mode=%u "
                    "mode_seen=%u save_seen=%d d5_low=%d d5_high=%d "
                    "fresh_low=%d fresh_high=%d pending=%u started=%u rng=%u "
                    "steps=%lu uart_sent=%u uart_rx=%lu timer1=%lu twi=%lu "
                    "eeprom_changed=%lu heap_gap=%u\n",
                    soft31_name,soft08_event_index+1,event_count,
                    read_u16(avr,menu_addr),avr->data[in_menu_addr],
                    avr->data[in_action_addr],soft31_pre_mode,soft31_pre_pending,
                    soft31_pre_in_menu,soft31_mode_changed,soft31_mode_change_in_menu,
                    read_u16(avr,soft31_table+10u*20u+4u),avr->data[soft31_mode],
                    soft31_save_seen,soft31_low,soft31_high,
                    soft31_new_low,soft31_new_high,
                    avr->data[soft31_pending],avr->data[soft31_started],
                    avr->data[soft31_rng],soft31_steps,soft31_uart_sent,
                    observed[2],observed[0],observed[4],different,min_heap_gap);
                if(soft32_fault||soft32_wrap)printf(
                    "SOFT32_MENU_FAULT_RESULT wrap=%d rollover_seen=%d millis=%lu "
                    "fault_in_menu=%d fault_refresh=%d "
                    "fault_wait=%lu fault_timeout=%d fault_duration_us=%llu "
                    "pending_at_change=%lu pending_max=%lu replay=%d "
                    "mode_seen=%u saved_mode=%u\n",
                    soft32_wrap_done,soft32_rollover_seen,
                    (unsigned long)(soft32_millis?
                        read_u32(avr,soft32_millis):0u),
                    soft32_fault_in_menu,soft32_fault_refresh,soft32_fault_wait_hits,
                    soft32_fault_timeout_hit,
                    soft32_fault_start?(unsigned long long)((soft32_fault_end-
                        soft32_fault_start)*1000000u/clock):0ull,
                    soft32_mode_pending_at_change,soft32_mode_pending_max,
                    soft32_replay_seen,avr->data[soft31_mode],
                    read_u16(avr,soft31_table+10u*20u+4u));
                if(soft33_contact)printf(
                    "SOFT33_CONTACT_RESULT low_ms=%u width_ms=%u pin_low=%d pin_high=%d "
                    "mode_change_ms=%llu epoch_ms=%llu gap_us=%llu "
                    "pending_at_change=%lu pending_before_epoch_max=%lu "
                    "pending_at_epoch=%lu first_pending_ms=%llu "
                    "lcd_entries=%lu twi_between=%lu stalls=%u timeouts=%u epoch_seen=%d "
                    "started=%u saved_mode=%u final_pending=%u\n",
                    soft33_low_ms,soft33_width_ms,soft33_low,soft33_high,
                    soft33_change_cycle?(unsigned long long)((soft33_change_cycle-
                        soft08_start)*1000u/clock):0ull,
                    soft33_epoch_cycle?(unsigned long long)((soft33_epoch_cycle-
                        soft08_start)*1000u/clock):0ull,
                    soft33_change_cycle&&soft33_epoch_cycle?(unsigned long long)(
                        (soft33_epoch_cycle-soft33_change_cycle)*1000000u/clock):0ull,
                    soft32_mode_pending_at_change,soft33_pending_pre_epoch_max,
                    soft33_pending_at_epoch,
                    soft33_first_pending_cycle?(unsigned long long)((
                        soft33_first_pending_cycle-soft08_start)*1000u/clock):0ull,
                    soft33_lcd_entries,observed[4]-soft33_twi_at_change,
                    soft33_stalls,soft33_timeouts,
                    soft33_epoch_seen,avr->data[soft31_started],
                    read_u16(avr,soft31_table+10u*20u+4u),
                    avr->data[soft31_pending]);
                if(soft34_contact)printf(
                    "SOFT34_PIN_RESULT low=%u high=%u qualified_low=%u "
                    "max_pending=%u overflow_seen=%u overflow_final=%u "
                    "started_seen=%u pending_final=%u lcd_entries=%lu "
                    "stalls=%u timeouts=%u\n",
                    soft34_low,soft34_high,soft34_qualified,soft34_max_pending,
                    soft34_overflow_seen,avr->data[soft34_overflow],
                    soft34_started_seen,avr->data[soft31_pending],
                    soft34_lcd_entries,soft34_stalls,soft34_timeouts);
                if(soft35)printf(
                    "SOFT35_EEPE_RESULT save_seen=%u mode_at_save=%u "
                    "busy_us=%u busy_instructions=%lu eepe_wait_hits=%lu "
                    "busy_released=%u overflow_during_busy=%u "
                    "save_ms=%llu busy_uart_sent=%u busy_uart_rx=%lu "
                    "stale_started=%u fresh_low=%u fresh_high=%u "
                    "fresh_started=%u\n",
                    soft35_save_cycle!=0,soft35_mode_at_save,soft35_busy_us,
                    soft35_busy_instructions,soft35_eeprom_wait_hits,
                    soft35_busy_released,soft35_overflow_during_busy,
                    soft35_save_cycle?(unsigned long long)((soft35_save_cycle-
                        soft08_start)*1000u/clock):0ull,
                    soft35_busy_uart_sent,
                    (unsigned long)(soft35_busy_uart_rx_end-
                        soft35_busy_uart_rx_before),
                    soft35_stale_started,soft35_fresh_low,soft35_fresh_high,
                    soft35_fresh_started);
                if(soft36_nominal)printf(
                    "SOFT36_NOMINAL_RESULT windows=%u min_us=%u max_us=%u "
                    "pending_eepe=%u wait_hits=%lu overflow_during_eepe=%u "
                    "first_overflow_ms=%llu uart_sent=%u uart_rx_during_eepe=%u\n",
                    soft36_windows,soft36_min_window_us,soft36_max_window_us,
                    soft36_eepe_active,soft36_wait_hits,
                    soft36_overflow_during_eepe,
                    soft36_last_overflow?(unsigned long long)((soft36_last_overflow-
                        soft08_start)*1000u/clock):0ull,
                    soft36_uart_sent,soft36_uart_during_eepe);
                if(soft37)printf(
                    "SOFT37_PHASE_RESULT phase_us=%u span_us=%u uart_phase_us=%u "
                    "stop_wait=%u eepe_stop_wait=%u nonbusy_stop_wait=%u "
                    "first_stop_us=%llu first_eepe_us=%llu last_eepe_end_us=%llu "
                    "first_overflow_us=%llu fault_wait=%u timeouts=%u "
                    "timeout_min_us=%u timeout_max_us=%u eepe_twi_isr=%u "
                    "dor_sent=%u dor_seen=%u uart_rx_eepe=%u "
                    "uart_sent_while_fault=%u rx_irq_while_fault=%u "
                    "overflow_eepe=%u total_overflow=%u\n",
                    soft37_phase_us,soft37_span_us,soft37_uart_us,
                    soft37_stop_wait,soft37_twi_eepe_stop,
                    soft37_twi_after_eeprom,
                    soft37_first_stop?(unsigned long long)((soft37_first_stop-
                        soft35_save_cycle)*1000000u/clock):0ull,
                    soft37_first_eepe?(unsigned long long)((soft37_first_eepe-
                        soft35_save_cycle)*1000000u/clock):0ull,
                    soft37_last_eepe_end?(unsigned long long)((soft37_last_eepe_end-
                        soft35_save_cycle)*1000000u/clock):0ull,
                    soft37_first_overflow?(unsigned long long)((soft37_first_overflow-
                        soft35_save_cycle)*1000000u/clock):0ull,
                    soft37_stall_wait,soft37_twi_timeout,
                    soft37_timeout_min,soft37_timeout_max,
                    soft37_twi_eepe_isr,soft37_dor_sent,soft37_dor_seen,
                    soft36_uart_during_eepe,
                    soft37_uart_sent_during_fault,soft37_rx_during_fault,
                    soft36_overflow_during_eepe,
                    soft34_overflow_seen);
                if(soft38){
                    printf("SOFT38_UART_TRACE_RESULT inputs=%u reads=%u starts_us=",
                        soft38_input_count,soft38_read_count);
                    for(unsigned j=0;j<soft38_input_count;j++)
                        printf("%llu,",(unsigned long long)(
                            (soft38_input_start[j]-soft35_save_cycle)*1000000u/clock));
                    printf(" reads_us=");
                    for(unsigned j=0;j<soft38_read_count;j++)
                        printf("%llu,",(unsigned long long)(
                            (soft38_udr_read[j]-soft35_save_cycle)*1000000u/clock));
                    printf("\n");
                }
            }
            printf("SOFT08_RESULT events_completed=%d events_total=%d menu=%u in_menu=%u in_action=%u boot=%u slot_a_commit=%u slot_b_commit=%u eeprom_changed=%lu instructions=%lu cycles=%llu\n",
              soft08_event_index+1,event_count,read_u16(avr,menu_addr),avr->data[in_menu_addr],avr->data[in_action_addr],avr->data[boot_addr],ee_after[109],ee_after[141],different,step,(unsigned long long)avr->cycle);
            printf("SOFT08_EEPROM_WINDOW change_batches=%u first_step=%lu last_step=%lu twi_first=%lu twi_last=%lu timer1_first=%lu timer1_last=%lu uart_rx_first=%lu uart_rx_last=%lu\n",
              eeprom_change_batches,eeprom_first_step,eeprom_last_step,first_twi,last_twi,first_timer1,last_timer1,first_uart_rx,last_uart_rx);
            if(soft20){
                printf("SOFT20_STALE_RESULT eepe_count=%u first_eepe_cycle=%llu preentry_sent=%u fresh_sent=%u fresh_stop_sent=%d prefresh_sampled=%d pre_fresh_usb=%u pre_fresh_steps=%u total_steps=%lu final_usb=%u final_rng=%u final_step=%u uart_rx_at_write=%u uart_rx_end=%lu timer1_at_write=%u timer1_end=%lu\n",
                  soft20_eepe_count,(unsigned long long)soft20_first_eepe,
                  preentry_sent,fresh_sent,fresh_stop_sent,prefresh_sampled,
                  pre_fresh_usb,pre_fresh_step,soft20_step_rises,
                  avr->data[soft20_usb_addr],avr->data[soft20_rng_addr],
                  (avr->data[0x2b]&(1u<<7))!=0,
                  soft20_rx_at_eepe,observed[2],soft20_timer_at_eepe,observed[0]);
                if(soft21)printf("SOFT21_BOUNDARY_RESULT entry_cycle=%llu first_input_cycle=%llu first_rx_cycle=%llu lead_us=%u target_cycle=%llu\n",
                    (unsigned long long)soft21_entry_cycle,
                    (unsigned long long)soft21_first_input_cycle,
                    (unsigned long long)soft21_first_rx_cycle,
                    soft21_lead,(unsigned long long)soft21_target);
                if(soft23_trace){
                    avr_cycle_count_t minDelta=UINT64_MAX,maxDelta=0;
                    printf("SOFT23_EEPE_TRACE count=%u bytes=",soft23_count);
                    for(unsigned k=0;k<soft23_count;k++){
                        printf("%u:%02X,",soft23_eep[k].addr,soft23_eep[k].byte);
                        if(k){
                            const avr_cycle_count_t delta=soft23_eep[k].cycle-soft23_eep[k-1].cycle;
                            if(delta<minDelta)minDelta=delta;
                            if(delta>maxDelta)maxDelta=delta;
                        }
                    }
                    printf(" min_gap_cycles=%llu max_gap_cycles=%llu\n",
                        (unsigned long long)(soft23_count>1?minDelta:0),
                        (unsigned long long)maxDelta);
                }
                if(soft22)printf("SOFT22_GUARD_RESULT arm_cycle=%llu disarm_cycle=%llu arm_ms=%u disarm_ms=%u millis_wrap=%d preset_ms=%u offset_us=%ld\n",
                    (unsigned long long)soft22_arm_cycle,
                    (unsigned long long)soft22_disarm_cycle,
                    soft22_arm_ms,soft22_disarm_ms,soft22_wrap_done,
                    soft22_preset,soft22_offset);
                if(soft22)printf("SOFT22_IRQ_RESULT guard_timer1=%lu guard_twi=%lu fault_refresh=%d fault_wait_hits=%lu fault_timeout_hit=%d fault_mask_us=%llu\n",
                    soft22_disarm_timer1-soft22_arm_timer1,
                    soft22_disarm_twi-soft22_arm_twi,
                    soft22_fault_refresh,soft22_fault_wait_hits,
                    soft22_fault_timeout_hit,
                    (unsigned long long)(soft22_fault_end>soft22_fault_start?
                        (soft22_fault_end-soft22_fault_start)*1000000/clock:0));
            }
            if(soft09) printf("SOFT09_FINE_TIMING phase_ms=%u fine_start_step=%lu first_byte_step=%lu last_byte_step=%lu first_byte_cycle=%llu last_byte_cycle=%llu byte_transitions=%u byte_changes=%u twi_between_bytes=%lu timer1_between_bytes=%lu twi_last_before_first_cycle=%llu twi_first_after_last_cycle=%llu\n",
              phase_ms,fine_start_step,fine_first_step,fine_last_step,
              (unsigned long long)fine_first_cycle,(unsigned long long)fine_last_cycle,
              fine_samples,fine_changed_bytes,fine_twi_last-fine_twi_first,
              fine_timer_last-fine_timer_first,(unsigned long long)twi_before_first_cycle,
              (unsigned long long)twi_after_last_cycle);
            return 0;
        }
        if (lcd_ready != 1 || lcd.address_acks == 0 || lcd.data_acks == 0 ||
            lcd.reads == 0 || different != 0) {
            fputs("SOFT07_VIRTUAL_LCD_SCENARIO=FAIL_OR_NOT_RUN\n",stderr);
            return 2;
        }
    }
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
