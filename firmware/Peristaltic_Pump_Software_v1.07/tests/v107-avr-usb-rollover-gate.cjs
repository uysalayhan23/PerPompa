#!/usr/bin/env node
'use strict';
// SOFT-14: source/ELF-pinned UART V2 wrap and STOP ordering, AVR 8/16 MHz.
// Synthetic GPIO/I2C/EEPROM/UART only; absolutely NO physical acceptance.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const source='42ee8972a71a08c810d5e67ef7ab039053ba32a6';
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
    sha:'6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f'},
  {tag:'8MHz',clock:8000000,flash:26988,
    sha:'e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c'}
];
const times={
  usb_roll_valid:[1020,1030,1050,1800,1840],
  usb_roll_faststop:[1030,1050,1065,1080,1100],
  usb_roll_timeout:[1025,1050,1075,1110,1740],
  usb_roll_timeout_only:[1025,1050,1075,1170,2250],
  usb_roll_reset:[1030,1305,1330,1350,1765],
  usb_roll_badcrc:[1030,1050,1070,1730,2300]
};
function check(ok,msg){if(!ok)throw Error(msg);}
function hash(bytes){return crypto.createHash('sha256').update(bytes).digest('hex');}
function blob(file){const b=fs.readFileSync(file);return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function run(command,args,expectFail=false){
  const r=cp.spawnSync(command,args,{encoding:'utf8',timeout:180000,maxBuffer:5*1024*1024});
  check(!r.error&&r.status===(expectFail?2:0),
    `EXEC_FAIL ${command} exit=${r.status} ${r.error?.message||''} ${r.stderr||''} ${r.stdout||''}`);
  return r.stdout+(r.stderr||'');
}
function symbol(nm,name){
  const line=nm.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
  check(line,`SYMBOL_MISSING ${name}`);
  return Number.parseInt(line.trim().split(/\s+/)[0],16)&0xffff;
}
function fields(output){
  const line=output.split(/\r?\n/).find(x=>x.startsWith('SOFT10_RESULT '));
  check(line,'NO_AVR_PROBE_RESULT');
  const d=Object.fromEntries(line.slice(14).split(' ').map(s=>s.split('=')));
  const get=k=>{check(d[k]!==undefined,`MISSING_FIELD ${k}`);return d[k];};
  const num=k=>{const s=get(k);check(/^\d+$/.test(s),`INVALID_FIELD ${k}`);return Number(s);};
  return {get,num};
}
let tmp;
try {
  check(process.argv.length===4,'USAGE: node v107-avr-usb-rollover-gate.cjs current16.elf current8.elf');
  check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===source&&
    blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSource,
    'ACTIVE_OR_FROZEN_FIRMWARE_CHANGED');
  for(const [name,sha] of Object.entries(headers))
    check(blob(path.join(active,name))===sha&&blob(path.join(frozen,name))===sha,
      `PARSER_OR_HW_HEADER_CHANGED ${name}`);
  console.log(`SOFT14_SOURCE=PASS ACTIVE=${source} FROZEN=${frozenSource}`);
  const sim=process.env.PERPOMPA_SIMAVR_DIR;
  check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simavrSha,'SIMAVR_SHA_CHANGED');
  const cc=process.env.PERPOMPA_HOST_CC||'gcc',cxx=process.env.PERPOMPA_HOST_CXX||'g++';
  const nm=process.env.PERPOMPA_AVR_NM||'avr-nm',objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  const machine=run(cc,['-dumpmachine']).trim();
  const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
  check(fs.statSync(lib).size>100000,'SIMAVR_LIB_NOT_BUILT');
  tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft14-'));
  const fix=path.join(tmp,'fixture'),probe=path.join(tmp,'probe');
  run(cxx,['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
    path.join(__dirname,'v107-avr-stop-fixture.cpp'),'-o',fix]);
  run(cc,['-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
    path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
  const fixtureFiles=profiles.map(p=>path.join(tmp,`${p.tag}.eep`));
  run(fix,fixtureFiles);
  fixtureFiles.forEach(f=>check(fs.statSync(f).size===1024,'EEPROM_FIXTURE_CHANGED'));

  // Strict uint32_t parser source, including wrap crossing, independent of
  // the native host ABI (unsigned long may be 64-bit on this host).
  const native=path.join(__dirname,'v107-usb-rollover-native.cpp');
  const parser=fs.readFileSync(path.join(active,'v2-parser.h'),'utf8');
  const adapter=fs.readFileSync(path.join(active,'p0-02-usb-parser.h'),'utf8');
  const mutations=[
    {name:'TIMEOUT_WRAP_GUARD_REMOVED',before:'if(active&&(uint32_t)(now-last)>=40)',
      after:'if(active&&now>=last&&(uint32_t)(now-last)>=40)'},
    {name:'TIMEOUT_40MS_BOUNDARY_OFF_BY_ONE',before:'if(active&&(uint32_t)(now-last)>=40)',
      after:'if(active&&(uint32_t)(now-last)>=41)'}
  ];
  let host=0,mutants=0;
  for(const p of profiles)for(const opt of ['O0','O2']) {
    const exe=path.join(tmp,`host-${p.tag}-${opt}`);
    run(cxx,['-std=c++11',`-${opt}`,'-Wall','-Wextra','-Werror',`-DF_CPU=${p.clock}UL`,
      '-I',active,native,'-o',exe]);
    check(run(exe,[]).includes('SOFT14_PARSER_32BIT_WRAP=30/30 HOST_PASS'),
      `HOST_WRAP_PASS_MISSING ${p.tag}_${opt}`);
    host+=30;
    for(const m of mutations) {
      const dir=path.join(tmp,`${p.tag}-${opt}-${m.name}`);fs.mkdirSync(dir);
      check(parser.split(m.before).length===2,`MUTATION_ANCHOR_CHANGED ${m.name}`);
      fs.writeFileSync(path.join(dir,'v2-parser.h'),parser.replace(m.before,m.after));
      fs.writeFileSync(path.join(dir,'p0-02-usb-parser.h'),adapter);
      const altered=path.join(dir,'altered');
      run(cxx,['-std=c++11',`-${opt}`,'-Wall','-Wextra','-Werror',`-DF_CPU=${p.clock}UL`,
        '-I',dir,native,'-o',altered]);
      check(run(altered,[],true).includes('SOFT14_NATIVE_FAIL'),
        `MUTANT_NOT_CAUGHT ${p.tag}_${opt}_${m.name}`);
      mutants++;
    }
  }
  console.log(`SOFT14_NATIVE_PARSER_UINT32=${host}/${host} HOST_PASS; TIMEOUT_MUTANTS=${mutants}/${mutants} CAUGHT`);

  let avr=0,baselinePassed=0;
  const avrFailures=[],baselineFailures=[];
  for(let i=0;i<profiles.length;i++) {
    const p=profiles[i],elf=path.resolve(process.argv[2+i]);
    check(hash(fs.readFileSync(elf))===p.sha,`ACTIVE_ELF_SHA_MISMATCH ${p.tag}`);
    const image=path.join(tmp,`${p.tag}.bin`);
    run(objcopy,['-O','binary','-j','.text','-j','.data',elf,image]);
    check(fs.statSync(image).size===p.flash,'FLASH_SIZE_CHANGED');
    const symbols=run(nm,['--defined-only',elf]);
    const named=['lcd_init_ok','menu_number_1','in_action','remote_started',
      'usb_start','rng_running','timer0_millis'].map(n=>`0x${symbol(symbols,n).toString(16)}`);
    for(const [mode,targets] of Object.entries(times)) {
      let perMode=0;
      for(let phase=0;phase<5;phase++) {
        const args=[image,String(p.clock),fixtureFiles[i],...named.slice(0,6),mode,
          String(phase),named[6],String(targets[phase])];
        const r=fields(run(probe,args));
        const m=r.get('events').match(/^(\d+)\/(\d+)$/);
        const only=mode==='usb_roll_timeout_only';
        const reset=mode==='usb_roll_reset';
        const expectedStarts=only?0:reset?2:1;
        const ok=r.get('mode')===mode&&r.num('phase')===phase&&m&&
          Number(m[1])===Number(m[2])&&r.num('lcd')===1&&
          r.num('menu')===9&&r.num('action')===1&&
          r.num('remote_started')===0&&r.num('usb_start')===0&&
          r.num('rng')===0&&r.num('rng_port')===0&&r.num('step_port')===0&&
          r.num('eeprom_changed')===0&&r.num('i2c_acks')>100&&
          r.num('rollover_injected')===1&&
          Math.abs(r.num('rollover_observed_ms')-targets[phase])<=5&&
          r.num('millis_initial')>4294900000&&r.num('millis_final')<3000&&
          r.num('usb_starts')===expectedStarts&&r.num('usb_stops')===expectedStarts&&
          r.num('step_rises_at_first_usb_start')===0&&
          r.num('step_rises')===r.num('step_rises_at_last_usb_stop')&&
          (only?r.num('step_rises')===0&&r.num('first_usb_start_ms')===0&&
            r.num('first_usb_stop_ms')===0:
            r.num('step_rises')>0&&r.num('first_usb_start_ms')>1000&&
            r.num('first_usb_stop_ms')>r.num('first_usb_start_ms'))&&
          (mode==='usb_roll_timeout'||mode==='usb_roll_badcrc'?
            r.num('first_usb_start_ms')>1750:true)&&
          (reset?r.num('first_usb_stop_ms')>1300&&
            r.num('last_usb_start_ms')>r.num('first_usb_stop_ms')&&
            r.num('step_rises')>r.num('step_rises_at_first_usb_stop'):true);
        if(ok){avr++;perMode++;}
        else {
          const detail=`${p.tag}_${mode}_${phase}_${targets[phase]}`+
            ` starts=${r.num('usb_starts')} stops=${r.num('usb_stops')}`+
            ` steps=${r.num('step_rises')} firstStart=${r.num('first_usb_start_ms')}`+
            ` firstStop=${r.num('first_usb_stop_ms')} wrap=${r.num('rollover_observed_ms')}`;
          console.error(`UART_WRAP_STOP_TIMEOUT_FAIL ${detail}`);
          avrFailures.push(detail);
        }
      }
      console.log(`${p.tag}_${mode.toUpperCase()}=${perMode}/5 AVR_SIM_${perMode===5?'PASS':'REVIEW_FAIL'}`);
    }
    // Control: discriminate a wrap-only issue from UART input-model/recovery
    // behavior that is already present without any millis() SRAM injection.
    for(const mode of ['usb_roll_timeout','usb_roll_reset']) {
      const noWarp=[image,String(p.clock),fixtureFiles[i],...named.slice(0,6),mode,'2'];
      const r=fields(run(probe,noWarp));
      const expect=mode==='usb_roll_reset'?2:1;
      const ok=r.num('rollover_injected')===0&&r.num('usb_starts')===expect&&
        r.num('usb_stops')===expect&&r.num('eeprom_changed')===0;
      if(ok)baselinePassed++;
      else {
        const msg=`NO_WRAP_CONTROL_FAIL ${p.tag}_${mode} starts=${r.num('usb_starts')}`+
          ` stops=${r.num('usb_stops')} expected=${expect}`;
        console.error(msg);baselineFailures.push(msg);
      }
    }
  }
  console.log(`SOFT14_UART_V2_32BIT_WRAP=${avr}/60 AVR_SIM_PASS; `+
    `NATIVE_UINT32=${host}/${host} HOST_PASS; MUTANTS=${mutants}/${mutants} CAUGHT`);
  console.log(`SOFT14_NO_WARP_RECOVERY_CONTROLS=${baselinePassed}/4 AVR_SIM_PASS`);
  if(avrFailures.length||baselineFailures.length) {
    console.error(`SOFT14_UART_AVR_REVIEW_FAIL=${avrFailures.length}/60; `+
      `NO_WRAP_REVIEW_FAIL=${baselineFailures.length}/4; `+
      'REAL_FIRMWARE_DEFECT_NOT_PROVEN; DO_NOT_PROMOTE; RELEASE_BLOCKED');
    process.exitCode=2;
  }
  console.log('REAL_UART_ELECTRICAL=NOT_RUN; EEPROM_EEPE=NOT_RUN; '+
    'ISR_ALL_PATHS_STACK=REVIEW/NOT_RUN; G01_G10=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
} catch(e) {
  console.error(`SOFT14_UART_ROLLOVER_GATE=FAIL_OR_NOT_RUN ${e.message}`);
  process.exitCode=2;
} finally {if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
