#!/usr/bin/env node
'use strict';
// SOFT-27: source-locked real AVR CPU model. D5 Hold HIGH races with paced
// RXC bytes and synthetic TWSTO stall while an LCD repaint is pending.
// This is NOT physical PLC/UART/I2C or motor stop-time acceptance.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const tests=__dirname;
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const source='372c01899bf567156167d87fb492be80c7c9bbaf';
const profiles=[
 {hz:16000000,name:'16MHz',flash:'69808c2562bb3e932bf8e7653918e05aa5aa7bbae7bffc728bd0a377442baac9',size:27260},
 {hz:8000000,name:'8MHz',flash:'d1ca2eeef9a08f3359bbeca10b3fb00414373d43c691b4cccadc9089670be29f',size:27256}
];
const cases=[
 {name:'slotB_complete',allow:true,boot:'0'},
 {name:'slotB_first_ff',allow:true,boot:'0'},
 {name:'virgin_complete',allow:false,boot:'0'},
 {name:'witness_damaged',allow:false,boot:'2'}
];
const phases=[228,230,240,350];
const simulator='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
function check(ok,msg){if(!ok)throw Error(msg);}
function gitBlob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function run(exe,args,env={}){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,maxBuffer:14*1024*1024,
  env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC_FAIL ${path.basename(exe)} ${r.status} `+
  `${String(r.stderr||'').slice(-650)} ${String(r.stdout||'').slice(-450)}`);
 return r.stdout;
}
function addr(table,name){
 const l=table.split(/\r?\n/).find(x=>x.trim().endsWith(` ${name}`));
 check(l,`SYMBOL_MISSING ${name}`);
 return `0x${(parseInt(l.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
function data(log,name){
 const row=log.split(/\r?\n/).find(x=>x.startsWith(name+' '));
 check(row,`RESULT_MISSING ${name}`);
 return Object.fromEntries(row.slice(name.length+1).split(' ').map(x=>x.split('=')));
}
let tmp;
try{
 check(process.argv.length===4,'USAGE: gate 16MHz.elf 8MHz.elf');
 check(gitBlob(fs.readFileSync(path.join(active,'Peristaltic_Pump_Software_v1.07.ino')))===source,
  'SOURCE_PIN_CHANGED');
 check(gitBlob(fs.readFileSync(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino')))==='957f963c1d4f59a04f18a896e9f6c92890061a49','FROZEN_V106_CHANGED');
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simulator,'SIMAVR_NOT_PINNED');
 const lib=path.join(sim,'simavr',`obj-${run('gcc',['-dumpmachine']).trim()}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
 const nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft27-concurrent-'));
 const maker=path.join(tmp,'maker'),probe=path.join(tmp,'probe');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
  path.join(tests,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const fixtures=run(maker,[tmp]);
 check(fixtures.includes('SOFT24_SOURCE_FIXTURES=38/38 MODEL_PASS'),
  'EEPROM_FIXTURE_ORACLE_CHANGED');
 const expected=new Map(fixtures.split(/\r?\n/).filter(x=>x.startsWith('SOFT24_FIXTURE '))
  .map(x=>{const v=data(x,'SOFT24_FIXTURE');return [`${v.hz}:${v.name}`,v];}));
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(tests,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),'SP_SELFTEST_FAIL');
 let count=0,rxCount=0,timeoutCount=0,maxPostHigh=0,maxStopUs=0,positive=0,denied=0;
 let minHeapStack=Infinity,maxModelStack=0;
 for(let pi=0;pi<profiles.length;pi++){
  const p=profiles[pi],elf=path.resolve(process.argv[pi+2]),bin=path.join(tmp,`${p.name}.bin`);
  run(copy,['-O','binary','-j','.text','-j','.data',elf,bin]);
  const b=fs.readFileSync(bin);
  check(b.length===p.size&&sha(b)===p.flash,`OFFICIAL_FLASH_CHANGED ${p.name}`);
  const symbols=run(nm,['-S','--defined-only',elf]);
  for(const testcase of cases){
   const fixture=expected.get(`${p.hz}:${testcase.name}`);
   check(fixture&&fixture.boot===testcase.boot,'EEPROM_ORACLE_MISSING');
   for(const wrap of [false,true])for(const stopMs of phases){
    const out=path.join(tmp,'after.eep');
    const args=[bin,String(p.hz),'35000000',
     ...[13,16,18,19,24].map(n=>addr(symbols,`__vector_${n}`)),
     addr(symbols,'__brkval'),addr(symbols,'__heap_start'),
     '--soft26-stop',addr(symbols,'lcd_init_ok'),fixture.file,
     addr(symbols,'menu'),addr(symbols,'in_menu'),addr(symbols,'in_action'),
     addr(symbols,'migrationBoot'),out];
    const log=run(probe,args,{
     PERPOMPA_SOFT24_RNG_ADDR:addr(symbols,'rng_running'),
     PERPOMPA_SOFT24_USB_ADDR:addr(symbols,'usb_start'),
     PERPOMPA_SOFT24_REMOTE_ADDR:addr(symbols,'remote_armed'),
     PERPOMPA_SOFT25_STARTED_ADDR:addr(symbols,'remote_started'),
     PERPOMPA_SOFT25_STABLE_ADDR:addr(symbols,'remote_stable_state'),
     PERPOMPA_SOFT26_MILLIS_ADDR:addr(symbols,'timer0_millis'),
     PERPOMPA_SOFT26_STOP_MS:String(stopMs),
     PERPOMPA_SOFT27_CONCURRENT:'1',
     PERPOMPA_SOFT27_TWI_VAL_ADDR:addr(symbols,'val_change'),
     PERPOMPA_SOFT27_TWI_CACHE_ADDR:addr(symbols,'lcd_cache_valid'),
     PERPOMPA_SOFT27_TWI_STOP_PC:addr(symbols,'twi_stop'),
     PERPOMPA_SOFT27_TWI_TIMEOUT_PC:addr(symbols,'twi_handleTimeout'),
     ...(wrap?{PERPOMPA_SOFT26_WRAP:'1'}:{})
    });
    const s=data(log,'SOFT26_STOP_RESULT'),t=data(log,'SOFT27_CONCURRENT_RESULT');
    const stack=data(log,'SOFT06_RESULT');
    const n=k=>Number(s[k]),m=k=>Number(t[k]);
    const tag=`${p.name}/${testcase.name}/${wrap?'WRAP':'NORMAL'}/${stopMs}`;
    check(n('ready')===1&&s.boot===testcase.boot&&s.cal===fixture.cal&&
     n('released')===1&&n('stop_ms')===stopMs&&n('clock_preset')===1&&
     n('rng_final')===0&&n('started_final')===0&&n('action_final')===0&&
     n('step_high')===0&&n('usb')===0&&n('eeprom_changed')===0&&
     n('stopped_cycle')>=n('release_cycle')&&
     n('step_final')===n('step_stopped')&&
     fs.readFileSync(out).equals(fs.readFileSync(fixture.file)),
     `STOP_OR_EEPROM_FAIL ${tag} ${JSON.stringify(s)}`);
    check(!testcase.allow||!n('start_events')||n('start_cycle')<=n('release_cycle'),
     `POST_RELEASE_RESTART ${tag}`);
    check(m('uart_sent')===12&&m('uart_rx')>=12&&
     m('uart_at_stop')>=m('uart_at_release')&&m('fault_refresh')===1&&
     m('fault_wait_hits')>0&&m('fault_timeout_hit')===1,
     `UART_OR_TWI_STIMULUS_MISSING ${tag} ${JSON.stringify(t)}`);
    check(Number(stack.invalid_sp)===0&&Number(stack.heap_collision)===0&&
     Number(stack.min_sim_heap_gap)>0&&Number(stack.completed_pairs)>0,
     `SP_OR_HEAP_MODEL_ERROR ${tag} ${JSON.stringify(stack)}`);
    minHeapStack=Math.min(minHeapStack,Number(stack.min_sim_heap_gap));
    maxModelStack=Math.max(maxModelStack,
     parseInt(stack.initial_sp,16)-parseInt(stack.min_completed_sp,16));
    const delta=Math.round((n('stopped_cycle')-n('release_cycle'))*1e6/p.hz);
    check(delta>=0&&delta<200000,`STOP_MODEL_BUDGET ${tag} ${delta}`);
    maxStopUs=Math.max(maxStopUs,delta);
    maxPostHigh=Math.max(maxPostHigh,n('step_final')-n('step_release'));
    rxCount+=m('uart_rx');
    timeoutCount++;
    if(n('start_events'))positive++;else denied++;
    count++;
   }
  }
 }
 check(count===64&&positive>0&&denied>0&&timeoutCount>0,
  `COVERAGE_INSUFFICIENT count=${count} start=${positive} deny=${denied} fault=${timeoutCount}`);
 console.log(`SOFT27_REMOTE_HIGH_UART_TWI_CONCURRENT=${count}/64 AVR_SIM_PASS `+
  `RX_IRQ_TOTAL=${rxCount} TWI_TIMEOUT_HIT=${timeoutCount}/64 `+
  `STARTED=${positive} DENIED=${denied} MAX_POST_HIGH_STEPS=${maxPostHigh} `+
  `MAX_MODEL_STOP_US=${maxStopUs} MIN_SIM_HEAP_STACK_GAP=${minHeapStack} `+
  `MAX_COMPLETED_SP_STACK=${maxModelStack}`);
 console.log('SOFT27_SYNTHETIC_TWSTO_AND_VIRTUAL_UART_NOT_PHYSICAL; ALL_ISR_PATHS=REVIEW; RELEASE_BLOCKED');
}catch(e){console.error(`SOFT27_CONCURRENT_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
