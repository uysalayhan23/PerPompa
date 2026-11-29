#!/usr/bin/env node
'use strict';
// SOFT-22: bounded 9600-baud RXC vs USB guard expiry, Timer0 rollover and
// test-only stuck TWSTO/real AVR Wire timeout. Never physical waveform evidence.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const source='672d765a13068990efdd24f160602e41d6deea8f';
const frozenSha='957f963c1d4f59a04f18a896e9f6c92890061a49';
const simSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const headers={
 'hw-setup-profile.h':'4e4bcc7e13730917c436137edd3ce56d6c09d09e',
 'hw-setup-runtime.h':'574920f1228bc7db9237a816a3a6fab7dce85eb2',
 'p0-02-usb-parser.h':'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
 'p0-04-settings-store.h':'566dd4cdd43685e45998ec75029a71c9e367e3eb',
 'p004-migration-guard-candidate.h':'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
 'v2-parser.h':'1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const profiles=[
 {name:'16MHz',cpu:16000000,size:27238,
  flash:'c2d82b8a32bba640ed7461d1499d324017164cdb0ad2abc13f15206e7bf13f9f'},
 {name:'8MHz',cpu:8000000,size:27234,
  flash:'03f2ba6272825eb9b2b1c0aa86be279b9cbfb0a254c7e0e2c740249fb7b026ab'}
];
const ordinary=[-1000,0,2500,3000,3500,3750,4000,4500,8000];
const twiFault=[-1000,0,4000,8000,30000,42000];
function check(ok,message){if(!ok)throw Error(message);}
function blob(file){const b=fs.readFileSync(file);
 return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function sha256(b){return crypto.createHash('sha256').update(b).digest('hex');}
function run(bin,args,env={}){
 const r=cp.spawnSync(bin,args,{encoding:'utf8',timeout:240000,
  maxBuffer:14*1024*1024,env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC_FAIL ${path.basename(bin)} ${r.status} `+
  `${r.error||''} ${String(r.stderr||'').slice(-900)} ${String(r.stdout||'').slice(-600)}`);
 return r.stdout;
}
function sym(table,name){const l=table.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
 check(l,`SYMBOL_NOT_FOUND ${name}`);
 return `0x${(parseInt(l.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;}
function eepe(asm){const lines=asm.split(/\r?\n/).filter(s=>/\bsbi\s+0x1f,\s*1\s*;/.test(s));
 check(lines.length===1,'EEPROM_OPCODE_UNCLASSIFIED');
 const m=lines[0].match(/^\s*([0-9a-f]+):/i);check(m,'EEPROM_PC_MISSING');
 return `0x${m[1]}`;}
function fields(out,prefix){const line=out.split(/\r?\n/).find(s=>s.startsWith(prefix+' '));
 check(line,`LINE_MISSING ${prefix}`);
 const obj=Object.fromEntries(line.slice(prefix.length+1).split(' ').map(v=>v.split('=')));
 return new Proxy(obj,{get(t,k){check(Object.hasOwn(t,k)&&/^\d+$/.test(t[k]),
   `MISSING_NUMBER ${prefix}.${String(k)}`);return Number(t[k]);}});
}
let tmp;
try{
 check(process.argv.length===4,'USAGE: gate new16.elf new8.elf');
 check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===source,
  'ACTIVE_SOURCE_CHANGED');
 check(blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSha,
  'FROZEN_V106_CHANGED');
 for(const [file,sha]of Object.entries(headers))
  check(blob(path.join(active,file))===sha&&blob(path.join(frozen,file))===sha,
   `ACTIVE_OR_FROZEN_HEADER_CHANGED ${file}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,
  'SIMAVR_COMMIT_CHANGED');
 const arch=run('gcc',['-dumpmachine']).trim();
 const lib=path.join(sim,'simavr',`obj-${arch}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIB_MISSING');
 const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 const dump=process.env.PERPOMPA_AVR_OBJDUMP||'avr-objdump';
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft22-'));
 const probe=path.join(tmp,'probe'),fixture=path.join(tmp,'fixture');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
   '-I',path.join(sim,'simavr','sim'),
   path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),
  'SP_CLASSIFIER_SELFTEST');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
   path.join(__dirname,'v107-avr-soft20-fixture.cpp'),'-o',fixture]);
 const files=profiles.flatMap(p=>[path.join(tmp,`${p.name}-initial.eep`),
  path.join(tmp,`${p.name}-expected.eep`)]);
 check(run(fixture,files).includes('SOFT20_ORACLE=2/2 PASS'),'SOURCE_ORACLE_MISSING');
 let total=0,ignored=0,accepted=0,wraps=0,faults=0,oracle=0;
 let minGuardUs=Number.POSITIVE_INFINITY,maxGuardUs=0,minRxDelayUs=Infinity,maxRxDelayUs=0;
 let firstWithinGuardAccepted=0;
 for(const [index,p]of profiles.entries()){
  const elf=path.resolve(process.argv[index+2]),image=path.join(tmp,`${p.name}.bin`);
  run(copy,['-O','binary','-j','.text','-j','.data',elf,image]);
  const bytes=fs.readFileSync(image);
  check(bytes.length===p.size&&sha256(bytes)===p.flash,
   `AVR_FLASH_SHA_OR_LEN_CHANGED ${p.name}`);
  const table=run(nmTool,['--defined-only',elf]);
  const disasm=run(dump,['-d',elf]);
  const baseEnv={
   PERPOMPA_SOFT20_EEPE_PC:eepe(disasm),
   PERPOMPA_SOFT20_USB_ADDR:sym(table,'usb_start'),
   PERPOMPA_SOFT20_RNG_ADDR:sym(table,'rng_running'),
   PERPOMPA_SOFT22_TIMER0_MILLIS_ADDR:sym(table,'timer0_millis'),
   PERPOMPA_SOFT22_GUARD_ADDR:sym(table,'usbEntryGuardActive'),
   PERPOMPA_SOFT22_GUARD_START_ADDR:sym(table,'usbEntryGuardStartMs'),
   PERPOMPA_SOFT22_TWI_VAL_ADDR:sym(table,'val_change'),
   PERPOMPA_SOFT22_TWI_CACHE_ADDR:sym(table,'lcd_cache_valid'),
   PERPOMPA_SOFT22_TWI_STOP_PC:sym(table,'twi_stop'),
   PERPOMPA_SOFT22_TWI_TIMEOUT_PC:sym(table,'twi_handleTimeout')
  };
  const input=files[index*2],expected=fs.readFileSync(files[index*2+1]);
  check(expected.length===1024&&fs.statSync(input).size===1024,
   `ORACLE_BYTES_INVALID ${p.name}`);
  const args=[image,String(p.cpu),String(p.cpu===16000000?100000000:60000000),
   ...[13,16,18,19,24].map(n=>sym(table,`__vector_${n}`)),
   sym(table,'__brkval'),sym(table,'__heap_start'),'--soft22-boundary',
   sym(table,'lcd_init_ok'),input,sym(table,'menu_number_1'),
   sym(table,'in_menu'),sym(table,'in_action'),sym(table,'remote_started')];
  const cal=run(probe,[...args,path.join(tmp,`${p.name}-cal.eep`)],baseEnv);
  const calibration=fields(cal,'SOFT21_BOUNDARY_RESULT');
  check(calibration.entry_cycle>0&&calibration.first_input_cycle===0,
   `ENTRY_CALIBRATION ${p.name}`);
  for(const wrap of [false,true])for(const fault of [false,true]){
   const offsets=fault?twiFault:ordinary;
   let one=0,oneAccepted=0,oneIgnored=0;
   for(const offset of offsets){
    const eep=path.join(tmp,`${p.name}-${wrap?'wrap':'normal'}-${fault?'fault':'clear'}-${offset}.eep`);
    const opts={...baseEnv,PERPOMPA_SOFT21_TARGET_ENTRY_CYCLE:String(calibration.entry_cycle),
     PERPOMPA_SOFT22_OFFSET_US:String(offset)};
    if(wrap)opts.PERPOMPA_SOFT22_TIMER0_WRAP='1';
    if(fault){opts.PERPOMPA_SOFT22_TWI_FAULT='1';
      opts.PERPOMPA_SOFT22_FAULT_AT_US='4000';}
    const output=run(probe,[...args,eep],opts);
    const entry=fields(output,'SOFT21_BOUNDARY_RESULT');
    const guard=fields(output,'SOFT22_GUARD_RESULT');
    const irq=fields(output,'SOFT22_IRQ_RESULT');
    const uart=fields(output,'SOFT20_STALE_RESULT');
    const menu=fields(output,'SOFT08_RESULT');
    check(entry.first_input_cycle>0&&entry.first_rx_cycle>entry.first_input_cycle&&
      entry.entry_cycle>0&&guard.arm_cycle>=entry.entry_cycle&&
      guard.disarm_cycle>guard.arm_cycle&&
      (entry.first_input_cycle<entry.entry_cycle||offset>=0)&&
      uart.preentry_sent===17&&uart.fresh_sent===17&&uart.fresh_stop_sent===1&&
      uart.prefresh_sampled===1&&uart.eepe_count===31&&uart.total_steps>0&&
      uart.final_usb===0&&uart.final_rng===0&&uart.final_step===0&&
      uart.uart_rx_end===35&&menu.events_completed===48&&menu.menu===9,
      `INCOMPLETE_AVR_PATH ${p.name} wrap=${wrap} fault=${fault} offset=${offset}`);
    const elapsed=(guard.disarm_ms-guard.arm_ms)>>>0;
    const duration=(guard.disarm_cycle-guard.arm_cycle)*1e6/p.cpu;
    const rxDelay=(entry.first_rx_cycle-entry.first_input_cycle)*1e6/p.cpu;
    check(elapsed>=5&&elapsed<100&&duration>4000&&duration<100000,
      `MILLIS_GUARD_WRONG ${p.name} wrap=${wrap} fault=${fault} offset=${offset} elapsed=${elapsed} duration=${duration}`);
    check(rxDelay>900&&rxDelay<3500&&irq.guard_timer1>0,
      `RXC_OR_TIMER1_NOT_OBSERVED ${p.name}/${offset}`);
    if(wrap){check(guard.millis_wrap===1&&
      (guard.arm_ms>0xffffffe0||guard.arm_ms<20)&&guard.disarm_ms<100,
      `NO_MILLIS_ROLLOVER_NEAR_ENTRY ${p.name}/${offset}`);wraps++;}
    else check(guard.millis_wrap===0,'UNEXPECTED_CLOCK_SETUP');
    if(fault){
      check(irq.fault_refresh===1&&irq.fault_wait_hits>0&&
       irq.fault_timeout_hit===1&&irq.fault_mask_us>950&&
       irq.fault_mask_us<1750&&irq.guard_twi>50&&duration>20000,
       `TWI_TIMEOUT_NOT_OBSERVED ${p.name}/${offset}`);
      faults++;
    }else check(irq.fault_refresh===0&&irq.fault_wait_hits===0&&
      irq.fault_timeout_hit===0&&duration<10000,
      `UNEXPECTED_TWI_WAIT ${p.name}/${offset}`);
    const inside=entry.first_rx_cycle<guard.disarm_cycle;
    if(inside||entry.first_input_cycle<entry.entry_cycle){
      check(uart.pre_fresh_usb===0&&uart.pre_fresh_steps===0,
       `START_REPLAY_BEFORE_RXC_GUARD ${p.name}/${offset}`);
      ignored++;oneIgnored++;
    } else {
      check(uart.pre_fresh_usb===1&&uart.pre_fresh_steps>0,
       `FRESH_START_AFTER_RXC_GUARD_REJECTED ${p.name}/${offset}`);
      accepted++;oneAccepted++;
      if(offset<5000)firstWithinGuardAccepted++;
    }
    check(fs.readFileSync(eep).equals(expected),
      `EEPROM_SOURCE_ORACLE_MISMATCH ${p.name}/${offset}`);oracle++;
    minGuardUs=Math.min(minGuardUs,duration);maxGuardUs=Math.max(maxGuardUs,duration);
    minRxDelayUs=Math.min(minRxDelayUs,rxDelay);maxRxDelayUs=Math.max(maxRxDelayUs,rxDelay);
    one++;total++;
   }
   console.log(`SOFT22_${p.name}_${wrap?'WRAP':'NORMAL'}_${fault?'TWI_TIMEOUT':'LCD_NORMAL'}=${one}/${offsets.length} SIM_PASS REJECTED=${oneIgnored} FRESH_ACCEPTED=${oneAccepted}`);
  }
 }
 check(total===60&&ignored>0&&accepted>0&&wraps===30&&faults===24&&oracle===60,
  'MATRIX_COUNTS_MISMATCH');
 console.log(`SOFT22_GUARD_8_16=60/60 SIM_PASS REJECTED=${ignored} ACCEPTED=${accepted}`);
 console.log(`SOFT22_TIMER0_NEAR_WRAP=${wraps}/30 SIM_PASS TWI_TIMEOUT=${faults}/24 SIM_PASS`);
 console.log(`SOFT22_FRESH_START_STOP=${total}/60 SIM_PASS EEPROM_SOURCE_ORACLE=${oracle}/60 SIM_PASS`);
 console.log(`SOFT22_GUARD_RANGE_US=${minGuardUs.toFixed(1)}..${maxGuardUs.toFixed(1)} SIM_ONLY`);
 console.log(`SOFT22_UART_RXC_LATENCY_US=${minRxDelayUs.toFixed(1)}..${maxRxDelayUs.toFixed(1)} SIM_ONLY`);
 console.log(`SOFT22_FIRST_INPUT_UNDER_5MS_ACCEPTED_AFTER_RXC=${firstWithinGuardAccepted} MODEL_BEHAVIOR_REVIEW`);
 console.log(`SOURCE_SHA=${source} SIMAVR=${simSha} FROZEN_V106=UNCHANGED; `+
  'UART_LINE_START_TIMESTAMP=NOT_OBSERVED; TWI_FAULT_SYNTHETIC=YES; ' +
  'PHYSICAL_NOT_RUN; EEPROM_POWER_CUT=NOT_RUN; ALL_PATHS_ISR_STACK=REVIEW; RELEASE_BLOCKED');
}catch(e){console.error(`SOFT22_AVR_GATE=FAIL ${e.message}`);process.exitCode=2;
}finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
