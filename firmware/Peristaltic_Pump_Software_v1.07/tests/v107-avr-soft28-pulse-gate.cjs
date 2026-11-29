#!/usr/bin/env node
'use strict';
// SOFT-28: actual AVR instructions, source-generated EEPROM Pulse settings,
// GPIO D5 edges, 9600-baud RXC and synthetic Wire TWSTO timeout. Sim-only.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const sourceSha='372c01899bf567156167d87fb492be80c7c9bbaf';
const simSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const profiles=[
 {hz:16000000,name:'16MHz',size:27260,flash:'69808c2562bb3e932bf8e7653918e05aa5aa7bbae7bffc728bd0a377442baac9'},
 {hz:8000000,name:'8MHz',size:27256,flash:'d1ca2eeef9a08f3359bbeca10b3fb00414373d43c691b4cccadc9089670be29f'}
];
const cases=[
 {name:'slotB_complete',allowed:true,boot:'0'},
 {name:'slotB_first_ff',allowed:true,boot:'0'},
 {name:'virgin_complete',allowed:false,boot:'0'},
 {name:'witness_damaged',allowed:false,boot:'2'}
];
const phases=[225,240,350];
function check(ok,msg){if(!ok)throw Error(msg);}
function gitBlob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function run(exe,args,env={}){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,maxBuffer:12*1024*1024,env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC_FAILED ${path.basename(exe)} status=${r.status} `+
  `${String(r.stderr||'').slice(-800)} ${String(r.stdout||'').slice(-650)}`);
 return r.stdout;
}
function addr(nm,name){
 const line=nm.split(/\r?\n/).find(x=>x.trim().endsWith(` ${name}`));
 check(line,`MISSING_SYMBOL ${name}`);
 return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
function fields(raw,prefix){
 const line=raw.split(/\r?\n/).find(x=>x.startsWith(prefix+' '));
 check(line,`MISSING_RESULT ${prefix}`);
 return Object.fromEntries(line.slice(prefix.length+1).split(' ').map(x=>x.split('=')));
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node gate official16.elf official8.elf');
 check(gitBlob(fs.readFileSync(path.join(active,'Peristaltic_Pump_Software_v1.07.ino')))===sourceSha,'ACTIVE_SOURCE_PIN_CHANGED');
 check(gitBlob(fs.readFileSync(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino')))==='957f963c1d4f59a04f18a896e9f6c92890061a49','FROZEN_V106_CHANGED');
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,'SIMAVR_NOT_PINNED');
 const lib=path.join(sim,'simavr',`obj-${run('gcc',['-dumpmachine']).trim()}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_STATIC_LIB_MISSING');
 const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft28-pulse-'));
 const maker=path.join(temp,'maker'),probe=path.join(temp,'probe');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const fixtureLog=run(maker,[temp,'--soft28-pulse']);
 check(fixtureLog.includes('SOFT28_PULSE_SOURCE_FIXTURES=38/38 MODEL_PASS'),'PULSE_EEPROM_ORACLE_UNAVAILABLE');
 const entries=new Map(fixtureLog.split(/\r?\n/).filter(x=>x.startsWith('SOFT24_FIXTURE ')).map(x=>{
  const f=fields(x,'SOFT24_FIXTURE');return [`${f.hz}:${f.name}`,f];}));
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),'SP_CLASSIFIER_FAIL');
 let total=0,starts=0,stops=0,denied=0,twi=0,rx=0;
 let minGap=Infinity,maxSteps=0;
 for(let pidx=0;pidx<profiles.length;pidx++){
  const p=profiles[pidx],elf=path.resolve(process.argv[pidx+2]);
  const image=path.join(temp,`${p.name}.bin`);
  run(copy,['-O','binary','-j','.text','-j','.data',elf,image]);
  const bytes=fs.readFileSync(image);
  check(bytes.length===p.size&&sha(bytes)===p.flash,`OFFICIAL_FLASH_SHA_CHANGED ${p.name}`);
  const symbols=run(nmTool,['-S','--defined-only',elf]);
  for(const c of cases){
   const fixture=entries.get(`${p.hz}:${c.name}`);
   check(fixture&&fixture.boot===c.boot&&fs.statSync(fixture.file).size===1024,
    `EEPROM_FIXTURE_MISSING ${p.name}/${c.name}`);
   for(const wrap of [false,true])for(const release of phases){
    const output=path.join(temp,'after.eep');
    const args=[image,String(p.hz),'55000000',
     ...[13,16,18,19,24].map(n=>addr(symbols,`__vector_${n}`)),
     addr(symbols,'__brkval'),addr(symbols,'__heap_start'),
     '--soft28-pulse',addr(symbols,'lcd_init_ok'),fixture.file,
     addr(symbols,'menu'),addr(symbols,'in_menu'),addr(symbols,'in_action'),
     addr(symbols,'migrationBoot'),output];
    const log=run(probe,args,{
     PERPOMPA_SOFT24_RNG_ADDR:addr(symbols,'rng_running'),
     PERPOMPA_SOFT24_USB_ADDR:addr(symbols,'usb_start'),
     PERPOMPA_SOFT24_REMOTE_ADDR:addr(symbols,'remote_armed'),
     PERPOMPA_SOFT25_STARTED_ADDR:addr(symbols,'remote_started'),
     PERPOMPA_SOFT25_STABLE_ADDR:addr(symbols,'remote_stable_state'),
     PERPOMPA_SOFT26_MILLIS_ADDR:addr(symbols,'timer0_millis'),
     PERPOMPA_SOFT26_STOP_MS:String(release),
     PERPOMPA_SOFT27_CONCURRENT:'1',
     PERPOMPA_SOFT27_TWI_VAL_ADDR:addr(symbols,'val_change'),
     PERPOMPA_SOFT27_TWI_CACHE_ADDR:addr(symbols,'lcd_cache_valid'),
     PERPOMPA_SOFT27_TWI_STOP_PC:addr(symbols,'twi_stop'),
     PERPOMPA_SOFT27_TWI_TIMEOUT_PC:addr(symbols,'twi_handleTimeout'),
     ...(wrap?{PERPOMPA_SOFT26_WRAP:'1'}:{})
    });
    const v=fields(log,'SOFT28_PULSE_RESULT'),s=fields(log,'SOFT06_RESULT');
    const n=k=>Number(v[k]);
    const tag=`${p.name}/${c.name}/${wrap?'WRAP':'NORMAL'}/${release}`;
    check(v.ready==='1'&&v.boot===c.boot&&v.cal===fixture.cal&&
     v.release_ms===String(release)&&v.wrap===String(Number(wrap))&&
     n('high')===1&&n('low')===1&&n('released')===1&&n('samples')===5&&
     n('edges')===(release<230?8:6)&&n('rng')===0&&n('action')===0&&
     n('started')===0&&n('stable')===1&&n('armed')===1&&n('usb')===0&&
     n('step_high')===0&&n('eeprom_changed')===0&&
     fs.readFileSync(output).equals(fs.readFileSync(fixture.file)),
     `PULSE_SAFE_FINAL_OR_EEPROM_FAIL ${tag} ${JSON.stringify(v)}`);
    check(n('uart_sent')===12&&n('uart_rx')>=12&&n('twi_fault')===1&&
     n('twi_wait')>0&&n('twi_timeout')===1&&
     Number(s.invalid_sp)===0&&Number(s.heap_collision)===0&&
     Number(s.min_sim_heap_gap)>0,
     `INTERRUPT_OR_STACK_MODEL_FAIL ${tag} ${JSON.stringify(v)}`);
    const seen=[];
    for(let i=0;i<5;i++){
     const m=v[`p${i}`].split(',').map(Number);
     check(m.length===5&&m.every(Number.isFinite),`BAD_PULSE_SAMPLE ${tag}/${i}`);
     seen.push(m);
     check(m[0]===m[1]&&m[4]===1,`PULSE_STATE_ACTION_OR_ARM_INVALID ${tag}/${i}`);
     if(i>0)check(m[2]>=seen[i-1][2],`PULSE_STEP_REVERSED ${tag}/${i}`);
    }
    const expected=c.allowed?(release<230?[0,1,0,1,0]:[1,0,1,0,0]):[0,0,0,0,0];
    check(seen.every((s,i)=>s[0]===expected[i]),
     `PULSE_TOGGLE_SEQUENCE ${tag} actual=${seen.map(s=>s[0])} expected=${expected}`);
    if(c.allowed){
     check(n('start_events')===2&&n('stop_events')===2&&n('steps')>0,
      `PULSE_START_STOP_COUNT ${tag}`);
     starts+=2;stops+=2;
    }else{
     check(n('start_events')===0&&n('stop_events')===0&&n('steps')===0,
      `PULSE_HW_MIGRATION_DENY ${tag}`);
     denied++;
    }
    minGap=Math.min(minGap,Number(s.min_sim_heap_gap));
    maxSteps=Math.max(maxSteps,n('steps'));
    twi++;rx+=n('uart_rx');total++;
   }
  }
 }
 check(total===48&&denied===24&&starts===48&&stops===48&&twi===48,
  `PULSE_MATRIX_COUNT_INVALID ${total}/${starts}/${stops}/${denied}`);
 console.log(`SOFT28_PULSE_LCD_UART_TWI=${total}/48 AVR_SIM_PASS `+
  `STARTS=${starts} STOPS=${stops} HW_DENIED=${denied} `+
  `UART_RX_IRQ=${rx} TWI_TIMEOUT=${twi}/48 `+
  `MIN_MODEL_HEAP_STACK_GAP=${minGap} MAX_STEPS=${maxSteps}`);
 console.log('SOFT28_SIMAVR_GPIO_UART_TWI_ONLY; REAL_PULSE_WAVEFORM=NOT_RUN; REAL_T_STOP=NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error(`SOFT28_PULSE_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}
