#!/usr/bin/env node
'use strict';
// SOFT-30: pinned legacy negative vs repaired official 8/16MHz instruction
// execution. Runtime menu writes and seeded backlog are QA SRAM injections;
// the native gate independently exercises real source Timer1 callbacks.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const legacySource='e240b0439c981518f59e734da830fd1399ba9b58';
const source='e2a41352093d7b8e15a2db1c83f8cbdd511be16a';
const simSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const profiles=[
 {name:'16MHz',hz:16000000,legacy:{size:27590,sha:'48ba080b20081d69ef0166cf28c7a6dc63d60411060a25df1821abdf840f5061'},
  current:{size:27700,sha:'118287e91549bcf935f500b63cfb30daf78cd14112db08987a84e622b02986b3'}},
 {name:'8MHz',hz:8000000,legacy:{size:27586,sha:'a0c8054b0f99d3a2b998a30ca939e6f7f7e0d1fc2e1a10812eea9a2f5c92a2d3'},
  current:{size:27696,sha:'f307f00db307405023c3e1a23f55d36c9829e68ad30022f73e815740839ee83e'}}
];
const cases=[{name:'slotB_complete',allowed:true,boot:'0'},
 {name:'slotB_first_ff',allowed:true,boot:'0'},
 {name:'virgin_complete',allowed:false,boot:'0'},
 {name:'witness_damaged',allowed:false,boot:'2'}];
const scenarios=['pulse_to_hold','hold_to_pulse_stale','hold_to_pulse_fresh',
 'pulse_overflow','pulse_boot_low'];
