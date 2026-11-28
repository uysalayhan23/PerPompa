#!/usr/bin/env node
'use strict';
// SOFT-10: source/ELF-pinned AVR STOP+encoder co-event regression.
// Real AVR instructions, synthetic EEPROM/HW profile and I2C/UART/GPIO model.
// Absolutely not a physical STOP-latency, brownout or product acceptance test.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const source='42ee8972a71a08c810d5e67ef7ab039053ba32a6';
const frozenSource='957f963c1d4f59a04f18a896e9f6c92890061a49';
const preFixSource='cd270a9d0652d272970cc9d5fa791946990a355f';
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
  {tag:'16MHz',clock:16000000,flash:26992,elf:'6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f',historical:'dad1aa54ef30b29d5347ac86a85a2957eeb05f418383d3e3c684ddaa39691905'},
  {tag:'8MHz',clock:8000000,flash:26988,elf:'e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c',historical:'6bf2f24f607c2218d74027568e5a704ddd2deef9363bf9923bce3d613d03bd09'}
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
  check(line,`SYMBOL_NOT_FOUND ${name}`);
  return Number.parseInt(line.trim().split(/\s+/)[0],16)&0xffff;
}
function fields(output){
  const line=output.split(/\r?\n/).find(s=>s.startsWith('SOFT10_RESULT '));
  check(line,'NO_SOFT10_RESULT');
  const m=Object.fromEntries(line.slice(14).split(' ').map(t=>t.split('=')));
  return k=>{check(m[k]!==undefined,`MISSING_FIELD ${k}`);return m[k];};
}
function num(r,k){const n=r(k);check(/^\d+$/.test(n),`INVALID_FIELD ${k}`);return Number(n);}
function args(image,profile,fixture,nmText,mode,phase){
  return [image,String(profile.clock),fixture,...[
    'lcd_init_ok','menu_number_1','in_action','remote_started','usb_start','rng_running'
  ].map(name=>`0x${symbol(nmText,name).toString(16)}`),mode,String(phase)];
}
let tmp;
try {
  check(process.argv.length===6,'USAGE: node v107-avr-stop-gate.cjs new16.elf new8.elf historical16.elf historical8.elf');
  check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===source &&
    blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSource,
  'SOURCE_OR_FROZEN_BLOB_MISMATCH');
  for(const [file,sha] of Object.entries(headers))
    check(blob(path.join(active,file))===sha && blob(path.join(frozen,file))===sha,
      `HEADER_BLOB_CHANGED ${file}`);
  console.log(`SOURCE_GATE=PASS ACTIVE_V107=${source} FROZEN_V106=${frozenSource} PRE_FIX_V107=${preFixSource}`);
  const sim=process.env.PERPOMPA_SIMAVR_DIR;
  check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simavrSha,
    'SIMAVR_SHA_NOT_PINNED_OR_NOT_RUN');
  const cc=process.env.PERPOMPA_HOST_CC||'gcc';
  const cxx=process.env.PERPOMPA_HOST_CXX||'g++';
  const nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
  const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  const machine=run(cc,['-dumpmachine']).trim();
  const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
  check(fs.statSync(lib).size>100000,'SIMAVR_LIB_NOT_PRESENT');
  tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft10-'));
  const fix=path.join(tmp,'fixture'),probe=path.join(tmp,'probe');
  run(cxx,['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
    path.join(__dirname,'v107-avr-stop-fixture.cpp'),'-o',fix]);
  run(cc,['-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
    path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
  const fixtures=profiles.map(p=>path.join(tmp,`${p.tag}.eep`));
  run(fix,fixtures);
  fixtures.forEach(p=>check(fs.statSync(p).size===1024,'FIXTURE_IMAGE_SIZE_CHANGED'));
  let pass=0,neg=0;
  for(let i=0;i<profiles.length;i++){
    const p=profiles[i],newElf=path.resolve(process.argv[2+i]),oldElf=path.resolve(process.argv[4+i]);
    check(hash(fs.readFileSync(newElf))===p.elf,`ACTIVE_ELF_SHA_MISMATCH ${p.tag}`);
    check(hash(fs.readFileSync(oldElf))===p.historical,`HISTORICAL_ELF_SHA_MISMATCH ${p.tag}`);
    const image=path.join(tmp,`${p.tag}.bin`),oldImage=path.join(tmp,`${p.tag}.historical.bin`);
    run(objcopy,['-O','binary','-j','.text','-j','.data',newElf,image]);
    run(objcopy,['-O','binary','-j','.text','-j','.data',oldElf,oldImage]);
    check(fs.statSync(image).size===p.flash,'FLASH_SIZE_CHANGED');
    const symbols=run(nm,['--defined-only',newElf]);
    const oldSymbols=run(nm,['--defined-only',oldElf]);
    for(const mode of ['local','remote_only','remote','usb','remote_fresh']) {
      for(let phase=0;phase<5;phase++) {
        const r=fields(run(probe,args(image,p,fixtures[i],symbols,mode,phase)));
        const fresh=mode==='remote_fresh';
        const eventMatch=r('events').match(/^(\d+)\/(\d+)$/);
        check(r('mode')===mode&&num(r,'phase')===phase&&
          eventMatch&&Number(eventMatch[1])===Number(eventMatch[2])&&Number(eventMatch[1])>0&&
          num(r,'lcd')===1&&num(r,'menu')===(mode==='usb'?9:0)&&
          num(r,'first_action_ms')>0&&num(r,'last_stop_ms')>num(r,'first_action_ms')&&
          num(r,'step_rises_at_stop')>0&&num(r,'eeprom_changed')===0&&
          num(r,'i2c_acks')>100&&num(r,'remote_started')===0&&num(r,'usb_start')===0,
          `ACTIVE_SCENARIO_INVALID ${p.tag}_${mode}_${phase}`);
        if(fresh)check(num(r,'action')===1&&num(r,'rng')===1&&num(r,'rng_port')===1&&
           num(r,'resumes')===1&&num(r,'resume_ms')>num(r,'last_stop_ms')+700&&
           num(r,'step_rises_at_resume')===num(r,'step_rises_at_stop')&&
           num(r,'step_rises')>num(r,'step_rises_at_stop'),
          `FRESH_LOCAL_START_BLOCKED_OR_PREMATURE ${p.tag}_${phase}`);
        else check(num(r,'action')===0&&num(r,'rng')===0&&num(r,'rng_port')===0&&
           num(r,'step_port')===0&&num(r,'resumes')===0&&
           num(r,'step_rises')===num(r,'step_rises_at_stop'),
          `STALE_CLICK_RESTART_NOT_PREVENTED ${p.tag}_${mode}_${phase}`);
        pass++;
      }
      console.log(`${p.tag}_${mode.toUpperCase()}=5/5 PASS`);
    }
    for(let phase=0;phase<5;phase++){
      const r=fields(run(probe,args(oldImage,p,fixtures[i],oldSymbols,'remote',phase)));
      check(num(r,'phase')===phase&&num(r,'last_stop_ms')>0&&
        num(r,'action')===1&&num(r,'remote_started')===0&&num(r,'rng')===1&&
        num(r,'resumes')===1&&num(r,'step_rises')>num(r,'step_rises_at_stop'),
        `HISTORICAL_RACE_NEGATIVE_NOT_REPRODUCED ${p.tag}_${phase}`);
      neg++;
    }
    console.log(`${p.tag}_HISTORICAL_PRE_FIX_RESTART=5/5 NEGATIVES_CAUGHT`);
  }
  console.log(`SOFT10_AVR_STOP_ENCODER_COOCCURRENCE=${pass}/${pass} PASS; HISTORIC_UNWANTED_RESTART=${neg}/${neg} CAUGHT`);
  console.log('SIM_ONLY; REAL_STOP_LATENCY=NOT_RUN; EEPROM_EEPE_TIMING=NOT_RUN; ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN; G01_G10=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
} catch(e) {
  console.error(`SOFT10_STOP_ENCODER_GATE=FAIL_OR_NOT_RUN ${e.message}`);process.exitCode=2;
} finally {if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
