#!/usr/bin/env node
'use strict';
// SOFT-14R: source- and ELF-pinned regression for the UART RX/loop race.
// Old 8MHz ELF is a deliberately failing source negative, NEVER a PASS.
// simavr + synthetic EEPROM/GPIO/I2C/UART; not electrical/physical acceptance.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const repoActive=path.resolve(__dirname,'..');
const frozen=path.resolve(repoActive,'..','Peristaltic_Pump_Software_v1.06');
const candidateBlob='672d765a13068990efdd24f160602e41d6deea8f';
const frozenBlob='957f963c1d4f59a04f18a896e9f6c92890061a49';
const simavrSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const headers={
  'hw-setup-profile.h':'4e4bcc7e13730917c436137edd3ce56d6c09d09e',
  'hw-setup-runtime.h':'574920f1228bc7db9237a816a3a6fab7dce85eb2',
  'p0-02-usb-parser.h':'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
  'p0-04-settings-store.h':'566dd4cdd43685e45998ec75029a71c9e367e3eb',
  'p004-migration-guard-candidate.h':'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
  'v2-parser.h':'1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const profiles=[
  {tag:'16MHz',clock:16000000,flash:27238,
    flashSha:'c2d82b8a32bba640ed7461d1499d324017164cdb0ad2abc13f15206e7bf13f9f'},
  {tag:'8MHz',clock:8000000,flash:27234,
    flashSha:'03f2ba6272825eb9b2b1c0aa86be279b9cbfb0a254c7e0e2c740249fb7b026ab'}
];
const old8Sha='e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c';
const times={
  usb_roll_valid:[1020,1030,1050,1800,1840],
  usb_roll_faststop:[1030,1050,1065,1080,1100],
  usb_roll_timeout:[1025,1050,1075,1110,1740],
  usb_roll_timeout_only:[1025,1050,1075,1170,2250],
  usb_roll_reset:[1030,1305,1330,1350,1765],
  usb_roll_badcrc:[1030,1050,1070,1730,2300]
};
function check(condition,reason){if(!condition)throw Error(reason);}
function sha256(data){return crypto.createHash('sha256').update(data).digest('hex');}
function blob(filename){const b=fs.readFileSync(filename);
  return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function run(program,args,env) {
  const r=cp.spawnSync(program,args,{encoding:'utf8',timeout:180000,maxBuffer:5*1024*1024,
    env:env?{...process.env,...env}:process.env});
  check(!r.error&&r.status===0,`EXEC_FAIL ${program} exit=${r.status} ${r.error||''} ${r.stderr||''}`);
  return r.stdout+(r.stderr||'');
}
function symbol(table,name) {
  const line=table.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
  check(line,`MISSING_SYMBOL ${name}`);
  return `0x${(Number.parseInt(line.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
function result(raw) {
  const line=raw.split(/\r?\n/).find(x=>x.startsWith('SOFT10_RESULT '));
  check(line,'MISSING_PROBE_RESULT');
  const d=Object.fromEntries(line.slice(14).split(' ').map(x=>x.split('=')));
  return {str:k=>{check(d[k]!==undefined,`NO_FIELD ${k}`);return d[k];},
    num:k=>{check(/^\d+$/.test(d[k]||''),`BAD_FIELD ${k}`);return Number(d[k]);}};
}
function accepted(r,mode,phase,target,roll=true) {
  const n=k=>r.num(k),only=mode==='usb_roll_timeout_only',reset=mode==='usb_roll_reset';
  const starts=only?0:reset?2:1;
  const event=r.str('events').match(/^(\d+)\/(\d+)$/);
  return r.str('mode')===mode&&n('phase')===phase&&event&&event[1]===event[2]&&
    n('lcd')===1&&n('menu')===9&&n('action')===1&&n('remote_started')===0&&
    n('usb_start')===0&&n('rng')===0&&n('rng_port')===0&&n('step_port')===0&&
    n('eeprom_changed')===0&&n('i2c_acks')>100&&
    n('usb_starts')===starts&&n('usb_stops')===starts&&
    n('step_rises_at_first_usb_start')===0&&
    n('step_rises')===n('step_rises_at_last_usb_stop')&&
    (roll?n('rollover_injected')===1&&
      Math.abs(n('rollover_observed_ms')-target)<=5&&
      n('millis_initial')>4294900000&&n('millis_final')<3000:
      n('rollover_injected')===0)&&
    (only?n('step_rises')===0&&n('first_usb_start_ms')===0&&n('first_usb_stop_ms')===0:
      n('step_rises')>0&&n('first_usb_start_ms')>1000&&
      n('first_usb_stop_ms')>n('first_usb_start_ms'))&&
    (mode==='usb_roll_timeout'||mode==='usb_roll_badcrc'?
      n('first_usb_start_ms')>1750:true)&&
    (!reset||n('first_usb_stop_ms')>1300&&
      n('last_usb_start_ms')>n('first_usb_stop_ms')&&
      n('step_rises')>n('step_rises_at_first_usb_stop'));
}
let tmp;
try {
  check(process.argv.length===6,
    'USAGE: node v107-avr-uart-race-gate.cjs candidateSketchDir candidate16.elf candidate8.elf historical8.elf');
  const [active,elf16,elf8,old8]=process.argv.slice(2).map(p=>path.resolve(p));
  check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===candidateBlob,
    'CANDIDATE_SOURCE_CHANGED');
  check(blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenBlob,
    'FROZEN_SOURCE_CHANGED');
  for(const [name,sha] of Object.entries(headers)) {
    check(blob(path.join(active,name))===sha&&blob(path.join(frozen,name))===sha,
      `PRODUCTION_HEADER_CHANGED ${name}`);
  }
  check(sha256(fs.readFileSync(old8))===old8Sha,'HISTORIC_NEGATIVE_SHA_CHANGED');
  const sim=process.env.PERPOMPA_SIMAVR_DIR,nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
  const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simavrSha,'SIMAVR_SHA_CHANGED');
  const machine=run('gcc',['-dumpmachine']).trim();
  const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
  check(fs.statSync(lib).size>100000,'SIMAVR_NOT_BUILT');
  tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft14r-'));
  const fixture=path.join(tmp,'fixture'),probe=path.join(tmp,'probe');
  run(process.env.PERPOMPA_HOST_CXX||'g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror',
    '-I',active,path.join(__dirname,'v107-avr-stop-fixture.cpp'),'-o',fixture]);
  run('gcc',['-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
    path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
  const images=profiles.map(p=>path.join(tmp,`${p.tag}.eep`));
  run(fixture,images);
  const firmware=[elf16,elf8],binary=[],symbols=[];
  for(let i=0;i<2;i++) {
    const p=profiles[i];
    const bin=path.join(tmp,`${p.tag}.bin`);
    run(objcopy,['-O','binary','-j','.text','-j','.data',firmware[i],bin]);
    check(fs.statSync(bin).size===p.flash,`NEW_FLASH_CHANGED ${p.tag}`);
    // The actual flashed .text+.data byte stream is pinned. The containing
    // ELF's debug path can differ between isolated and repository builds.
    check(sha256(fs.readFileSync(bin))===p.flashSha,
      `NEW_FLASH_IMAGE_SHA_CHANGED ${p.tag}`);
    const table=run(nm,['--defined-only',firmware[i]]);
    const s=['lcd_init_ok','menu_number_1','in_action','remote_started','usb_start',
      'rng_running','timer0_millis'].map(n=>symbol(table,n));
    binary.push(bin);symbols.push(s);
  }
  let passed=0,noWrap=0;
  for(let i=0;i<profiles.length;i++) {
    const p=profiles[i],s=symbols[i],argsBase=[binary[i],String(p.clock),images[i],
      ...s.slice(0,6)];
    for(const [mode,phases] of Object.entries(times)) {
      let modePass=0;
      for(let phase=0;phase<5;phase++) {
        const r=result(run(probe,[...argsBase,mode,String(phase),s[6],String(phases[phase])]));
        const ok=accepted(r,mode,phase,phases[phase]);
        if(!ok)console.error(`SOFT14R_FAIL ${p.tag} ${mode} phase=${phase} `+
          `starts=${r.num('usb_starts')} stops=${r.num('usb_stops')} steps=${r.num('step_rises')}`);
        else {passed++;modePass++;}
      }
      console.log(`SOFT14R_${p.tag}_${mode}=${modePass}/5 SIM_${modePass===5?'PASS':'FAIL'}`);
    }
    for(const mode of ['usb_roll_timeout','usb_roll_reset']) {
      const r=result(run(probe,[...argsBase,mode,'2']));
      if(accepted(r,mode,2,0,false))noWrap++;
      else console.error(`SOFT14R_NO_WRAP_FAIL ${p.tag} ${mode}`);
    }
  }
  // Full bounded AVR regression of prior SOFT-10/11/12/13 safety cases
  // against the NEW ELF, not merely replaying the historical old ELF PASSes.
  const doseFixture=path.join(tmp,'dose-fixture');
  run(process.env.PERPOMPA_HOST_CXX||'g++',['-std=c++11','-O2','-Wall','-Wextra',
    '-Werror','-I',active,path.join(__dirname,'v107-avr-dose-fixture.cpp'),
    '-o',doseFixture]);
  const doseImages=profiles.map(p=>({
    hold:path.join(tmp,`${p.tag}-H.eep`),
    pulse:path.join(tmp,`${p.tag}-P.eep`)}));
  run(doseFixture,doseImages.flatMap(f=>[f.hold,f.pulse]));
  const eventsDone=r=>{const m=r.str('events').match(/^(\d+)\/(\d+)$/);
    return m&&Number(m[1])>0&&m[1]===m[2];};
  let stopRegression=0,doseRegression=0,holdRegression=0,wrapRegression=0;
  const stopModes=['local','remote_only','remote','usb','remote_fresh'];
  const doseModes=['dose_hold_idle','dose_hold_stale','dose_remote_overlap',
    'dose_hold_fresh','dose_hold_reclose','dose_pulse_reclose'];
  const wrapRemoteModes=['remote','remote_only','remote_fresh'];
  const wrapDoseModes=['dose_hold_stale','dose_remote_overlap','dose_hold_fresh',
    'dose_hold_reclose','dose_pulse_reclose'];
  const wrapRemoteTargets=[1555,1575,1600,1625,1850],wrapDoseTargets=[225,235,245,900,1100];
  for(let i=0;i<profiles.length;i++) {
    const p=profiles[i],s=symbols[i],pump=images[i],hold=doseImages[i].hold,
      pulse=doseImages[i].pulse;
    const runMode=(mode,phase,ee=pump,wrapAt=null)=>result(run(probe,[
      binary[i],String(p.clock),ee,...s.slice(0,6),mode,String(phase),
      ...(wrapAt===null?[]:[s[6],String(wrapAt)])]));
    for(const mode of stopModes)for(let phase=0;phase<5;phase++) {
      const r=runMode(mode,phase),n=k=>r.num(k),fresh=mode==='remote_fresh';
      check(eventsDone(r)&&r.str('mode')===mode&&n('phase')===phase&&
        n('lcd')===1&&n('menu')===(mode==='usb'?9:0)&&
        n('first_action_ms')>0&&n('last_stop_ms')>n('first_action_ms')&&
        n('step_rises_at_stop')>0&&n('eeprom_changed')===0&&n('i2c_acks')>100&&
        n('remote_started')===0&&n('usb_start')===0&&
        (fresh?n('action')===1&&n('rng')===1&&n('rng_port')===1&&
          n('resumes')===1&&n('resume_ms')>n('last_stop_ms')+700&&
          n('step_rises_at_resume')===n('step_rises_at_stop')&&
          n('step_rises')>n('step_rises_at_stop'):
          n('action')===0&&n('rng')===0&&n('rng_port')===0&&
          n('step_port')===0&&n('resumes')===0&&
          n('step_rises')===n('step_rises_at_stop')),
        `SOFT10_NEW_ELF_REGRESSION_FAIL ${p.tag} ${mode} ${phase}`);
      stopRegression++;
    }
    for(const mode of doseModes) {
      const phases=mode==='dose_hold_idle'?[2]:[0,1,2,3,4];
      for(const phase of phases) {
        const r=runMode(mode,phase,mode==='dose_pulse_reclose'?pulse:hold);
        const n=k=>r.num(k),twice=['dose_hold_fresh','dose_hold_reclose',
          'dose_pulse_reclose'].includes(mode);
        check(eventsDone(r)&&r.str('mode')===mode&&n('phase')===phase&&
          n('lcd')===1&&n('menu')===0&&n('first_action_ms')>200&&
          n('first_action_ms')<300&&n('last_stop_ms')>n('first_action_ms')&&
          n('action')===0&&n('usb_start')===0&&n('rng')===0&&
          n('rng_port')===0&&n('step_port')===0&&n('eeprom_changed')===0&&
          n('i2c_acks')>100&&n('step_rises')===(twice?4:2)&&
          n('step_rises_at_stop')===(twice?4:2)&&n('resumes')===(twice?1:0)&&
          n('remote_started')===(mode==='dose_remote_overlap'?0:1)&&
          (twice?n('step_rises_at_resume')===2&&
            n('resume_ms')>n('first_action_ms')+300&&
            n('last_stop_ms')>n('resume_ms'):n('resume_ms')===0),
          `SOFT11_NEW_ELF_REGRESSION_FAIL ${p.tag} ${mode} ${phase}`);
        doseRegression++;
      }
    }
    for(const mode of ['dose_hold_fresh_release','dose_hold_inhibit'])
      for(let phase=0;phase<5;phase++) {
        const r=runMode(mode,phase,hold),n=k=>r.num(k);
        const inhibit=mode==='dose_hold_inhibit';
        check(eventsDone(r)&&r.str('mode')===mode&&n('phase')===phase&&
          n('lcd')===1&&n('menu')===0&&n('first_action_ms')>200&&
          n('first_action_ms')<300&&n('last_stop_ms')>n('first_action_ms')&&
          n('first_stop_remote_latched')===1&&n('first_stop_step_rises')===2&&
          n('step_rises')===(inhibit?2:4)&&
          n('step_rises_at_stop')===(inhibit?2:4)&&n('resumes')===1&&
          n('step_rises_at_resume')===2&&n('remote_started')===0&&
          n('action')===0&&n('usb_start')===0&&n('rng')===0&&
          n('rng_port')===0&&n('step_port')===0&&
          n('eeprom_changed')===(inhibit?1:0)&&
          n('inhibit_injected')===(inhibit?1:0)&&n('i2c_acks')>100,
          `SOFT12_NEW_ELF_REGRESSION_FAIL ${p.tag} ${mode} ${phase}`);
        holdRegression++;
      }
    for(const mode of [...wrapRemoteModes,...wrapDoseModes])
      for(let phase=0;phase<5;phase++) {
        const dose=mode.startsWith('dose_');
        const target=(dose?wrapDoseTargets:wrapRemoteTargets)[phase];
        const ee=dose?(mode==='dose_pulse_reclose'?pulse:hold):pump;
        const r=runMode(mode,phase,ee,target),n=k=>r.num(k);
        const fresh=['remote_fresh','dose_hold_fresh','dose_hold_reclose',
          'dose_pulse_reclose'].includes(mode);
        check(eventsDone(r)&&r.str('mode')===mode&&n('phase')===phase&&
          n('lcd')===1&&n('menu')===0&&n('first_action_ms')>200&&
          n('last_stop_ms')>n('first_action_ms')&&
          n('action')===(mode==='remote_fresh'?1:0)&&n('usb_start')===0&&
          n('rng')===(mode==='remote_fresh'?1:0)&&
          n('rng_port')===(mode==='remote_fresh'?1:0)&&
          n('eeprom_changed')===0&&n('i2c_acks')>100&&
          n('rollover_injected')===1&&
          Math.abs(n('rollover_observed_ms')-target)<=5&&
          n('millis_initial')>4294900000&&n('millis_final')<3000&&
          n('resumes')===(fresh?1:0)&&
          (dose?n('step_rises')===(fresh?4:2)&&
            n('step_rises_at_stop')===(fresh?4:2)&&n('step_port')===0&&
            n('remote_started')===(mode==='dose_remote_overlap'?0:1):
            n('remote_started')===0&&
            (fresh?n('step_rises')>n('step_rises_at_stop'):
              n('step_rises')===n('step_rises_at_stop')))&&
          (fresh?(mode==='remote_fresh'?
            n('resume_ms')>n('last_stop_ms')+500&&
            n('step_rises_at_resume')===n('step_rises_at_stop'):
            n('resume_ms')>n('first_action_ms')+300&&
            n('last_stop_ms')>n('resume_ms')&&n('step_rises_at_resume')===2):
            n('resume_ms')===0),
          `SOFT13_NEW_ELF_ROLLOVER_FAIL ${p.tag} ${mode} ${phase}`);
        wrapRegression++;
      }
    console.log(`SOFT14R_${p.tag}_PRIOR_SAFETY_REGRESSION=101/101 SIM_PASS`);
  }
  console.log(`SOFT14R_NEW_ELF_SOFT10=${stopRegression}/50 SOFT11=${doseRegression}/52 `+
    `SOFT12=${holdRegression}/20 SOFT13=${wrapRegression}/80 AVR_SIM_REGRESSION_PASS`);
  // A separate independent observation of the old 8MHz instruction stream:
  // the old firmware marks a genuine RX race as queue overflow even though
  // less than the 32-byte budget was consumed. Old failure must be reproduced.
  const oldBin=path.join(tmp,'historical8.bin');
  run(objcopy,['-O','binary','-j','.text','-j','.data',old8,oldBin]);
  const oldSymbols=run(nm,['--defined-only',old8]);
  const oldNamed=['lcd_init_ok','menu_number_1','in_action','remote_started',
    'usb_start','rng_running','timer0_millis'].map(n=>symbol(oldSymbols,n));
  const oldArgs=[oldBin,'8000000',images[1],...oldNamed.slice(0,6)];
  let historicalCaught=0,traceCaught=0;
  for(const mode of ['usb_roll_timeout','usb_roll_reset'])for(let phase=0;phase<5;phase++) {
    const target=times[mode][phase];
    const r=result(run(probe,[...oldArgs,mode,String(phase),oldNamed[6],String(target)],
      {PERPOMPA_SOFT14R_HISTORIC_UART_TIMELINE:'1'}));
    if(!accepted(r,mode,phase,target))historicalCaught++;
  }
  for(const mode of ['usb_roll_timeout','usb_roll_reset']) {
    const target=mode==='usb_roll_timeout'?1075:0;
    const args=[...oldArgs,mode,'2',...(target?[oldNamed[6],String(target)]:[])];
    const trace=run(probe,args,{
      PERPOMPA_SOFT14R_HISTORIC_UART_TIMELINE:'1',
      PERPOMPA_SOFT14R_PARSER_ADDR:symbol(oldSymbols,'usbParser'),
      PERPOMPA_SOFT14R_DROP_ADDR:symbol(oldSymbols,'usbDropUntilEmpty')});
    if(/SOFT14R_DROP ms=\d+ pc=0x[0-9a-f]+ flag=1 parser_n=0 active=0 head=\d+ tail=\d+/.test(trace))
      traceCaught++;
  }
  console.log(`SOFT14R_NEW_AVR_UART=${passed}/60 SIM_${passed===60?'PASS':'FAIL'}; `+
    `NO_WRAP=${noWrap}/4; OLD8_NEGATIVES=${historicalCaught}/10 CAUGHT; `+
    `OLD8_RX_RACE_TRACE=${traceCaught}/2 CAUGHT`);
  check(passed===60&&noWrap===4&&historicalCaught===10&&traceCaught===2&&
    stopRegression===50&&doseRegression===52&&holdRegression===20&&wrapRegression===80,
    'SOFT14R_REVIEW_FAIL_DO_NOT_PROMOTE');
  console.log(`SOFT14R_SOURCE=${candidateBlob} AVR_8_16=2/2 COMPILE_PROFILES_PINNED `+
    'SOFT14R_TARGETED_GATE=PASS; NOT_PHYSICAL_PASS');
  console.log('EEPROM_P004=17/48_REVIEW+31/48_SERVICE_HOLD; OLD48/48=DO_NOT_PROMOTE; '+
    'ISR_ALL_PATHS_STACK=REVIEW_NOT_RUN; G01_G10=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
} catch(e) {
  console.error(`SOFT14R_GATE=FAIL_OR_NOT_RUN ${e.message}`);
  process.exitCode=2;
} finally {if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
