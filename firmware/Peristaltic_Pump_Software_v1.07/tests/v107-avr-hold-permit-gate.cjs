#!/usr/bin/env node
'use strict';
// SOFT-12 QA: Remote Hold latch after auto Dose and a later HW inhibit.
// Real 8/16 MHz AVR instructions + synthetic GPIO/EEPROM model; NO physical proof.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const activeSource='42ee8972a71a08c810d5e67ef7ab039053ba32a6';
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
  {tag:'16MHz',clock:16000000,flash:26992,sha:'6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f'},
  {tag:'8MHz',clock:8000000,flash:26988,sha:'e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c'}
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
  // Shared earlier probe protocol, with additive SOFT-12 fields.
  const line=output.split(/\r?\n/).find(s=>s.startsWith('SOFT10_RESULT '));
  check(line,'MISSING_PROBE_RESULT');
  const data=Object.fromEntries(line.slice(14).split(' ').map(s=>s.split('=')));
  const get=k=>{check(data[k]!==undefined,`MISSING ${k}`);return data[k];};
  const number=k=>{const val=get(k);check(/^\d+$/.test(val),`BAD_NUMBER ${k}`);return Number(val);};
  return {get,number};
}
let tmp;
try {
  check(process.argv.length===4,'USAGE: node v107-avr-hold-permit-gate.cjs current16.elf current8.elf');
  check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===activeSource&&
    blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSource,
    'ACTIVE_OR_FROZEN_SOURCE_CHANGED');
  for(const [file,sha] of Object.entries(headers))
    check(blob(path.join(active,file))===sha&&blob(path.join(frozen,file))===sha,
      `HEADER_BLOB_CHANGED ${file}`);
  console.log(`SOFT12_SOURCE=PASS ACTIVE=${activeSource} FROZEN=${frozenSource}`);
  const sim=process.env.PERPOMPA_SIMAVR_DIR;
  check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simavrSha,'SIMAVR_SHA_NOT_PINNED');
  const cc=process.env.PERPOMPA_HOST_CC||'gcc';
  const cxx=process.env.PERPOMPA_HOST_CXX||'g++';
  const nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
  const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  const machine=run(cc,['-dumpmachine']).trim();
  const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
  check(fs.statSync(lib).size>100000,'SIMAVR_LIB_NOT_PRESENT');
  tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft12-'));
  const fix=path.join(tmp,'fixture'),probe=path.join(tmp,'probe');
  run(cxx,['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
    path.join(__dirname,'v107-avr-dose-fixture.cpp'),'-o',fix]);
  run(cc,['-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
    path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
  const fixtures=profiles.map(p=>({h:path.join(tmp,`${p.tag}-H.eep`),p:path.join(tmp,`${p.tag}-P.eep`)}));
  run(fix,fixtures.flatMap(f=>[f.h,f.p]));
  fixtures.flatMap(f=>[f.h,f.p]).forEach(file=>check(fs.statSync(file).size===1024,'FIXTURE_SIZE_CHANGED'));
  let good=0,denied=0;
  for(let i=0;i<profiles.length;i++) {
    const p=profiles[i],elf=path.resolve(process.argv[2+i]);
    check(hash(fs.readFileSync(elf))===p.sha,`ELF_SHA_MISMATCH ${p.tag}`);
    const image=path.join(tmp,`${p.tag}.bin`);
    run(objcopy,['-O','binary','-j','.text','-j','.data',elf,image]);
    check(fs.statSync(image).size===p.flash,'FLASH_SIZE_CHANGED');
    const symbols=run(nm,['--defined-only',elf]);
    for(const mode of ['dose_hold_fresh_release','dose_hold_inhibit']) {
      for(let phase=0;phase<5;phase++) {
        const args=[image,String(p.clock),fixtures[i].h,...[
          'lcd_init_ok','menu_number_1','in_action','remote_started','usb_start','rng_running'
        ].map(name=>`0x${symbol(symbols,name).toString(16)}`),mode,String(phase)];
        const r=result(run(probe,args));
        const m=r.get('events').match(/^(\d+)\/(\d+)$/);
        const inhibited=mode==='dose_hold_inhibit';
        check(r.get('mode')===mode&&r.number('phase')===phase&&m&&
          Number(m[1])===Number(m[2])&&r.number('lcd')===1&&r.number('menu')===0&&
          r.number('first_action_ms')>200&&r.number('first_action_ms')<300&&
          r.number('last_stop_ms')>r.number('first_action_ms')&&
          r.number('first_stop_remote_latched')===1&&r.number('first_stop_step_rises')===2&&
          r.number('step_rises')===(inhibited?2:4)&&
          r.number('step_rises_at_stop')===(inhibited?2:4)&&
          r.number('resumes')===1&&r.number('step_rises_at_resume')===2&&
          r.number('remote_started')===0&&r.number('action')===0&&
          r.number('usb_start')===0&&r.number('rng')===0&&
          r.number('rng_port')===0&&r.number('step_port')===0&&
          r.number('eeprom_changed')===(inhibited?1:0)&&
          r.number('inhibit_injected')===(inhibited?1:0)&&
          r.number('i2c_acks')>100,
          `HOLD_LATCH_OR_HW_INHIBIT_FAIL ${p.tag}_${mode}_${phase}`);
        if(inhibited)denied++;else good++;
      }
      console.log(`${p.tag}_${mode.toUpperCase()}=5/5 SIM_PASS`);
    }
  }
  console.log(`SOFT12_HOLD_LATCH_FRESH_START=${good}/${good} SIM_PASS; SOFT12_HW_INHIBIT_DENIES_STEP=${denied}/${denied} SIM_PASS`);
  console.log('HW_INHIBIT_EEPROM_MUTATION=QA_ONLY; REAL_EEPE=NOT_RUN; ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
} catch(e) {
  console.error(`SOFT12_HOLD_PERMIT_GATE=FAIL_OR_NOT_RUN ${e.message}`);process.exitCode=2;
} finally {if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
