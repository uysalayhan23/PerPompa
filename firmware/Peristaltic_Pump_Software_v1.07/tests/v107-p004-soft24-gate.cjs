#!/usr/bin/env node
'use strict';
// SOFT-24: independent 8/16MHz AVR reboot from source-generated, synthetically
// interrupted EEPROM images. No physical EEPROM timing or brownout claim.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const sourceSha='672d765a13068990efdd24f160602e41d6deea8f';
const frozenSha='957f963c1d4f59a04f18a896e9f6c92890061a49';
const simSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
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
function check(value,reason){if(!value)throw Error(reason);}
function blob(file){const b=fs.readFileSync(file);
 return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function sha256(file){return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
function run(exe,args,env={}){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,maxBuffer:12*1024*1024,
  env:{...process.env,...env}});
 check(!r.error&&r.status===0,
  `EXECUTION_FAILED ${path.basename(exe)} ${r.status} ${r.error||''} `+
  `${String(r.stderr||'').slice(-750)} ${String(r.stdout||'').slice(-750)}`);
 return r.stdout;
}
function address(nm,name){
 const match=nm.split(/\r?\n/).find(line=>line.trim().endsWith(` ${name}`));
 check(match,`SYMBOL_MISSING ${name}`);
 return `0x${(parseInt(match.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
function metrics(log,prefix){
 const line=log.split(/\r?\n/).find(s=>s.startsWith(prefix+' '));
 check(line,`METRIC_MISSING ${prefix}`);
 return Object.fromEntries(line.slice(prefix.length+1).trim().split(' ').map(s=>s.split('=')));
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node gate current16.elf current8.elf');
 check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===sourceSha,
  'ACTIVE_SOURCE_SHA_CHANGED');
 check(blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSha,
  'FROZEN_SOURCE_SHA_CHANGED');
 const ino=fs.readFileSync(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'),'utf8');
 check(ino.includes('migrationBoot=migrationGate.boot(storedValues)')&&
  ino.includes('return migrationBoot==p004_migration_candidate::kNewReady && hwSetup.permit(path,false);'),
  'MIGRATION_BOOT_MOTOR_GATE_UNWIRED');
 for(const[file,sha]of Object.entries(headers))check(
  blob(path.join(active,file))===sha&&blob(path.join(frozen,file))===sha,
  `LOCKED_HEADER_CHANGED ${file}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,
  'SIMAVR_COMMIT_UNPINNED');
 const machine=run('gcc',['-dumpmachine']).trim();
 const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIB_MISSING');
 const nmExe=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copyExe=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft24-'));
 const maker=path.join(temp,'maker');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror',
  '-I',active,path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const text=run(maker,[temp]);
 check(text.includes('SOFT24_SOURCE_FIXTURES=38/38 MODEL_PASS'),
  'SOURCE_FIXTURE_MATRIX_CHANGED');
 const cases=text.split(/\r?\n/).filter(s=>s.startsWith('SOFT24_FIXTURE ')).map(line=>{
  const m=metrics(line,'SOFT24_FIXTURE');
  check(/^\d+$/.test(m.hz)&&/^\w+$/.test(m.name)&&/^[012]$/.test(m.boot)&&
    /^\d+$/.test(m.cal)&&m.file.startsWith(temp+path.sep)&&
    fs.statSync(m.file).size===1024,'FIXTURE_FORMAT_OR_LOCATION');
  return {hz:Number(m.hz),name:m.name,boot:m.boot,cal:m.cal,file:m.file};
 });
 check(cases.length===38&&new Set(cases.map(c=>`${c.hz}:${c.name}`)).size===38,
  'FIXTURE_COVERAGE_CHANGED');
 const probe=path.join(temp,'probe');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
  '-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),
  'AVR_PROBE_SELF_TEST_FAIL');
 let accepted=0,locked=0,review=0;const compilerClasses=[];
 for(const[i,p]of profiles.entries()){
  const elf=path.resolve(process.argv[i+2]);
  const bin=path.join(temp,`${p.name}.bin`);
  run(copyExe,['-O','binary','-j','.text','-j','.data',elf,bin]);
  const digest=sha256(bin);
  check(fs.statSync(bin).size===p.size&&
    (digest===p.official||digest===p.secondary),
    `AVR_FLASH_SOURCE_IMAGE_UNRECOGNIZED ${p.name} ${digest}`);
  const compilerClass=digest===p.official?'OFFICIAL_PINNED':'SECONDARY_GCC73';
  compilerClasses.push(compilerClass);
  const nm=run(nmExe,['-S','--defined-only',elf]);
  const menu=nm.split(/\r?\n/).find(s=>/\s+menu$/.test(s));
  check(menu&&parseInt(menu.trim().split(/\s+/)[1],16)===240,
    `AVR_MENU_ABI_CHANGED ${p.name}`);
  const vector=[13,16,18,19,24].map(n=>address(nm,`__vector_${n}`));
  let n=0;
  for(const row of cases.filter(c=>c.hz===p.hz)){
    const outFile=path.join(temp,`after-${p.name}-${row.name}.eep`);
    const args=[bin,String(p.hz),'35000000',...vector,
      address(nm,'__brkval'),address(nm,'__heap_start'),
      '--soft24-reboot',address(nm,'lcd_init_ok'),row.file,
      address(nm,'menu'),address(nm,'in_menu'),address(nm,'in_action'),
      address(nm,'migrationBoot'),outFile];
    const log=run(probe,args,{
      PERPOMPA_SOFT24_RNG_ADDR:address(nm,'rng_running'),
      PERPOMPA_SOFT24_USB_ADDR:address(nm,'usb_start'),
      PERPOMPA_SOFT24_REMOTE_ADDR:address(nm,'remote_armed')
    });
    const v=metrics(log,'SOFT24_REBOOT_RESULT');
    check(v.ready==='1'&&v.boot===row.boot&&v.cal===row.cal&&
      v.steps==='0'&&v.rng==='0'&&v.usb==='0'&&v.action==='0'&&
      v.remote_armed==='1'&&
      v.step_high==='0'&&v.eeprom_changed==='0'&&
      Number(v.timer1)>10&&
      fs.readFileSync(outFile).equals(fs.readFileSync(row.file)),
      `AVR_REBOOT_SAFETY_FAIL ${p.name} ${row.name} `+
      JSON.stringify({expected:{boot:row.boot,cal:row.cal},observed:v}));
    if(v.boot==='0')accepted++;else if(v.boot==='2')locked++;else review++;
    n++;
    console.log(`SOFT24_${p.name}_${row.name}=AVR_SIM_PASS BOOT=${v.boot} CAL=${v.cal} `+
      'AUTO_START=0 EEPROM_UNCHANGED=1');
  }
  check(n===19,`AVR_PROFILE_FIXTURE_COUNT ${p.name}`);
  console.log(`SOFT24_${p.name}_REBOOT=${n}/19 AVR_SIM_PASS FLASH=${digest} `+
    `COMPILER_CLASS=${compilerClass}`);
 }
 check(accepted+locked+review===38&&locked>0&&review>0&&accepted>0,
  'BOOT_RESULT_CATEGORIES_MISSING');
 check(compilerClasses[0]===compilerClasses[1],
  'MIXED_COMPILER_CLASS_NOT_ACCEPTED');
 console.log(`SOFT24_SOURCE_GENERATED_BOOT=38/38 AVR_SIM_PASS `+
  `NEW_READY=${accepted} LOCKED=${locked} LEGACY_REVIEW=${review}; `+
  `COMPILER_CLASS=${compilerClasses[0]} `+
  'NO_AUTO_START=38/38 EEPROM_UNCHANGED=38/38');
 console.log('SOFT24_SYNTHETIC_REBOOT_ONLY; ' +
  'REAL_EEPE_BUSY_NOT_MODELED; POWER_CUT=NOT_RUN; BROWNOUT=NOT_RUN; ' +
  'PHYSICAL_NOT_RUN; ALL_PATHS_ISR_STACK=REVIEW; RELEASE_BLOCKED');
}catch(e){
 console.error(`SOFT24_GATE=FAIL ${e.message}`);process.exitCode=2;
}finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}
