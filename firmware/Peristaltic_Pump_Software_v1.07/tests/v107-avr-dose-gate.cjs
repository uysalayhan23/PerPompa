#!/usr/bin/env node
'use strict';
// SOFT-11: SHA-locked, REAL AVR-instruction simulation of automatic Dose finish.
// Synthetic EEPROM/HW/LCD/contact model ONLY: never physical acceptance.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const source='42ee8972a71a08c810d5e67ef7ab039053ba32a6';
const frozenSource='957f963c1d4f59a04f18a896e9f6c92890061a49';
const historicalSource='cd270a9d0652d272970cc9d5fa791946990a355f';
const simavrSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const profiles=[
  {tag:'16MHz',clock:16000000,flash:26992,elf:'6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f',
    historical:'dad1aa54ef30b29d5347ac86a85a2957eeb05f418383d3e3c684ddaa39691905'},
  {tag:'8MHz',clock:8000000,flash:26988,elf:'e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c',
    historical:'6bf2f24f607c2218d74027568e5a704ddd2deef9363bf9923bce3d613d03bd09'}
];
const headers={
  'hw-setup-profile.h':'4e4bcc7e13730917c436137edd3ce56d6c09d09e',
  'hw-setup-runtime.h':'574920f1228bc7db9237a816a3a6fab7dce85eb2',
  'p0-02-usb-parser.h':'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
  'p0-04-settings-store.h':'566dd4cdd43685e45998ec75029a71c9e367e3eb',
  'p004-migration-guard-candidate.h':'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
  'v2-parser.h':'1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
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
  check(line,`SYMBOL_NOT_FOUND ${name}`);
  return Number.parseInt(line.trim().split(/\s+/)[0],16)&0xffff;
}
function result(output){
  // The shared SOFT-10 probe protocol is intentionally preserved.
  const line=output.split(/\r?\n/).find(s=>s.startsWith('SOFT10_RESULT '));
  check(line,'NO_PROBE_RESULT');
  const data=Object.fromEntries(line.slice(14).split(' ').map(t=>t.split('=')));
  const get=k=>{check(data[k]!==undefined,`MISSING_FIELD ${k}`);return data[k];};
  const number=k=>{const v=get(k);check(/^\d+$/.test(v),`BAD_NUMBER ${k}`);return Number(v);};
  return {get,number};
}
function probeArgs(image,p,fixture,nmText,mode,phase){
  return [image,String(p.clock),fixture,...[
    'lcd_init_ok','menu_number_1','in_action','remote_started','usb_start','rng_running'
  ].map(name=>`0x${symbol(nmText,name).toString(16)}`),mode,String(phase)];
}
let tmp;
try {
  check(process.argv.length===6,'USAGE: node v107-avr-dose-gate.cjs current16.elf current8.elf historic16.elf historic8.elf');
  check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===source&&
    blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSource,
    'ACTIVE_OR_FROZEN_SOURCE_MISMATCH');
  for(const [file,sha] of Object.entries(headers))
    check(blob(path.join(active,file))===sha&&blob(path.join(frozen,file))===sha,
      `HEADER_SOURCE_MISMATCH ${file}`);
  console.log(`SOFT11_SOURCE=PASS ACTIVE=${source} HISTORIC=${historicalSource} FROZEN=${frozenSource}`);
  const sim=process.env.PERPOMPA_SIMAVR_DIR;
  check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simavrSha,'SIMAVR_NOT_PINNED');
  const cc=process.env.PERPOMPA_HOST_CC||'gcc';
  const cxx=process.env.PERPOMPA_HOST_CXX||'g++';
  const nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
  const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  const machine=run(cc,['-dumpmachine']).trim();
  const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
  check(fs.statSync(lib).size>100000,'SIMAVR_LIB_NOT_BUILT');
  tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft11-'));
  const fixture=path.join(tmp,'fixture'),probe=path.join(tmp,'probe');
  run(cxx,['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
    path.join(__dirname,'v107-avr-dose-fixture.cpp'),'-o',fixture]);
  run(cc,['-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
    path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
  const eeprom=profiles.map(p=>({hold:path.join(tmp,`${p.tag}-H.eep`),pulse:path.join(tmp,`${p.tag}-P.eep`)}));
  run(fixture,eeprom.flatMap(x=>[x.hold,x.pulse]));
  eeprom.flatMap(x=>[x.hold,x.pulse]).forEach(file=>check(fs.statSync(file).size===1024,'INVALID_SYNTHETIC_EEPROM'));
  let passed=0,caught=0;
  for(let i=0;i<profiles.length;i++) {
    const p=profiles[i],elf=path.resolve(process.argv[2+i]);
    const historicElf=path.resolve(process.argv[4+i]);
    check(hash(fs.readFileSync(elf))===p.elf,`ACTIVE_ELF_MISMATCH ${p.tag}`);
    check(hash(fs.readFileSync(historicElf))===p.historical,`HISTORIC_ELF_MISMATCH ${p.tag}`);
    const image=path.join(tmp,`${p.tag}.bin`),oldImage=path.join(tmp,`${p.tag}-historic.bin`);
    run(objcopy,['-O','binary','-j','.text','-j','.data',elf,image]);
    run(objcopy,['-O','binary','-j','.text','-j','.data',historicElf,oldImage]);
    check(fs.statSync(image).size===p.flash,'FLASH_SIZE_CHANGED');
    const syms=run(nm,['--defined-only',elf]),oldSyms=run(nm,['--defined-only',historicElf]);
    const modes=['dose_hold_idle','dose_hold_stale','dose_remote_overlap',
                 'dose_hold_fresh','dose_hold_reclose','dose_pulse_reclose'];
    for(const mode of modes) {
      const phases=mode==='dose_hold_idle'?[2]:[0,1,2,3,4];
      for(const phase of phases) {
        const imageEeprom=mode==='dose_pulse_reclose'?eeprom[i].pulse:eeprom[i].hold;
        const r=result(run(probe,probeArgs(image,p,imageEeprom,syms,mode,phase)));
        const match=r.get('events').match(/^(\d+)\/(\d+)$/);
        const expectedTwice=mode==='dose_hold_fresh'||mode==='dose_hold_reclose'||mode==='dose_pulse_reclose';
        check(r.get('mode')===mode&&r.number('phase')===phase&&match&&
          Number(match[1])===Number(match[2])&&r.number('lcd')===1&&r.number('menu')===0&&
          r.number('first_action_ms')>200&&r.number('first_action_ms')<300&&
          r.number('last_stop_ms')>r.number('first_action_ms')&&
          r.number('action')===0&&r.number('usb_start')===0&&r.number('rng')===0&&
          r.number('rng_port')===0&&r.number('step_port')===0&&r.number('eeprom_changed')===0&&
          r.number('i2c_acks')>100&&r.number('step_rises')===(expectedTwice?4:2)&&
          r.number('step_rises_at_stop')===(expectedTwice?4:2)&&
          r.number('resumes')===(expectedTwice?1:0)&&
          r.number('remote_started')===(mode==='dose_remote_overlap'?0:1),
          `DOSE_FINISH_OR_RESTART_INVARIANT_FAIL ${p.tag}_${mode}_${phase}`);
        if(expectedTwice)check(r.number('step_rises_at_resume')===2&&
          r.number('resume_ms')>r.number('first_action_ms')+300&&
          r.number('last_stop_ms')>r.number('resume_ms'),
          `VALID_FRESH_START_NOT_DISTINCT ${p.tag}_${mode}_${phase}`);
        else check(r.number('resume_ms')===0,
          `UNAUTHORIZED_DOSE_RESTART ${p.tag}_${mode}_${phase}`);
        passed++;
      }
      console.log(`${p.tag}_${mode.toUpperCase()}=${phases.length}/${phases.length} SIM_PASS`);
    }
    for(const mode of ['dose_hold_stale','dose_remote_overlap']) {
      for(let phase=0;phase<5;phase++) {
        const r=result(run(probe,probeArgs(oldImage,p,eeprom[i].hold,oldSyms,mode,phase)));
        check(r.get('mode')===mode&&r.number('phase')===phase&&
          r.number('first_action_ms')>200&&r.number('first_action_ms')<300&&
          r.number('action')===0&&r.number('rng')===0&&r.number('step_rises')===4&&
          r.number('resumes')===1&&r.number('step_rises_at_resume')===2&&
          r.number('last_stop_ms')>600,
          `HISTORIC_UNEXPECTED_SECOND_DOSE_NOT_CAUGHT ${p.tag}_${mode}_${phase}`);
        caught++;
      }
    }
    console.log(`${p.tag}_HISTORICAL_STALE_SECOND_DOSE_NEGATIVES=10/10 CAUGHT`);
  }
  console.log(`SOFT11_AUTOMATIC_DOSE_COOCCURRENCE=${passed}/${passed} SIM_PASS; HISTORIC_UNWANTED_SECOND_DOSE=${caught}/${caught} NEGATIVES_CAUGHT`);
  console.log('REAL_EEPROM_EEPE=NOT_RUN; ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN; G01_G10=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
} catch(e) {
  console.error(`SOFT11_DOSE_GATE=FAIL_OR_NOT_RUN ${e.message}`);process.exitCode=2;
} finally {if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
