#!/usr/bin/env node
'use strict';
// SOFT-26: bounded, source/AVR-binary-locked Remote D5 HIGH STOP latency
// around the 30 ms debounce boundary and Arduino Timer0 millis() rollover.
// Virtual GPIO/PCF8574 + EEPROM fixtures are NOT physical T_STOP evidence.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const source='372c01899bf567156167d87fb492be80c7c9bbaf';
const v106='957f963c1d4f59a04f18a896e9f6c92890061a49';
const simCommit='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const headers={
 'hw-setup-profile.h':'4e4bcc7e13730917c436137edd3ce56d6c09d09e',
 'hw-setup-runtime.h':'574920f1228bc7db9237a816a3a6fab7dce85eb2',
 'p0-02-usb-parser.h':'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
 'p0-04-settings-store.h':'566dd4cdd43685e45998ec75029a71c9e367e3eb',
 'p004-migration-guard-candidate.h':'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
 'v2-parser.h':'1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const profiles=[
 {hz:16000000,name:'16MHz',size:27260,flash:'69808c2562bb3e932bf8e7653918e05aa5aa7bbae7bffc728bd0a377442baac9'},
 {hz:8000000,name:'8MHz',size:27256,flash:'d1ca2eeef9a08f3359bbeca10b3fb00414373d43c691b4cccadc9089670be29f'}
];
const scenarios=[
 {name:'slotB_complete',allow:true,boot:'0'},
 {name:'slotB_first_ff',allow:true,boot:'0'},
 {name:'virgin_complete',allow:false,boot:'0'},
 {name:'witness_damaged',allow:false,boot:'2'}
];
const phases=[228,229,230,240,350,500,650];
function check(ok,why){if(!ok)throw Error(why);}
function gitBlob(file){const b=fs.readFileSync(file);
 return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function sha256(file){return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
function run(exe,args,env={}){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,maxBuffer:12*1024*1024,
  env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC_FAIL ${path.basename(exe)} ${r.status} `+
  `${r.error||''} ${String(r.stderr||'').slice(-500)} ${String(r.stdout||'').slice(-500)}`);
 return r.stdout;
}
function metrics(log,prefix){
 const row=log.split(/\r?\n/).find(s=>s.startsWith(prefix+' '));
 check(row,`METRIC_MISSING ${prefix}`);
 return Object.fromEntries(row.slice(prefix.length+1).split(' ').map(s=>s.split('=')));
}
function address(nm,name){
 const line=nm.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
 check(line,`SYMBOL_MISSING ${name}`);
 return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node gate official16.elf official8.elf');
 check(gitBlob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===source,
  'FIRMWARE_SOURCE_CHANGED');
 check(gitBlob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===v106,
  'FROZEN_SOURCE_CHANGED');
 for(const [file,sha] of Object.entries(headers))check(
  gitBlob(path.join(active,file))===sha&&gitBlob(path.join(frozen,file))===sha,
  `LOCKED_HEADER_CHANGED ${file}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simCommit,
  'SIMAVR_SOURCE_UNPINNED');
 const machine=run('gcc',['-dumpmachine']).trim();
 const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
 const nmExe=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copyExe=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft26-'));
 const maker=path.join(temp,'maker'),probe=path.join(temp,'probe');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const fixtures=run(maker,[temp]);
 check(fixtures.includes('SOFT24_SOURCE_FIXTURES=38/38 MODEL_PASS'),
  'EEPROM_SOURCE_FIXTURE_CHANGED');
 const rows=fixtures.split(/\r?\n/).filter(s=>s.startsWith('SOFT24_FIXTURE '));
 check(rows.length===38,'EEPROM_FIXTURE_COUNT');
 const expected=new Map(rows.map(line=>{const v=metrics(line,'SOFT24_FIXTURE');
  return [`${v.hz}:${v.name}`,v];}));
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
  '-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),
  'AVR_PROBE_SELF_TEST');
 let total=0,permit=0,deny=0,boundary=0,afterRelease=0;
 let maxStopUs=0,maxPostReleaseSteps=0,minStopUs=Infinity,maxTwi=0;
 for(const [pidx,p] of profiles.entries()){
  const elf=path.resolve(process.argv[pidx+2]);
  const bin=path.join(temp,`${p.name}.bin`);
  run(copyExe,['-O','binary','-j','.text','-j','.data',elf,bin]);
  check(fs.statSync(bin).size===p.size&&sha256(bin)===p.flash,
   `OFFICIAL_AVR_FLASH_MISMATCH ${p.name}`);
  const nm=run(nmExe,['-S','--defined-only',elf]);
  const menu=nm.split(/\r?\n/).find(s=>/\s+menu$/.test(s));
  check(menu&&parseInt(menu.trim().split(/\s+/)[1],16)===240,
   `AVR_MENU_LAYOUT_CHANGED ${p.name}`);
  for(const scenario of scenarios){
   const fixture=expected.get(`${p.hz}:${scenario.name}`);
   check(fixture&&fixture.boot===scenario.boot&&
    fs.statSync(fixture.file).size===1024,`EEPROM_FIXTURE_UNEXPECTED ${p.name} ${scenario.name}`);
   for(const wrap of [false,true])for(const stopMs of phases){
    const out=path.join(temp,'after.eep');
    const args=[bin,String(p.hz),'35000000',
     ...[13,16,18,19,24].map(k=>address(nm,`__vector_${k}`)),
     address(nm,'__brkval'),address(nm,'__heap_start'),
     '--soft26-stop',address(nm,'lcd_init_ok'),fixture.file,
     address(nm,'menu'),address(nm,'in_menu'),address(nm,'in_action'),
     address(nm,'migrationBoot'),out];
    const log=run(probe,args,{
     PERPOMPA_SOFT24_RNG_ADDR:address(nm,'rng_running'),
     PERPOMPA_SOFT24_USB_ADDR:address(nm,'usb_start'),
     PERPOMPA_SOFT24_REMOTE_ADDR:address(nm,'remote_armed'),
     PERPOMPA_SOFT25_STARTED_ADDR:address(nm,'remote_started'),
     PERPOMPA_SOFT25_STABLE_ADDR:address(nm,'remote_stable_state'),
     PERPOMPA_SOFT26_MILLIS_ADDR:address(nm,'timer0_millis'),
     PERPOMPA_SOFT26_STOP_MS:String(stopMs),
     ...(wrap?{PERPOMPA_SOFT26_WRAP:'1'}:{})
    });
    const v=metrics(log,'SOFT26_STOP_RESULT');
    const n=k=>Number(v[k]);
    const tag=`${p.name}/${scenario.name}/${wrap?'WRAP':'NORMAL'}/${stopMs}`;
    const steps=n('step_final'),started=n('start_events'),stopped=n('stop_events');
    check(v.ready==='1'&&v.boot===scenario.boot&&v.cal===fixture.cal&&
     v.stop_ms===String(stopMs)&&v.wrap===String(Number(wrap))&&
     v.clock_preset==='1'&&v.high==='1'&&v.low==='1'&&v.released==='1'&&
     v.armed==='1'&&n('release_cycle')>0&&n('stopped_cycle')>=n('release_cycle')&&
     v.stable_final==='1'&&v.rng_final==='0'&&v.started_final==='0'&&
     v.action_final==='0'&&v.usb==='0'&&v.step_high==='0'&&
     v.eeprom_changed==='0'&&n('timer1')>10&&
     fs.readFileSync(out).equals(fs.readFileSync(fixture.file)),
     `STOP_SAFE_END_OR_EEPROM_MISMATCH ${tag} ${JSON.stringify(v)}`);
    check(n('step_final')===n('step_stopped')&&
     n('step_final')>=n('step_release')&&n('twi_stopped')>=n('twi_release'),
     `STEP_AFTER_STOP_OR_TWI_REVERSED ${tag} ${JSON.stringify(v)}`);
    const stopUs=Math.round((n('stopped_cycle')-n('release_cycle'))*1000000/p.hz);
    check(stopUs>=0&&stopUs<200000,`STOP_MODEL_TIMEOUT ${tag} ${stopUs}`);
    check(wrap?n('millis_release')<20:n('millis_release')>200,
     `MILLIS_ROLLOVER_OBSERVATION_MISSING ${tag} ${v.millis_release}`);
    // HOLD is a level contact: even when a 29-30ms closure just qualifies
    // in millis() ticks, a still-blocked LCD repaint must not create a new
    // motor START *after* D5 has physically returned HIGH in this GPIO model.
    check(!scenario.allow||!started||n('start_cycle')<=n('release_cycle'),
     `HOLD_START_AFTER_D5_HIGH ${tag} ${JSON.stringify(v)}`);
    if(!scenario.allow||stopMs<=228){
     check(steps===0&&started===0&&stopped===0,
      `DENIED_OR_PREDEBOUNCE_START ${tag} ${JSON.stringify(v)}`);
     deny++;
    }else if(stopMs>=240){
     check(steps>0&&started===1&&stopped===1&&
      n('first_step_cycle')>0&&n('start_cycle')>0,
      `VALID_START_OR_STOP_MISSING ${tag} ${JSON.stringify(v)}`);
     permit++;
    }else{
     check(started<=1&&stopped===started,
      `EXACT_DEBOUNCE_RESTART ${tag} ${JSON.stringify(v)}`);
     boundary++;
    }
    if(n('start_cycle')>n('release_cycle')&&started)afterRelease++;
    maxStopUs=Math.max(maxStopUs,stopUs);
    minStopUs=Math.min(minStopUs,stopUs);
    maxPostReleaseSteps=Math.max(maxPostReleaseSteps,steps-n('step_release'));
    maxTwi=Math.max(maxTwi,n('twi_stopped')-n('twi_release'));
    total++;
   }
   console.log(`SOFT26_${p.name}_${scenario.name}=14/14 AVR_SIM_PASS `+
    `STOP_PHASES=${phases.join(',')} NORMAL_AND_ROLLOVER=PASS`);
  }
 }
 check(total===112&&permit===32&&deny===64&&boundary===16,
  `PHASE_MIX_CHANGED ${total}/${permit}/${deny}/${boundary}`);
 console.log(`SOFT26_D5_STOP_TIMING=112/112 AVR_SIM_PASS `+
  `PERMITTED=${permit} DENIED=${deny} BOUNDARY=${boundary} `+
  `BOUNDARY_POST_RELEASE_START=${afterRelease} `+
  `STOP_OBSERVED_US=${minStopUs}..${maxStopUs} `+
  `MAX_STEPS_AFTER_D5_HIGH=${maxPostReleaseSteps} `+
  `MAX_TWI_IRQ_DURING_STOP=${maxTwi}`);
 console.log('SOFT26_GPIO_LCD_TWI_TIMING_SIM_ONLY; PHYSICAL_T_STOP=NOT_RUN; ' +
  'CONTACT_WAVEFORM=NOT_RUN; ALL_PATHS_ISR_STACK=REVIEW; RELEASE_BLOCKED');
}catch(e){console.error(`SOFT26_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}
