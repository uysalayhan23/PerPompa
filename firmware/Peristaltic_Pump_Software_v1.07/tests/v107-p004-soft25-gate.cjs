#!/usr/bin/env node
'use strict';
// SOFT-25: real compiled AVR instruction model, D5 held LOW at boot, a short
// HIGH glitch, a debounced HIGH release, two fresh LOW START/HIGH STOP pairs.
// EEPROM images are source-generated synthetic cuts, NOT real power cycling.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const simSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const sourceSha='672d765a13068990efdd24f160602e41d6deea8f';
const frozenSha='957f963c1d4f59a04f18a896e9f6c92890061a49';
const headers={
 'hw-setup-profile.h':'4e4bcc7e13730917c436137edd3ce56d6c09d09e',
 'hw-setup-runtime.h':'574920f1228bc7db9237a816a3a6fab7dce85eb2',
 'p0-02-usb-parser.h':'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
 'p0-04-settings-store.h':'566dd4cdd43685e45998ec75029a71c9e367e3eb',
 'p004-migration-guard-candidate.h':'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
 'v2-parser.h':'1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const profiles=[
 {hz:16000000,name:'16MHz',size:27238,
  official:'c2d82b8a32bba640ed7461d1499d324017164cdb0ad2abc13f15206e7bf13f9f',
  secondary:'234118802c851789ff5c55e27232458bf10521931f9f6fe24b475b34ad8a2452'},
 {hz:8000000,name:'8MHz',size:27234,
  official:'03f2ba6272825eb9b2b1c0aa86be279b9cbfb0a254c7e0e2c740249fb7b026ab',
  secondary:'995c9da5c8a6f97f29169c413bd8c55cb6083634fe27c20610ebe93f81779992'}
];
function check(test,label){if(!test)throw Error(label);}
function blob(file){const b=fs.readFileSync(file);
 return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function sha256(file){return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
function run(exe,args,env={}){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,maxBuffer:12*1024*1024,
  env:{...process.env,...env}});
 check(!r.error&&r.status===0,`RUN_FAILED ${path.basename(exe)} ${r.status} `+
  `${r.error||''} ${String(r.stderr||'').slice(-600)} ${String(r.stdout||'').slice(-900)}`);
 return r.stdout;
}
function metrics(output,prefix){
 const line=output.split(/\r?\n/).find(s=>s.startsWith(prefix+' '));
 check(line,`METRIC_MISSING ${prefix}`);
 return Object.fromEntries(line.slice(prefix.length+1).trim().split(' ').map(s=>s.split('=')));
}
function address(nm,name){
 const line=nm.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
 check(line,`SYMBOL_MISSING ${name}`);
 return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
function checkTimeline(row,metric,hwAllowed){
 const snapshots=Array.from({length:8},(_,i)=>{
  const raw=metric[`c${i}`];
  check(raw&&/^\d+(,\d+){5}$/.test(raw),`SNAPSHOT_INVALID ${row.name} ${i}`);
  const [steps,armed,started,action,rng,stable]=raw.split(',').map(Number);
  check([armed,started,action,rng,stable].every(v=>v===0||v===1),
   `FLAG_INVALID ${row.name} ${i}`);
  return {steps,armed,started,action,rng,stable};
 });
 const [boot,glitch,released,early,start,stop,restart,restop]=snapshots;
 const noStart=s=>s.steps===0&&s.started===0&&s.action===0&&s.rng===0;
 check(noStart(boot)&&noStart(glitch)&&!boot.armed&&!glitch.armed&&
  !boot.stable&&!glitch.stable,`BOOT_LOW_OR_GLITCH_ARMED ${row.name}`);
 check(noStart(released)&&noStart(early)&&released.armed&&early.armed&&
  released.stable===1&&early.stable===1,`HIGH_RELEASE_OR_DEBOUNCE_BAD ${row.name}`);
 // At 305ms, LOW has existed only 25ms, so it has not debounced yet.
 check(early.stable===1,`LOW_BEFORE_30MS_WAS_ACCEPTED ${row.name}`);
 check(start.armed===1&&start.stable===0&&stop.stable===1&&
  restart.stable===0&&restop.stable===1,`REMOTE_DEBOUNCE_STATE ${row.name}`);
 if(hwAllowed){
  check(start.steps>0&&start.started===1&&start.action===1&&start.rng===1,
   `VALID_RECORD_FRESH_START_REJECTED ${row.name}`);
  check(stop.steps>=start.steps&&stop.started===0&&stop.action===0&&stop.rng===0,
   `FIRST_HIGH_RELEASE_DID_NOT_STOP ${row.name}`);
  check(restart.steps>stop.steps&&restart.started===1&&restart.action===1&&restart.rng===1,
   `VALID_RECORD_SECOND_START_REJECTED ${row.name}`);
  check(restop.steps>=restart.steps&&restop.started===0&&restop.action===0&&restop.rng===0,
   `SECOND_HIGH_RELEASE_DID_NOT_STOP ${row.name}`);
 }else{
  check(snapshots.every(s=>s.steps===0&&s.started===0&&s.action===0&&s.rng===0),
   `LOCKED_OR_UNARMED_RECORD_STARTED ${row.name}`);
 }
 return snapshots;
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node gate current16.elf current8.elf');
 check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===sourceSha,
  'SOURCE_SHA_CHANGED');
 check(blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSha,
  'FROZEN_SOURCE_SHA_CHANGED');
 for(const [file,sha] of Object.entries(headers))check(
  blob(path.join(active,file))===sha&&blob(path.join(frozen,file))===sha,
  `HEADER_SHA_CHANGED ${file}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,
  'SIMAVR_UNPINNED');
 const machine=run('gcc',['-dumpmachine']).trim();
 const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIB_MISSING');
 const nmExe=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copyExe=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft25-'));
 const maker=path.join(temp,'maker'),probe=path.join(temp,'probe');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const casesLog=run(maker,[temp]);
 check(casesLog.includes('SOFT24_SOURCE_FIXTURES=38/38 MODEL_PASS'),
  'SOURCE_FIXTURE_MATRIX_CHANGED');
 const cases=casesLog.split(/\r?\n/).filter(s=>s.startsWith('SOFT24_FIXTURE ')).map(s=>{
  const v=metrics(s,'SOFT24_FIXTURE');
  check(v.file.startsWith(temp+path.sep)&&fs.statSync(v.file).size===1024,
   'FIXTURE_FILE_INVALID');
  return {hz:Number(v.hz),name:v.name,boot:v.boot,cal:v.cal,file:v.file};
 });
 check(cases.length===38&&new Set(cases.map(v=>`${v.hz}:${v.name}`)).size===38,
  'FIXTURE_COVERAGE_CHANGED');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
  '-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),
  'PROBE_SELFTEST_FAILED');
 let allowed=0,denied=0;const compilerClasses=[];
 for(const [i,p] of profiles.entries()){
  const elf=path.resolve(process.argv[i+2]);
  const bin=path.join(temp,`${p.name}.bin`);
  run(copyExe,['-O','binary','-j','.text','-j','.data',elf,bin]);
  const digest=sha256(bin);
  check(fs.statSync(bin).size===p.size&&
   (digest===p.official||digest===p.secondary),
   `UNRECOGNIZED_AVR_FLASH ${p.name} ${digest}`);
  const compiler=digest===p.official?'OFFICIAL_PINNED':'SECONDARY_GCC73';
  compilerClasses.push(compiler);
  const nm=run(nmExe,['-S','--defined-only',elf]);
  const menu=nm.split(/\r?\n/).find(s=>/\s+menu$/.test(s));
  check(menu&&parseInt(menu.trim().split(/\s+/)[1],16)===240,
   `MENU_ABI_CHANGED ${p.name}`);
  let n=0;
  for(const row of cases.filter(v=>v.hz===p.hz)){
   const out=path.join(temp,`after-${p.name}-${row.name}.eep`);
   const args=[bin,String(p.hz),'35000000',
    ...[13,16,18,19,24].map(num=>address(nm,`__vector_${num}`)),
    address(nm,'__brkval'),address(nm,'__heap_start'),
    '--soft25-remote',address(nm,'lcd_init_ok'),row.file,
    address(nm,'menu'),address(nm,'in_menu'),address(nm,'in_action'),
    address(nm,'migrationBoot'),out];
   const log=run(probe,args,{
    PERPOMPA_SOFT24_RNG_ADDR:address(nm,'rng_running'),
    PERPOMPA_SOFT24_USB_ADDR:address(nm,'usb_start'),
    PERPOMPA_SOFT24_REMOTE_ADDR:address(nm,'remote_armed'),
    PERPOMPA_SOFT25_STARTED_ADDR:address(nm,'remote_started'),
    PERPOMPA_SOFT25_STABLE_ADDR:address(nm,'remote_stable_state')
   });
   const v=metrics(log,'SOFT25_REMOTE_RESULT');
   const hwAllowed=row.boot==='0'&&!row.name.startsWith('virgin_');
   check(v.ready==='1'&&v.boot===row.boot&&v.cal===row.cal&&
    v.checks==='8'&&v.events==='7'&&v.eeprom_changed==='0'&&
    v.step_high==='0'&&v.usb==='0'&&Number(v.timer1)>10&&
    fs.readFileSync(out).equals(fs.readFileSync(row.file)),
    `AVR_REMOTE_BOOT_OR_EEPROM_MISMATCH ${p.name} ${row.name} ${JSON.stringify(v)}`);
   try{checkTimeline(row,v,hwAllowed);}catch(e){
    throw Error(`AVR_REMOTE_SEQUENCE_FAIL ${p.name} ${e.message} ${JSON.stringify(v)}`);
   }
   if(hwAllowed)allowed++;else denied++;
   n++;
   console.log(`SOFT25_${p.name}_${row.name}=AVR_SIM_PASS `+
    `BOOT=${v.boot} HW=${hwAllowed?'PERMIT':'INHIBIT'} `+
    'BOOT_LOW_NO_START=1 BOUNCE_NO_ARM=1 HIGH_LOW_START_STOP=CHECKED');
  }
  check(n===19,`PROFILE_COVERAGE ${p.name} ${n}`);
  console.log(`SOFT25_${p.name}=${n}/19 AVR_SIM_PASS FLASH=${digest} `+
   `COMPILER_CLASS=${compiler}`);
 }
 check(allowed===24&&denied===14&&compilerClasses[0]===compilerClasses[1],
  `REMOTE_PERMIT_DENIAL_COVERAGE ${allowed}/${denied}`);
 console.log(`SOFT25_D5_LOW_GLITCH_HIGH_LOW_START_STOP=38/38 AVR_SIM_PASS `+
  `MOTOR_PERMITTED=24 MOTOR_INHIBITED=14 COMPILER_CLASS=${compilerClasses[0]}`);
 console.log('SOFT25_GPIO_EEPROM_SIM_ONLY; REAL_REMOTE_WAVEFORM=NOT_RUN; ' +
  'REAL_EEPE_BUSY=NOT_RUN; POWER_CUT=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error(`SOFT25_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}
