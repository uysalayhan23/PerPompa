#!/usr/bin/env node
'use strict';
// SOFT-18: source/FLASH-pinned negative of a non-clearing TWSTO in Wire's
// TWI ISR, plus fixed-ELF 9600-baud UART STOP recovery and ISR timing.
// Simavr register fault injection is NOT a real LCD/UART/electrical test.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const currentSha='a56fcf3115a188f523cb06fe47e207b6c41326de';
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
 {tag:'16MHz',hz:16000000,newLen:27114,
  newSha:'a2d5181cb5432fc8ae8bff72acd28853f7842fd7df53336c491e84611de43726',
  oldLen:27020,oldSha:'7ddfe428ca8363980ecf25eb7c02eec539146e11a15650577486241f838aab10'},
 {tag:'8MHz',hz:8000000,newLen:27110,
  newSha:'a8a81b4d36ac1da2b549cdadc0248d248c74b0bbb9f42851c987cfa8a9167606',
  oldLen:27016,oldSha:'a1d15c884db4f8a6ae5588961537e7e1fb9793ae5dd68da22cbc9dd232f451ab'}
];
function check(v,s){if(!v)throw Error(s);}
function blob(p){const b=fs.readFileSync(p);
 return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function sha256(b){return crypto.createHash('sha256').update(b).digest('hex');}
function run(cmd,args,env={}){
 const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:180000,
  maxBuffer:10*1024*1024,env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC ${cmd} status=${r.status} `+
  `${r.error||''} ${String(r.stderr||'').slice(-900)}`);
 return r.stdout;
}
function symbol(nm,name){const l=nm.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
 check(l,`MISSING_SYMBOL ${name}`);
 return `0x${(parseInt(l.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;}
function parse(raw){const l=raw.split(/\r?\n/).find(s=>s.startsWith('SOFT10_RESULT '));
 check(l,'NO_AVR_PROBE_RESULT');
 const d=Object.fromEntries(l.slice(14).split(' ').map(s=>s.split('=')));
 return {num:k=>{check(/^-?\d+$/.test(d[k]||''),`NO_METRIC ${k}`);return +d[k];},
  str:k=>d[k]};}
let tmp;
try {
 check(process.argv.length===6,
  'USAGE: node v107-avr-twi-stop-timeout-gate.cjs new16.elf new8.elf old16.elf old8.elf');
 check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===currentSha,
  'ACTIVE_SOURCE_SHA_CHANGED');
 check(blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSha,
  'FROZEN_SOURCE_CHANGED');
 for(const [h,sha] of Object.entries(headers))
  check(blob(path.join(active,h))===sha&&blob(path.join(frozen,h))===sha,
   `HEADER_CHANGED ${h}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,
  'SIMAVR_COMMIT_CHANGED');
 const arch=run('gcc',['-dumpmachine']).trim();
 const lib=path.join(sim,'simavr',`obj-${arch}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
 const nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft18-'));
 const probe=path.join(tmp,'probe'),fixture=path.join(tmp,'fixture');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
  '-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
  path.join(__dirname,'v107-avr-stop-fixture.cpp'),'-o',fixture]);
 const eeprom=profiles.map(p=>path.join(tmp,`${p.tag}.eep`));
 run(fixture,eeprom);
 let normal=0,recovered=0,negatives=0,concurrent=0,maxFaultUs=0,maxMaskedUs=0;
 let maxRxcLagUs=0;
 for(let i=0;i<profiles.length;i++){
  const p=profiles[i],oldElf=path.resolve(process.argv[i+4]),
   newElf=path.resolve(process.argv[i+2]);
  const images=[];
  for(const [kind,elf,len,sha] of [
   ['new',newElf,p.newLen,p.newSha],['old',oldElf,p.oldLen,p.oldSha]]) {
   const bin=path.join(tmp,`${p.tag}-${kind}.bin`);
   run(copy,['-O','binary','-j','.text','-j','.data',elf,bin]);
   const b=fs.readFileSync(bin);
   check(b.length===len&&sha256(b)===sha,`FLASH_SHA_CHANGED ${p.tag} ${kind}`);
   const symbols=run(nm,['--defined-only',elf]);
   const args=['lcd_init_ok','menu_number_1','in_action','remote_started',
    'usb_start','rng_running'].map(n=>symbol(symbols,n));
   const env={PERPOMPA_SOFT16_SERIAL_ADDR:symbol(symbols,'Serial'),
    PERPOMPA_SOFT18_RX_VECTOR_ADDR:symbol(symbols,'__vector_18'),
    PERPOMPA_SOFT18_TIMER1_VECTOR_ADDR:symbol(symbols,'__vector_13'),
    PERPOMPA_SOFT18_TWI_VECTOR_ADDR:symbol(symbols,'__vector_24')};
   const fault={...env,
    PERPOMPA_SOFT18_VAL_CHANGE_ADDR:symbol(symbols,'val_change'),
    PERPOMPA_SOFT18_LCD_CACHE_ADDR:symbol(symbols,'lcd_cache_valid'),
    PERPOMPA_SOFT18_TWI_STOP_ADDR:symbol(symbols,'twi_stop'),
    PERPOMPA_SOFT18_TWI_TIMEOUT_ADDR:symbol(symbols,'twi_handleTimeout')};
   images.push({bin,args,env,fault,kind});
  }
  for(let phase=0;phase<5;phase++){
   const probeArgs=img=>[img.bin,String(p.hz),eeprom[i],...img.args,
    'usb_wire_stop_slow',String(phase)];
   const [fixed,historic]=images;
   const base=parse(run(probe,probeArgs(fixed),fixed.env));
   const good=parse(run(probe,probeArgs(fixed),fixed.fault));
   const bad=parse(run(probe,probeArgs(historic),historic.fault));
   const n=(r,k)=>r.num(k);
   const hits=(r,k)=>{const m=(r.str(k)||'').match(/^(\d+)\/(\d+)$/);
    check(m,`BAD_ISR_COUNT ${k}`);return Number(m[1]);};
   const baseOK=n(base,'usb_starts')===2&&n(base,'usb_stops')===2&&
    n(base,'irq_sent')===34&&n(base,'irq_stored')===34&&
    n(base,'irq_read')===34&&n(base,'first_x_ring_cycle')>0&&
    n(base,'first_usb_stop_cycle')>n(base,'first_x_ring_cycle')&&
    hits(base,'isr_rx')>0&&hits(base,'isr_timer1')>0&&hits(base,'isr_twi')>0&&
    n(base,'fault_refresh')===0&&n(base,'eeprom_changed')===0;
   check(baseOK,`BASELINE_FAIL ${p.tag} phase=${phase}`);
   const faultUs=n(good,'fault_cycles')*1e6/p.hz;
   const maskedUs=n(good,'max_irq_mask')*1e6/p.hz;
   const goodOK=n(good,'fault_refresh')===1&&n(good,'fault_wait_hits')>0&&
    n(good,'fault_timeout_hit')===1&&faultUs>900&&faultUs<2000&&
    maskedUs<2084&&n(good,'usb_starts')===2&&n(good,'usb_stops')===2&&
    n(good,'irq_sent')===34&&n(good,'irq_stored')===34&&
    n(good,'irq_read')===34&&n(good,'irq_dor_seen')===0&&
    n(good,'irq_xoff')===0&&n(good,'first_x_ring_cycle')>0&&
    n(good,'first_usb_stop_cycle')>n(good,'first_x_ring_cycle')&&
    n(good,'step_rises_at_second_usb_start')===n(good,'step_rises_at_first_usb_stop')&&
    n(good,'step_rises')===n(good,'step_rises_at_last_usb_stop')&&
    n(good,'usb_start')===0&&n(good,'rng')===0&&n(good,'step_port')===0&&
    n(good,'eeprom_changed')===0&&hits(good,'isr_rx')>0&&
    hits(good,'isr_timer1')>0&&hits(good,'isr_twi')>0;
   check(goodOK,`RECOVERY_FAIL ${p.tag} phase=${phase} `+
    `fault_us=${faultUs.toFixed(1)} mask_us=${maskedUs.toFixed(1)} `+
    `stops=${n(good,'usb_stops')} stored=${n(good,'irq_stored')} `+
    `rx=${hits(good,'isr_rx')} timer=${hits(good,'isr_timer1')} twi=${hits(good,'isr_twi')}`);
   const badOK=n(bad,'fault_refresh')===1&&
    n(bad,'fault_wait_hits')>100000&&n(bad,'fault_timeout_hit')===0&&
    n(bad,'fault_cycles')>p.hz/10&&n(bad,'usb_starts')===1&&
    n(bad,'usb_stops')===0&&n(bad,'usb_start')===1&&
    n(bad,'first_x_ring_cycle')===0&&n(bad,'first_usb_stop_cycle')===0&&
    n(bad,'irq_stored')<n(bad,'irq_sent')&&
    n(bad,'max_irq_mask')>2*p.hz/1000;
   check(badOK,`HISTORIC_NEGATIVE_NOT_CAUGHT ${p.tag} phase=${phase} `+
    `wait=${n(bad,'fault_wait_hits')} stops=${n(bad,'usb_stops')} `+
    `usb=${n(bad,'usb_start')} mask=${n(bad,'max_irq_mask')}`);
   normal++;recovered++;negatives++;
   maxFaultUs=Math.max(maxFaultUs,faultUs);
   maxMaskedUs=Math.max(maxMaskedUs,maskedUs);
   // A second independent stress shape overlaps the artificial TWI fault
   // with a *physically paced* 96-character UART stream. RX backlog may
   // safely fail closed before x; STOP need not be the first stop cause.
   const stress=parse(run(probe,[fixed.bin,String(p.hz),eeprom[i],...fixed.args,
    'usb_wire_white_fast',String(phase)],
    {...fixed.fault,PERPOMPA_SOFT18_FAULT_AT_MS:'1290'}));
   const stressMask=n(stress,'max_irq_mask')*1e6/p.hz;
   const stressOK=n(stress,'fault_refresh')===1&&
    n(stress,'fault_wait_hits')>0&&n(stress,'fault_timeout_hit')===1&&
    stressMask<2084&&n(stress,'irq_sent')===132&&
    n(stress,'irq_stored')===132&&n(stress,'irq_read')===132&&
    n(stress,'irq_dor_seen')===0&&n(stress,'irq_xoff')===0&&
    n(stress,'irq_peak')<63&&n(stress,'wire_stop_us')>1300000&&
    n(stress,'first_x_ring_cycle')>0&&
    n(stress,'first_usb_stop_cycle')>0&&
    n(stress,'usb_starts')===2&&n(stress,'usb_stops')===2&&
    n(stress,'step_rises_at_second_usb_start')===n(stress,'step_rises_at_first_usb_stop')&&
    n(stress,'step_rises')===n(stress,'step_rises_at_last_usb_stop')&&
    n(stress,'usb_start')===0&&n(stress,'rng')===0&&
    n(stress,'step_port')===0&&n(stress,'eeprom_changed')===0&&
    hits(stress,'isr_rx')>0&&hits(stress,'isr_timer1')>0&&hits(stress,'isr_twi')>0&&
    // The real USART has a two-character RX buffer; one-character timing
    // can be exceeded in a model without loss. Still keep it REVIEW for HW.
    n(stress,'max_rxc_rxirq_lag')<20*p.hz/9600;
   check(stressOK,`CONCURRENT_UART_TWI_FAIL ${p.tag} phase=${phase} `+
    `rx=${n(stress,'irq_stored')} peak=${n(stress,'irq_peak')} `+
    `stops=${n(stress,'usb_stops')} fault=${n(stress,'fault_timeout_hit')} `+
    `mask_us=${stressMask.toFixed(1)} lag=${n(stress,'max_rxc_rxirq_lag')} `+
    `sent=${n(stress,'irq_sent')} read=${n(stress,'irq_read')} dor=${n(stress,'irq_dor_seen')} `+
    `xring=${n(stress,'first_x_ring_cycle')} stop=${n(stress,'first_usb_stop_cycle')} `+
    `start=${n(stress,'usb_starts')} step_first=${n(stress,'step_rises_at_first_usb_stop')} `+
    `step_second=${n(stress,'step_rises_at_second_usb_start')} `+
    `step_end=${n(stress,'step_rises')} step_last=${n(stress,'step_rises_at_last_usb_stop')}`);
   concurrent++;
   maxMaskedUs=Math.max(maxMaskedUs,stressMask);
   maxRxcLagUs=Math.max(maxRxcLagUs,n(stress,'max_rxc_rxirq_lag')*1e6/p.hz);
  }
  console.log(`SOFT18_${p.tag}_NORMAL=5/5 SIM_PASS `+
   'FAULT_RECOVERED=5/5 SIM_PASS UART_BACKLOG_DURING_FAULT=5/5 SIM_PASS '+
   'OLD_TWSTO_HANG=5/5 EXPECTED_NEGATIVE_CAUGHT');
 }
 console.log(`SOFT18_TWI_STOP_TIMEOUT_NORMAL=${normal}/10 PASS `+
  `FAULT_RECOVERY=${recovered}/10 PASS OLD_SOURCE_NEGATIVES=${negatives}/10 CAUGHT `+
  `CONCURRENT_UART_BACKLOG=${concurrent}/10 PASS `+
  `MAX_FAULT_US=${maxFaultUs.toFixed(1)} MAX_IRQ_MASK_US=${maxMaskedUs.toFixed(1)} `+
  `MAX_RXC_TO_RX_ISR_US=${maxRxcLagUs.toFixed(1)} `+
  'SYNTHETIC_TWSTO_NOT_PHYSICAL RELEASE_BLOCKED');
}catch(e){console.error('SOFT18_TWI_STOP_GATE_FAIL',e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
