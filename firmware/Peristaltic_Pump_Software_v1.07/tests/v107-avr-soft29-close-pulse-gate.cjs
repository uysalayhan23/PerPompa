#!/usr/bin/env node
'use strict';
// SOFT-29: two electrically distinct Pulse closures, with the second near
// blocking LCD repaint. This is an AVR command/GPIO/UART/TWI simulation only.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const active=path.resolve(__dirname,'..');
// Default pins the repaired production source. Set CANDIDATE=0 only when
// reproducing the archived, known-failing old source and official old ELF.
const candidate=process.env.PERPOMPA_SOFT29_CANDIDATE!=='0';
const sourceSha=candidate?'e240b0439c981518f59e734da830fd1399ba9b58':
 '372c01899bf567156167d87fb492be80c7c9bbaf';
const simSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const profiles=[
 {hz:16000000,size:candidate?27590:27260,sha:candidate?
  '48ba080b20081d69ef0166cf28c7a6dc63d60411060a25df1821abdf840f5061':
  '69808c2562bb3e932bf8e7653918e05aa5aa7bbae7bffc728bd0a377442baac9'},
 {hz:8000000,size:candidate?27586:27256,sha:candidate?
  'a0c8054b0f99d3a2b998a30ca939e6f7f7e0d1fc2e1a10812eea9a2f5c92a2d3':
  'd1ca2eeef9a08f3359bbeca10b3fb00414373d43c691b4cccadc9089670be29f'}
];
const cases=[
 {name:'slotB_complete',allowed:true,boot:'0'},
 {name:'slotB_first_ff',allowed:true,boot:'0'},
 {name:'virgin_complete',allowed:false,boot:'0'},
 {name:'witness_damaged',allowed:false,boot:'2'}
];
const secondLows=[340,360,380,400,420,450]; // First LOW=200..320; 340ms is a 20ms bounce.
const secondWidth=100; // Each second closure itself exceeds the 30ms debounce threshold.
const diagnostic=process.env.PERPOMPA_SOFT29_DIAG==='1';
function check(ok,msg){if(!ok)throw Error(msg);}
function blob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function digest(b){return crypto.createHash('sha256').update(b).digest('hex');}
function run(exe,args,env={}){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,maxBuffer:12*1024*1024,env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC_FAILED ${path.basename(exe)} status=${r.status} `+
  `${String(r.stderr||'').slice(-450)} ${String(r.stdout||'').slice(-650)}`);
 return r.stdout;
}
function address(nm,name){
 const l=nm.split(/\r?\n/).find(x=>x.trim().endsWith(` ${name}`));
 check(l,`MISSING_SYMBOL ${name}`);
 return `0x${(parseInt(l.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
function fields(log,prefix){
 const l=log.split(/\r?\n/).find(x=>x.startsWith(prefix+' '));
 check(l,`MISSING_RESULT ${prefix}`);
 return Object.fromEntries(l.slice(prefix.length+1).split(' ').map(x=>x.split('=')));
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node gate 16MHz.elf 8MHz.elf');
 check(blob(fs.readFileSync(path.join(active,'Peristaltic_Pump_Software_v1.07.ino')))===sourceSha,
  'ACTIVE_SOURCE_PIN_CHANGED');
 const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino');
 check(blob(fs.readFileSync(frozen))==='957f963c1d4f59a04f18a896e9f6c92890061a49','FROZEN_V106_CHANGED');
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,'SIMAVR_NOT_PINNED');
 const lib=path.join(sim,'simavr',`obj-${run('gcc',['-dumpmachine']).trim()}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIB_MISSING');
 const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft29-close-'));
 const maker=path.join(temp,'fixtures'),probe=path.join(temp,'probe');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const fixtureLog=run(maker,[temp,'--soft28-pulse']);
 check(fixtureLog.includes('SOFT28_PULSE_SOURCE_FIXTURES=38/38 MODEL_PASS'),'PULSE_EEPROM_ORACLE_MISSING');
 const sources=new Map(fixtureLog.split(/\r?\n/).filter(l=>l.startsWith('SOFT24_FIXTURE ')).map(l=>{
  const f=fields(l,'SOFT24_FIXTURE');return [`${f.hz}:${f.name}`,f];}));
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),'SP_CLASSIFIER_FAIL');
 let total=0,allowed=0,denied=0,valid=0,shorts=0,rx=0,twi=0;
 let minGap=Infinity;
 const failures=[];
 for(let i=0;i<profiles.length;i++){
  const p=profiles[i],elf=path.resolve(process.argv[i+2]),image=path.join(temp,`${p.hz}.bin`);
  run(copy,['-O','binary','-j','.text','-j','.data',elf,image]);
  const b=fs.readFileSync(image);
  check(b.length===p.size&&digest(b)===p.sha,`OFFICIAL_FLASH_SHA_CHANGED ${p.hz}`);
  const symbols=run(nmTool,['-S','--defined-only',elf]);
  for(const c of cases){
   if(diagnostic&&c.name!=='slotB_complete')continue;
   const fixture=sources.get(`${p.hz}:${c.name}`);
   check(fixture&&fixture.boot===c.boot,'SOURCE_EEPROM_CASE_INVALID');
   for(const wrap of [false,true])for(const second of secondLows){
    if(diagnostic&&(wrap||second<360||second>380))continue;
    const eepromOut=path.join(temp,'after.eep');
    const args=[image,String(p.hz),'55000000',
     ...[13,16,18,19,24].map(n=>address(symbols,`__vector_${n}`)),
     address(symbols,'__brkval'),address(symbols,'__heap_start'),
     '--soft29-close',address(symbols,'lcd_init_ok'),fixture.file,
     address(symbols,'menu'),address(symbols,'in_menu'),address(symbols,'in_action'),
     address(symbols,'migrationBoot'),eepromOut];
    const log=run(probe,args,{
     PERPOMPA_SOFT24_RNG_ADDR:address(symbols,'rng_running'),
     PERPOMPA_SOFT24_USB_ADDR:address(symbols,'usb_start'),
     PERPOMPA_SOFT24_REMOTE_ADDR:address(symbols,'remote_armed'),
     PERPOMPA_SOFT25_STARTED_ADDR:address(symbols,'remote_started'),
     PERPOMPA_SOFT25_STABLE_ADDR:address(symbols,'remote_stable_state'),
     PERPOMPA_SOFT26_MILLIS_ADDR:address(symbols,'timer0_millis'),
     PERPOMPA_SOFT29_LAST_READ_ADDR:address(symbols,'remote_last_read'),
     PERPOMPA_SOFT29_LAST_CHANGE_ADDR:address(symbols,'remote_last_change_ms'),
     PERPOMPA_SOFT26_STOP_MS:'320',
     PERPOMPA_SOFT27_CONCURRENT:'1',
     PERPOMPA_SOFT27_TWI_VAL_ADDR:address(symbols,'val_change'),
     PERPOMPA_SOFT27_TWI_CACHE_ADDR:address(symbols,'lcd_cache_valid'),
     PERPOMPA_SOFT27_TWI_STOP_PC:address(symbols,'twi_stop'),
     PERPOMPA_SOFT27_TWI_TIMEOUT_PC:address(symbols,'twi_handleTimeout'),
     PERPOMPA_SOFT29_SECOND_LOW_MS:String(second),
     PERPOMPA_SOFT29_SECOND_WIDTH_MS:String(secondWidth),
     ...(wrap?{PERPOMPA_SOFT26_WRAP:'1'}:{})
    });
    const v=fields(log,'SOFT29_CLOSE_RESULT'),s=fields(log,'SOFT06_RESULT');
    const n=k=>Number(v[k]),tag=`${p.hz}/${c.name}/${wrap?'WRAP':'NORMAL'}/${second}`;
    check(v.ready==='1'&&v.boot===c.boot&&v.cal===fixture.cal&&v.release_ms==='320'&&
     v.second_low_ms===String(second)&&v.second_width_ms===String(secondWidth)&&
     n('edges')===2&&n('samples')===5&&n('uart_sent')===12&&n('uart_rx')>=12&&
     n('twi_fault')===1&&n('twi_wait')>0&&n('twi_timeout')===1&&
     n('eeprom_changed')===0&&fs.readFileSync(eepromOut).equals(fs.readFileSync(fixture.file))&&
     Number(s.invalid_sp)===0&&Number(s.heap_collision)===0&&Number(s.min_sim_heap_gap)>0,
     `PULSE_OR_IRQ_FIXTURE_INVALID ${tag} ${JSON.stringify(v)}`);
    for(let j=0;j<5;j++)check(v[`p${j}`].split(',').length===5,`MISSING_SAMPLE ${tag}/${j}`);
    minGap=Math.min(minGap,Number(s.min_sim_heap_gap));
    rx+=n('uart_rx');twi++;total++;
    if(c.allowed){
     allowed++;
     const short=second-320<30;
     if(short)shorts++;else valid++;
     const expectation=short?{start:1,stop:0,started:1}:{start:1,stop:1,started:0};
     if(n('start_events')!==expectation.start||n('stop_events')!==expectation.stop||
        n('started')!==expectation.started||n('action')!==expectation.started||
        (!short&&(n('rng')!==0||n('step_high')!==0)))
      failures.push(`${tag} starts=${n('start_events')} stops=${n('stop_events')} `+
       `final_started=${n('started')} action=${n('action')} first_start_us=${n('first_start_us')} `+
       `samples=${Array.from({length:5},(_,j)=>v[`p${j}`]).join('|')} `+
       `last_read_change=${Array.from({length:5},(_,j)=>v[`q${j}`]).join('|')}`);
    }else{
     denied++;
     check(n('start_events')===0&&n('stop_events')===0&&n('steps')===0&&
       n('started')===0&&n('action')===0&&n('rng')===0&&n('step_high')===0,
       `HW_MIGRATION_DENY ${tag}`);
    }
   }
  }
 }
 check(diagnostic||total===96&&allowed===48&&denied===48&&shorts===8&&valid===40&&twi===96,
  `MATRIX_COUNT_BAD ${total}/${allowed}/${denied}/${shorts}/${valid}`);
 console.log(`SOFT29_CLOSE_PULSE_MATRIX=${total}/${diagnostic?4:96} AVR_SIM_CASES `+
  `QUALIFIED_PAIRS=${valid} BOUNCE_CASES=${shorts} HW_DENIED=${denied} `+
  `UART_RX_IRQ=${rx} TWI_TIMEOUT=${twi}/${diagnostic?4:96} MODEL_MIN_GAP=${minGap}`);
 if(failures.length){
  console.error(`SOFT29_CLOSE_PULSE_GATE=FAIL QUALIFIED_OR_BOUNCE_MISMATCH=${failures.length}`);
  for(const f of failures)console.error(`SOFT29_COUNTEREXAMPLE ${f}`);
  process.exitCode=2;
 }else console.log(diagnostic?'SOFT29_DIAGNOSTIC=4/4 AVR_SIM_PASS':
  'SOFT29_CLOSE_PULSE_GATE=96/96 AVR_SIM_PASS PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error(`SOFT29_CLOSE_PULSE_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}
