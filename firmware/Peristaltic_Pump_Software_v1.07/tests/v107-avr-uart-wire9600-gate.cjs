#!/usr/bin/env node
'use strict';
// SOFT-17: 1042us host UART-input pacing vs real 8/16MHz compiled AVR firmware.
// Distinguish on-wire 9600/8N1 cadence from simavr's *external* FIFO full
// at physically impossible 0ms bursts; exercise isolated STOP latency and
// bounded backlogs at both nominal and slow pump rate. NOT an electrical test.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const sourceSha='a56fcf3115a188f523cb06fe47e207b6c41326de';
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
 {name:'16MHz',cpu:16000000,length:27114,sha:'a2d5181cb5432fc8ae8bff72acd28853f7842fd7df53336c491e84611de43726'},
 {name:'8MHz',cpu:8000000,length:27110,sha:'a8a81b4d36ac1da2b549cdadc0248d248c74b0bbb9f42851c987cfa8a9167606'}
];
function check(ok,what){if(!ok)throw Error(what);}
function sha256(b){return crypto.createHash('sha256').update(b).digest('hex');}
function blob(file){const b=fs.readFileSync(file);
 return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function run(cmd,args,env={}){
 const p=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:180000,
  maxBuffer:10*1024*1024,env:{...process.env,...env}});
 check(!p.error&&p.status===0,`EXEC_FAIL ${cmd} exit=${p.status} `+
  `${p.error||''} ${String(p.stderr||'').slice(-1200)}`);
 return p.stdout;
}
function symbol(nm,name){const l=nm.split(/\r?\n/).find(x=>x.trim().endsWith(` ${name}`));
 check(l,`NO_SYMBOL ${name}`);
 return `0x${(parseInt(l.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;}
function result(raw){const l=raw.split(/\r?\n/).find(x=>x.startsWith('SOFT10_RESULT '));
 check(l,'NO_RESULT');const d=Object.fromEntries(l.slice(14).split(' ').map(x=>x.split('=')));
 return {str:k=>d[k],num:k=>{check(/^-?\d+$/.test(d[k]||''),`NO_FIELD ${k}`);return +d[k];}};}
let tmp;
try {
 check(process.argv.length===4,'USAGE: node wire-gate.cjs 16MHz.elf 8MHz.elf');
 check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===sourceSha,
  'SOURCE_BLOB_CHANGED');
 check(blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSha,
  'FROZEN_BLOB_CHANGED');
 for(const [file,sha] of Object.entries(headers))
  check(blob(path.join(active,file))===sha&&blob(path.join(frozen,file))===sha,
   `HEADER_CHANGED ${file}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,
  'SIMAVR_COMMIT_CHANGED');
 const arch=run('gcc',['-dumpmachine']).trim();
 const lib=path.join(sim,'simavr',`obj-${arch}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
 const nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft17-'));
 const probe=path.join(tmp,'probe'),fixture=path.join(tmp,'fixture');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
  '-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
  path.join(__dirname,'v107-avr-stop-fixture.cpp'),'-o',fixture]);
 const eeprom=profiles.map(p=>path.join(tmp,`${p.name}.eep`));
 run(fixture,eeprom);
 let passed=0,peak=0,maxIsolatedStopLag=0;
 for(let i=0;i<profiles.length;i++){
  const p=profiles[i],elf=path.resolve(process.argv[i+2]);
  const bin=path.join(tmp,`${p.name}.bin`);
  run(objcopy,['-O','binary','-j','.text','-j','.data',elf,bin]);
  const b=fs.readFileSync(bin);
  check(b.length===p.length&&sha256(b)===p.sha,`FLASH_SHA_CHANGED ${p.name}`);
  const table=run(nm,['--defined-only',elf]);
  const sym=['lcd_init_ok','menu_number_1','in_action','remote_started',
   'usb_start','rng_running'].map(x=>symbol(table,x));
  const serial=symbol(table,'Serial');
  for(const mode of ['usb_wire_stop_fast','usb_wire_stop_slow',
   'usb_wire_white_fast','usb_wire_white_slow','usb_wire_junk_slow']) {
   let modePass=0;
   for(let phase=0;phase<5;phase++) {
    const r=result(run(probe,[bin,String(p.cpu),eeprom[i],...sym,mode,
     String(phase)],{PERPOMPA_SOFT16_SERIAL_ADDR:serial}));
    const n=k=>r.num(k),ev=r.str('events').match(/^(\d+)\/(\d+)$/);
    const isolated=mode.startsWith('usb_wire_stop_');
    const fast=mode.endsWith('_fast');
    const whiteSlow=mode==='usb_wire_white_slow';
    const sent=isolated?(fast?36:34):(fast?132:130);
    const stopWireUs=1230000+phase*7350+(isolated?0:96*1042);
    if(process.env.PERPOMPA_SOFT17_DIAGNOSTIC)
     console.log(`SOFT17_DIAG ${p.name} ${mode} phase=${phase} `+
      `sent=${n('irq_sent')} stored=${n('irq_stored')} read=${n('irq_read')} `+
      `dor=${n('irq_dor_seen')} xoff=${n('irq_xoff')} peak=${n('irq_peak')} `+
      `wire_stop=${n('wire_stop_us')} first_stop=${n('first_usb_stop_ms')} `+
      `starts=${n('usb_starts')} stops=${n('usb_stops')} final_steps=${n('step_rises')}`);
    const ok=r.str('mode')===mode&&n('phase')===phase&&ev&&ev[1]===ev[2]&&
     r.str('wire_events')===(isolated?'1/1':'97/97')&&
     n('wire_stop_us')===stopWireUs&&
     n('irq_sent')===sent&&n('irq_stored')===sent&&n('irq_read')===sent&&
     n('irq_dor_seen')===0&&n('irq_xoff')===0&&n('irq_peak')<=63&&
     n('lcd')===1&&n('menu')===9&&n('action')===1&&
     n('eeprom_changed')===0&&n('i2c_acks')>100&&
     n('usb_starts')===2&&n('usb_stops')===2&&
     n('first_usb_start_ms')>1020&&n('first_usb_stop_ms')>1200&&
     (isolated?(n('first_usb_stop_ms')>=Math.floor(stopWireUs/1000)&&
                 n('first_usb_stop_ms')<=Math.floor(stopWireUs/1000)+40&&
                 n('irq_peak')<32):
       fast?(n('first_usb_stop_ms')>=Math.floor(stopWireUs/1000)&&
             n('irq_peak')<32):
            (n('first_usb_stop_ms')<Math.floor(stopWireUs/1000)&&
             (!whiteSlow||n('irq_peak')>=32)))&&
     n('last_usb_start_ms')>1930&&n('last_usb_stop_ms')>2300&&
     n('step_rises_at_second_usb_start')===n('step_rises_at_first_usb_stop')&&
     n('step_rises')===n('step_rises_at_last_usb_stop')&&
     n('usb_start')===0&&n('rng')===0&&n('step_port')===0;
    check(ok,`WIRE_GATE_FAIL ${p.name} ${mode} phase=${phase} `+
     ['irq_sent','irq_stored','irq_read','irq_dor_seen','irq_xoff','irq_peak',
      'wire_stop_us','first_usb_stop_ms','usb_starts','usb_stops',
      'last_usb_start_ms','step_rises_at_first_usb_stop',
      'step_rises_at_second_usb_start'].map(k=>`${k}=${n(k)}`).join(' '));
    peak=Math.max(peak,n('irq_peak'));
    if(isolated)maxIsolatedStopLag=Math.max(maxIsolatedStopLag,
     n('first_usb_stop_ms')-Math.floor(stopWireUs/1000));
    modePass++;passed++;
   }
   console.log(`SOFT17_${p.name}_${mode}=${modePass}/5 AVR_WIRE_MODEL_PASS`);
  }
 }
 console.log(`SOFT17_9600BAUD_1042US=${passed}/50 PASS MAX_SOFTWARE_RX_PEAK=${peak} `+
  `MAX_ISOLATED_STOP_LAG_MS=${maxIsolatedStopLag} `+
  'SIMAVR_MODEL_ONLY CURRENT_SOURCE_PINNED PHYSICAL_NOT_RUN');
} catch(e){console.error('SOFT17_WIRE_BLOCKED',e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
