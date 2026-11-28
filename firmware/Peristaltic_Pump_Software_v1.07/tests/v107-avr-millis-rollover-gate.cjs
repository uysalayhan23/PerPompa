#!/usr/bin/env node
'use strict';
// SOFT-13: real compiled AVR instructions at 8/16 MHz, with QA-only Timer0
// millis() SRAM warp near UINT32_MAX. Not a 49-day endurance/physical test.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const activeSource='42ee8972a71a08c810d5e67ef7ab039053ba32a6';
const historicalSource='cd270a9d0652d272970cc9d5fa791946990a355f';
const frozenSource='957f963c1d4f59a04f18a896e9f6c92890061a49';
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
  {tag:'16MHz',clock:16000000,flash:26992,
    elf:'6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f',
    historical:'dad1aa54ef30b29d5347ac86a85a2957eeb05f418383d3e3c684ddaa39691905'},
  {tag:'8MHz',clock:8000000,flash:26988,
    elf:'e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c',
    historical:'6bf2f24f607c2218d74027568e5a704ddd2deef9363bf9923bce3d613d03bd09'}
];
function check(ok,msg){if(!ok)throw Error(msg);}
function hash(bytes){return crypto.createHash('sha256').update(bytes).digest('hex');}
function blob(file){const b=fs.readFileSync(file);return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function run(binary,args){
  const r=cp.spawnSync(binary,args,{encoding:'utf8',timeout:180000,maxBuffer:5*1024*1024});
  check(!r.error&&r.status===0,`EXEC_FAIL ${binary} code=${r.status} ${r.error?.message||''} ${r.stderr||''} ${r.stdout||''}`);
  return r.stdout;
}
function symbol(nm,name){
  const line=nm.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
  check(line,`MISSING_SYMBOL ${name}`);
  return Number.parseInt(line.trim().split(/\s+/)[0],16)&0xffff;
}
function result(output){
  const line=output.split(/\r?\n/).find(s=>s.startsWith('SOFT10_RESULT '));
  check(line,'MISSING_PROBE_RESULT');
  const data=Object.fromEntries(line.slice(14).split(' ').map(s=>s.split('=')));
  const get=k=>{check(data[k]!==undefined,`MISSING_FIELD ${k}`);return data[k];};
  const number=k=>{const s=get(k);check(/^\d+$/.test(s),`BAD_NUMBER ${k}`);return Number(s);};
  return {get,number};
}
function probeArgs(image,profile,fixture,nmText,mode,phase,target){
  return [image,String(profile.clock),fixture,...[
    'lcd_init_ok','menu_number_1','in_action','remote_started','usb_start','rng_running'
  ].map(name=>`0x${symbol(nmText,name).toString(16)}`),mode,String(phase),
  `0x${symbol(nmText,'timer0_millis').toString(16)}`,String(target)];
}
const remoteModes=['remote','remote_only','remote_fresh'];
const doseModes=['dose_hold_stale','dose_remote_overlap','dose_hold_fresh',
  'dose_hold_reclose','dose_pulse_reclose'];
const remoteTargets=[1555,1575,1600,1625,1850];
const doseTargets=[225,235,245,900,1100];
let tmp;
try {
  check(process.argv.length===6,
    'USAGE: node v107-avr-millis-rollover-gate.cjs current16.elf current8.elf historic16.elf historic8.elf');
  check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===activeSource&&
    blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSource,
  'ACTIVE_OR_FROZEN_SOURCE_CHANGED');
  for(const [file,sha] of Object.entries(headers))
    check(blob(path.join(active,file))===sha&&blob(path.join(frozen,file))===sha,
      `HEADER_BLOB_CHANGED ${file}`);
  console.log(`SOFT13_SOURCE=PASS ACTIVE=${activeSource} HISTORIC=${historicalSource} FROZEN=${frozenSource}`);
  const sim=process.env.PERPOMPA_SIMAVR_DIR;
  check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simavrSha,'SIMAVR_SHA_MISMATCH');
  const cc=process.env.PERPOMPA_HOST_CC||'gcc';
  const cxx=process.env.PERPOMPA_HOST_CXX||'g++';
  const nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
  const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  const machine=run(cc,['-dumpmachine']).trim();
  const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
  check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
  tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft13-'));
  const pumpFixture=path.join(tmp,'pump-fixture'),doseFixture=path.join(tmp,'dose-fixture');
  const probe=path.join(tmp,'probe');
  run(cxx,['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
    path.join(__dirname,'v107-avr-stop-fixture.cpp'),'-o',pumpFixture]);
  run(cxx,['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
    path.join(__dirname,'v107-avr-dose-fixture.cpp'),'-o',doseFixture]);
  run(cc,['-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
    path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
  const eeprom=profiles.map(p=>({pump:path.join(tmp,`${p.tag}-pump.eep`),
    hold:path.join(tmp,`${p.tag}-hold.eep`),pulse:path.join(tmp,`${p.tag}-pulse.eep`)}));
  run(pumpFixture,eeprom.map(e=>e.pump));
  run(doseFixture,eeprom.flatMap(e=>[e.hold,e.pulse]));
  eeprom.flatMap(e=>Object.values(e)).forEach(f=>check(fs.statSync(f).size===1024,'EEPROM_FIXTURE_INVALID'));
  let positives=0,negatives=0;
  for(let i=0;i<profiles.length;i++) {
    const p=profiles[i],elf=path.resolve(process.argv[2+i]);
    const oldElf=path.resolve(process.argv[4+i]);
    check(hash(fs.readFileSync(elf))===p.elf,`ACTIVE_ELF_SHA_MISMATCH ${p.tag}`);
    check(hash(fs.readFileSync(oldElf))===p.historical,`HISTORIC_ELF_SHA_MISMATCH ${p.tag}`);
    const image=path.join(tmp,`${p.tag}.bin`),oldImage=path.join(tmp,`${p.tag}-old.bin`);
    run(objcopy,['-O','binary','-j','.text','-j','.data',elf,image]);
    run(objcopy,['-O','binary','-j','.text','-j','.data',oldElf,oldImage]);
    check(fs.statSync(image).size===p.flash,'FLASH_SIZE_CHANGED');
    const syms=run(nm,['--defined-only',elf]);
    const oldSyms=run(nm,['--defined-only',oldElf]);
    for(const mode of [...remoteModes,...doseModes]) {
      const dose=mode.startsWith('dose_');
      const targets=dose?doseTargets:remoteTargets;
      for(let phase=0;phase<targets.length;phase++) {
        const target=targets[phase];
        const fixture=dose?(mode==='dose_pulse_reclose'?eeprom[i].pulse:eeprom[i].hold):eeprom[i].pump;
        const r=result(run(probe,probeArgs(image,p,fixture,syms,mode,phase,target)));
        const events=r.get('events').match(/^(\d+)\/(\d+)$/);
        const newStart=mode==='remote_fresh'||mode==='dose_hold_fresh'||
          mode==='dose_hold_reclose'||mode==='dose_pulse_reclose';
        const expectedSteps=dose?(newStart?4:2):null;
        check(r.get('mode')===mode&&r.number('phase')===phase&&events&&
          Number(events[1])===Number(events[2])&&r.number('lcd')===1&&
          r.number('menu')===0&&r.number('first_action_ms')>200&&
          r.number('last_stop_ms')>r.number('first_action_ms')&&
          r.number('action')===(mode==='remote_fresh'?1:0)&&
          r.number('usb_start')===0&&
          r.number('rng')===(mode==='remote_fresh'?1:0)&&
          r.number('rng_port')===(mode==='remote_fresh'?1:0)&&
          r.number('eeprom_changed')===0&&r.number('i2c_acks')>100&&
          r.number('rollover_injected')===1&&
          Math.abs(r.number('rollover_observed_ms')-target)<=5&&
          r.number('millis_initial')>4294900000&&
          r.number('millis_final')<3000&&
          r.number('resumes')===(newStart?1:0)&&
          (dose?r.number('step_rises')===expectedSteps&&
            r.number('step_rises_at_stop')===expectedSteps&&
            r.number('step_port')===0&&
            r.number('remote_started')===(mode==='dose_remote_overlap'?0:1):
            (mode==='remote_fresh'?r.number('step_rises')>r.number('step_rises_at_stop'):
              r.number('step_rises')===r.number('step_rises_at_stop'))&&
            r.number('remote_started')===0),
          `ROLLOVER_SAFETY_INVARIANT_FAIL ${p.tag}_${mode}_${phase}_${target} ${r.get('events')} `+
          `roll=${r.number('rollover_observed_ms')} action=${r.number('action')} `+
          `rng=${r.number('rng')} steps=${r.number('step_rises')} resumes=${r.number('resumes')}`);
        if(newStart) {
          const fresh=mode==='remote_fresh';
          check((fresh?r.number('resume_ms')>r.number('last_stop_ms')+500&&
            r.number('step_rises_at_resume')===r.number('step_rises_at_stop'):
            r.number('resume_ms')>r.number('first_action_ms')+300&&
            r.number('last_stop_ms')>r.number('resume_ms')&&
            r.number('step_rises_at_resume')===2),
          `FRESH_START_OBSERVATION_MISSING ${p.tag}_${mode}_${phase}`);
        } else check(r.number('resume_ms')===0,
          `STALE_CLICK_RESTART ${p.tag}_${mode}_${phase}`);
        positives++;
      }
      console.log(`${p.tag}_${mode.toUpperCase()}_ROLLOVER=5/5 SIM_PASS`);
    }
    for(const mode of ['remote','dose_hold_stale']) {
      for(let phase=0;phase<5;phase++) {
        const target=mode==='remote'?remoteTargets[phase]:doseTargets[phase];
        const fixture=mode==='remote'?eeprom[i].pump:eeprom[i].hold;
        const r=result(run(probe,probeArgs(oldImage,p,fixture,oldSyms,mode,phase,target)));
        check(r.number('rollover_injected')===1&&
          Math.abs(r.number('rollover_observed_ms')-target)<=5&&
          r.number('resumes')===1&&r.number('step_rises')>r.number('step_rises_at_resume')&&
          (mode==='remote'?r.number('action')===1&&r.number('rng')===1:
            r.number('action')===0&&r.number('rng')===0&&r.number('step_rises')===4),
          `HISTORIC_STALE_RESTART_NOT_CAUGHT ${p.tag}_${mode}_${phase}_${target}`);
        negatives++;
      }
    }
    console.log(`${p.tag}_HISTORIC_STALE_CLICK_ROLLOVER_NEGATIVES=10/10 CAUGHT`);
  }
  console.log(`SOFT13_MILLIS_ROLLOVER=${positives}/${positives} SIM_PASS; `+
    `HISTORIC_UNWANTED_RESTART=${negatives}/${negatives} NEGATIVES_CAUGHT`);
  console.log('VIRTUAL_COUNTER_WARP=QA_ONLY; REAL_49_DAY_UPTIME=NOT_RUN; REAL_EEPE=NOT_RUN; '+
    'ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN; G01_G10=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
} catch(e) {
  console.error(`SOFT13_MILLIS_ROLLOVER_GATE=FAIL_OR_NOT_RUN ${e.message}`);
  process.exitCode=2;
} finally {if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