const legacyNegatives=new Set(scenarios.slice(0,3));
function check(ok,msg){if(!ok)throw Error(msg);}
function blob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function digest(b){return crypto.createHash('sha256').update(b).digest('hex');}
function run(exe,args,env={}){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,maxBuffer:12*1024*1024,
  env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC_FAILED ${path.basename(exe)} ${r.status} `+
  `${String(r.stderr||'').slice(-700)} ${String(r.stdout||'').slice(-350)}`);
 return r.stdout;
}
function addr(nm,name){
 const line=nm.split(/\r?\n/).find(l=>l.trim().endsWith(` ${name}`));
 check(line,`SYMBOL_MISSING ${name}`);
 return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
function fields(log,prefix){
 const line=log.split(/\r?\n/).find(l=>l.startsWith(prefix+' '));
 check(line,`RESULT_MISSING ${prefix}`);
 return Object.fromEntries(line.slice(prefix.length+1).split(' ').map(v=>v.split('=')));
}
let temp;
try{
 check(process.argv.length===6,'USAGE: node gate legacy16.elf legacy8.elf current16.elf current8.elf');
 check(blob(fs.readFileSync(path.join(root,'Peristaltic_Pump_Software_v1.07.ino')))===source,
  'ACTIVE_SOURCE_UNPINNED');
 // Legacy source must exist byte-for-byte in local Git object storage, never
 // restored over the active sketch merely to recreate the counterexample.
 const old=run('git',['-C',root,'cat-file','-p',legacySource]);
 check(blob(Buffer.from(old))===legacySource,'ARCHIVED_PRE_FIX_SOURCE_CHANGED');
 const v106=path.resolve(root,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino');
 check(blob(fs.readFileSync(v106))==='957f963c1d4f59a04f18a896e9f6c92890061a49',
  'FROZEN_REFERENCE_CHANGED');
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,'SIMAVR_UNPINNED');
 const lib=path.join(sim,'simavr',`obj-${run('gcc',['-dumpmachine']).trim()}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft30-mode-'));
 const maker=path.join(temp,'fixture'),probe=path.join(temp,'probe');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',root,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const fixtureMaps={};
 for(const [mode,extra] of [['hold',[]],['pulse',['--soft28-pulse']]]){
  const location=path.join(temp,mode);fs.mkdirSync(location);
  const log=run(maker,[location,...extra]);
  check(log.includes(extra.length?'SOFT28_PULSE_SOURCE_FIXTURES=38/38 MODEL_PASS':
   'SOFT24_SOURCE_FIXTURES=38/38 MODEL_PASS'),`SOURCE_FIXTURES_${mode}_FAIL`);
  fixtureMaps[mode]=new Map(log.split(/\r?\n/).filter(x=>x.startsWith('SOFT24_FIXTURE ')).map(l=>{
   const x=fields(l,'SOFT24_FIXTURE');return [`${x.hz}:${x.name}`,x];}));
 }
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),
  'STACK_CLASSIFIER_UNAVAILABLE');
 const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 const eepromOut=path.join(temp,'after.eep');
 let total=0,allowed=0,denied=0,uart=0,twi=0,minGap=Infinity;
 const negatives=Object.fromEntries([...legacyNegatives].map(x=>[x,0]));
 for(let i=0;i<profiles.length;i++){
  const p=profiles[i];
  for(const imageKind of ['legacy','current']){
   const elf=path.resolve(process.argv[imageKind==='legacy'?i+2:i+4]);
   const image=path.join(temp,`${p.name}-${imageKind}.bin`);
   run(copy,['-O','binary','-j','.text','-j','.data',elf,image]);
   const bytes=fs.readFileSync(image),pin=p[imageKind];
   check(bytes.length===pin.size&&digest(bytes)===pin.sha,
    `OFFICIAL_FLASH_UNPINNED ${p.name}/${imageKind}`);
   const nm=run(nmTool,['--defined-only',elf]);
   for(const c of cases)for(const wrap of [false,true])for(const scenario of scenarios){
    // Locked/virgin boot intentionally falls back to default Pulse regardless
    // of the unavailable saved Hold record; do not fabricate a Hold mode.
    if(!c.allowed&&scenario.startsWith('hold_'))continue;
    if(imageKind==='legacy'&&(!c.allowed||!legacyNegatives.has(scenario)))continue;
    const fixture=fixtureMaps[scenario.startsWith('hold_')?'hold':'pulse'].get(`${p.hz}:${c.name}`);
    check(fixture&&fixture.boot===c.boot,`FIXTURE_MISMATCH ${p.name}/${c.name}/${scenario}`);
    const args=[image,String(p.hz),'55000000',
     ...[13,16,18,19,24].map(v=>addr(nm,`__vector_${v}`)),
     addr(nm,'__brkval'),addr(nm,'__heap_start'),
     '--soft30-mode',addr(nm,'lcd_init_ok'),fixture.file,addr(nm,'menu'),
     addr(nm,'in_menu'),addr(nm,'in_action'),addr(nm,'migrationBoot'),eepromOut];
    const log=run(probe,args,{
     PERPOMPA_SOFT24_RNG_ADDR:addr(nm,'rng_running'),
     PERPOMPA_SOFT24_USB_ADDR:addr(nm,'usb_start'),
     PERPOMPA_SOFT24_REMOTE_ADDR:addr(nm,'remote_armed'),
     PERPOMPA_SOFT25_STARTED_ADDR:addr(nm,'remote_started'),
     PERPOMPA_SOFT25_STABLE_ADDR:addr(nm,'remote_stable_state'),
     PERPOMPA_SOFT26_MILLIS_ADDR:addr(nm,'timer0_millis'),
     PERPOMPA_SOFT29_LAST_READ_ADDR:addr(nm,'remote_last_read'),
     PERPOMPA_SOFT29_LAST_CHANGE_ADDR:addr(nm,'remote_last_change_ms'),
     PERPOMPA_SOFT30_PENDING_ADDR:addr(nm,'remote_pulse_irq_pending'),
     PERPOMPA_SOFT30_OVERFLOW_ADDR:addr(nm,'remote_pulse_irq_overflow'),
     PERPOMPA_SOFT26_STOP_MS:'320',PERPOMPA_SOFT27_CONCURRENT:'1',
     PERPOMPA_SOFT27_TWI_VAL_ADDR:addr(nm,'val_change'),
     PERPOMPA_SOFT27_TWI_CACHE_ADDR:addr(nm,'lcd_cache_valid'),
     PERPOMPA_SOFT27_TWI_STOP_PC:addr(nm,'twi_stop'),
     PERPOMPA_SOFT27_TWI_TIMEOUT_PC:addr(nm,'twi_handleTimeout'),
     PERPOMPA_SOFT30_SCENARIO:scenario,
     ...(wrap?{PERPOMPA_SOFT26_WRAP:'1'}:{})
    });
    const v=fields(log,'SOFT30_MODE_RESULT'),s=fields(log,'SOFT06_RESULT');
    const n=k=>Number(v[k]);
    const tag=`${imageKind}/${p.name}/${c.name}/${wrap?'WRAP':'NORMAL'}/${scenario}`;
    check(v.case===scenario&&n('switched')===1&&
     n('initial_mode')===(scenario.startsWith('hold_')?0:1)&&
     n('final_mode')===(scenario==='pulse_to_hold'?0:1)&&
     n('uart_sent')===12&&n('uart_rx')>=12&&n('twi_timeout')===1&&
     n('eeprom_changed')===0&&fs.readFileSync(eepromOut).equals(fs.readFileSync(fixture.file))&&
     Number(s.invalid_sp)===0&&Number(s.heap_collision)===0&&Number(s.min_sim_heap_gap)>0,
     `IRQS_OR_EEPROM_OR_MODE_INVALID ${tag} ${JSON.stringify(v)}`);
    if(imageKind==='legacy'){
     if((scenario==='pulse_to_hold'||scenario==='hold_to_pulse_stale')&&n('started')===1&&n('action')===1)
      negatives[scenario]++;
     if(scenario==='hold_to_pulse_fresh'&&n('started')===0)negatives[scenario]++;
     continue; // Never promote legacy source to PASS.
    }
    const expected=c.allowed&&scenario==='hold_to_pulse_fresh'?1:0;
    check(n('started')===expected&&n('action')===expected&&
     (expected?n('rng')===1&&n('steps')>0:
      n('rng')===0&&n('step_high')===0),
     `MODE_START_STOP_OR_FAIL_CLOSED ${tag} ${JSON.stringify(v)} ${JSON.stringify(s)}`);
    if(!c.allowed)check(n('steps')===0,`HW_DENIAL_BYPASS ${tag}`);
    if(c.allowed)allowed++;else denied++;
    if(scenario==='hold_to_pulse_fresh'||scenario==='pulse_boot_low')
     check(n('fresh_low')===1&&n('fresh_high')===1,`FRESH_CONTACT_NOT_INJECTED ${tag}`);
    minGap=Math.min(minGap,Number(s.min_sim_heap_gap));
    uart+=n('uart_rx');twi++;total++;
   }
  }
 }
 check(total===64&&allowed===40&&denied===24&&twi===64,
  `CURRENT_MATRIX_BAD ${total}/${allowed}/${denied}`);
 for(const [mode,hit] of Object.entries(negatives))
  check(hit>=2,`LEGACY_COUNTEREXAMPLE_NOT_REPRODUCED ${mode} hit=${hit}`);
 console.log(`SOFT30_MODE_MATRIX=${total}/64 AVR_SIM_PASS ALLOWED=${allowed} DENIED=${denied} `+
  `UART_RX_ISR=${uart} TWI_TIMEOUT=${twi}/64 MIN_MODEL_HEAP_GAP=${minGap}`);
 console.log(`SOFT30_LEGACY_EXPECTED_NEGATIVES=${JSON.stringify(negatives)} AVR_SIM_FAIL_AS_EXPECTED`);
 console.log('SOFT30_MODE_GATE=64/64 AVR_SIM_PASS PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error(`SOFT30_MODE_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}
