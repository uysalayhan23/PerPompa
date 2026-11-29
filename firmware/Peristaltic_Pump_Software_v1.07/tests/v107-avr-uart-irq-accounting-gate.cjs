#!/usr/bin/env node
'use strict';
// SOFT-16: real compiled AVR firmware, simavr UART IRQ/UDR pathway, byte-level
// delivered/stored/read accounting and STOP/fresh START at 0/1/2/3ms feed pace.
// simavr's own 64-byte FIFO and virtual baud are NOT physical UART evidence.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const sourceSha='47eb6bfe5ac265771249f363426494f2e589dfa6';
const frozenSha='957f963c1d4f59a04f18a896e9f6c92890061a49';
const simSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const profiles=[
 {tag:'16MHz',cpu:16000000,length:27020,flashSha:'7ddfe428ca8363980ecf25eb7c02eec539146e11a15650577486241f838aab10'},
 {tag:'8MHz',cpu:8000000,length:27016,flashSha:'a1d15c884db4f8a6ae5588961537e7e1fb9793ae5dd68da22cbc9dd232f451ab'}
];
const headers={
 'hw-setup-profile.h':'4e4bcc7e13730917c436137edd3ce56d6c09d09e',
 'hw-setup-runtime.h':'574920f1228bc7db9237a816a3a6fab7dce85eb2',
 'p0-02-usb-parser.h':'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
 'p0-04-settings-store.h':'566dd4cdd43685e45998ec75029a71c9e367e3eb',
 'p004-migration-guard-candidate.h':'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
 'v2-parser.h':'1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
function check(ok,why){if(!ok)throw Error(why);}
function sha256(b){return crypto.createHash('sha256').update(b).digest('hex');}
function blob(f){const b=fs.readFileSync(f);
 return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function run(program,args,env={}){
 const r=cp.spawnSync(program,args,{encoding:'utf8',maxBuffer:10*1024*1024,
  timeout:180000,env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC ${program} EXIT=${r.status} `+
  `${r.error||''} ${String(r.stderr||'').slice(-1800)}`);
 return r.stdout;
}
function symbol(nm,name){const l=nm.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
 check(l,`MISSING_SYMBOL ${name}`);
 return `0x${(parseInt(l.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;}
function parsed(s){const l=s.split(/\r?\n/).find(x=>x.startsWith('SOFT10_RESULT '));
 check(l,'NO_RESULT');const d=Object.fromEntries(l.slice(14).split(' ').map(x=>x.split('=')));
 return {num:k=>{check(/^-?\d+$/.test(d[k]||''),`MISSING_NUMBER ${k}`);return +d[k];},
  str:k=>d[k]};}
let tmp;
try {
 check(process.argv.length===4,'USAGE: node gate 16MHz.elf 8MHz.elf');
 check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===sourceSha,
  'ACTIVE_SOURCE_CHANGED');
 check(blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSha,
  'FROZEN_SOURCE_CHANGED');
 for(const [name,sha] of Object.entries(headers))
  check(blob(path.join(active,name))===sha&&blob(path.join(frozen,name))===sha,
   `FIRMWARE_HEADER_CHANGED ${name}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,
  'SIMAVR_COMMIT_CHANGED');
 const machine=run('gcc',['-dumpmachine']).trim();
 const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
 const nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft16-'));
 const probe=path.join(tmp,'probe'),fixture=path.join(tmp,'fixture');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
   '-I',path.join(sim,'simavr','sim'),
   path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
   path.join(__dirname,'v107-avr-stop-fixture.cpp'),'-o',fixture]);
 const eeprom=profiles.map(p=>path.join(tmp,`${p.tag}.eep`));
 run(fixture,eeprom);
 let total=0,lossNegatives=0,stopControls=0;
 for(let i=0;i<profiles.length;i++){
  const p=profiles[i],elf=path.resolve(process.argv[i+2]);
  const bin=path.join(tmp,`${p.tag}.bin`);
  run(copy,['-O','binary','-j','.text','-j','.data',elf,bin]);
  const image=fs.readFileSync(bin);
  check(image.length===p.length&&sha256(image)===p.flashSha,
   `ACTIVE_FLASH_SHA_CHANGED ${p.tag}`);
  const table=run(nm,['--defined-only',elf]);
  const syms=['lcd_init_ok','menu_number_1','in_action','remote_started',
   'usb_start','rng_running'].map(n=>symbol(table,n));
  const serial=symbol(table,'Serial');
  for(const pace of [0,1,2,3]){
   let passed=0;
   for(const phase of [0,2,4]){
    const mode=`usb_irq_pace${pace}`;
    const r=parsed(run(probe,[bin,String(p.cpu),eeprom[i],...syms,mode,
     String(phase)],{PERPOMPA_SOFT16_SERIAL_ADDR:serial}));
    const n=k=>r.num(k),ev=r.str('events').match(/^(\d+)\/(\d+)$/);
    if(process.env.PERPOMPA_SOFT16_DIAGNOSTIC)
     console.log(`DIAG ${p.tag} ${mode} ${phase} sent=${n('irq_sent')} `+
      `stored=${n('irq_stored')} read=${n('irq_read')} `+
      `dor=${n('irq_dor_seen')} xoff=${n('irq_xoff')} xon=${n('irq_xon')} `+
      `starts=${n('usb_starts')} stops=${n('usb_stops')} `+
      `firstStop=${n('first_usb_stop_ms')} lastStart=${n('last_usb_start_ms')}`);
    const common=ev&&ev[1]===ev[2]&&r.str('mode')===mode&&
     n('phase')===phase&&n('lcd')===1&&n('menu')===9&&
     n('action')===1&&n('eeprom_changed')===0&&n('i2c_acks')>100&&
     n('irq_sent')===132&&n('irq_stored')<=n('irq_sent')&&
     n('irq_read')===n('irq_stored')&&n('irq_stored')>30&&
     n('usb_starts')===2&&n('usb_stops')===2&&
     n('last_usb_start_ms')>1930&&n('last_usb_stop_ms')>2300&&
     n('step_rises_at_second_usb_start')===n('step_rises_at_first_usb_stop')&&
     n('step_rises')===n('step_rises_at_last_usb_stop')&&
     n('usb_start')===0&&n('rng')===0&&n('step_port')===0;
    const pacing=pace===0?
      n('irq_dor_seen')===1&&n('irq_xoff')>0&&n('irq_stored')<n('irq_sent'):
      pace===3?n('irq_stored')===n('irq_sent')&&n('irq_dor_seen')===0:true;
    check(common&&pacing,`SOFT16_FAIL ${p.tag} ${mode} phase=${phase} `+
     ['irq_sent','irq_stored','irq_read','irq_dor_seen','irq_xoff','irq_xon',
      'usb_starts','usb_stops','last_usb_start_ms','last_usb_stop_ms',
      'step_rises','step_rises_at_first_usb_stop','step_rises_at_second_usb_start']
      .map(k=>`${k}=${n(k)}`).join(' '));
    passed++;total++;
   }
   console.log(`SOFT16_${p.tag}_UART_IRQ_PACE_${pace}ms=${passed}/3 AVR_SIM_PASS`);
  }
  for(const mode of ['usb_irq_silent0','usb_irq_silent3']) {
   const overload=mode==='usb_irq_silent0';
   let captured=0;
   for(const phase of [0,2,4]) {
    const r=parsed(run(probe,[bin,String(p.cpu),eeprom[i],...syms,mode,
     String(phase)],{PERPOMPA_SOFT16_SERIAL_ADDR:serial}));
    const n=k=>r.num(k),ev=r.str('events').match(/^(\d+)\/(\d+)$/);
    if(process.env.PERPOMPA_SOFT16_DIAGNOSTIC)
     console.log(`DIAG ${p.tag} ${mode} ${phase} sent=${n('irq_sent')} `+
      `stored=${n('irq_stored')} read=${n('irq_read')} `+
      `dor=${n('irq_dor_seen')} xoff=${n('irq_xoff')} `+
      `starts=${n('usb_starts')} stops=${n('usb_stops')} `+
      `running=${n('usb_start')} quietSteps=${n('quiet_rises')} `+
      `endSteps=${n('end_rises')} finalSteps=${n('step_rises')}`);
    const common=ev&&ev[1]===ev[2]&&n('lcd')===1&&n('menu')===9&&
     n('action')===1&&n('eeprom_changed')===0&&n('i2c_acks')>100&&
     n('irq_sent')===114&&n('irq_read')===n('irq_stored')&&
     n('usb_starts')===1&&n('step_rises_at_first_usb_start')===0;
    const outcome=overload?
      n('irq_stored')<114&&n('irq_dor_seen')===1&&n('irq_xoff')>0&&
      n('usb_stops')===0&&n('usb_start')===1&&n('rng')===1&&
      n('step_rises')>n('end_rises')&&n('end_rises')>n('quiet_rises'):
      n('irq_stored')===114&&n('irq_dor_seen')===0&&
      n('usb_stops')===1&&n('usb_start')===0&&n('rng')===0&&
      n('step_rises')===n('step_rises_at_first_usb_stop')&&
      n('step_port')===0;
    check(common&&outcome,`SOFT16_STOP_${overload?'LOSS_NOT_DETECTED':'CONTROL_FAILED'} `+
     `${p.tag} ${mode} phase=${phase} `+
     ['irq_sent','irq_stored','irq_read','irq_dor_seen','usb_starts',
      'usb_stops','usb_start','rng','quiet_rises','end_rises','step_rises']
      .map(k=>`${k}=${n(k)}`).join(' '));
    if(overload)lossNegatives++;else stopControls++;
    captured++;
   }
   console.log(`SOFT16_${p.tag}_${mode}=${captured}/3 `+
    (overload?'EXPECTED_MODEL_STOP_LOSS_CAUGHT':'AVR_SIM_STOP_CONTROL_PASS'));
  }
 }
 console.log(`SOFT16_AVR_UART_IRQ_ACCOUNTING=${total}/24 PASS `+
  `STOP_SPACED=${stopControls}/6 PASS STOP_OVERLOAD=${lossNegatives}/6 `+
  'MODEL_NEGATIVE_CAUGHT SOURCE_REVIEW NOT_PHYSICAL_PASS');
} catch(e){console.error('SOFT16_AVR_BLOCKED',e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
