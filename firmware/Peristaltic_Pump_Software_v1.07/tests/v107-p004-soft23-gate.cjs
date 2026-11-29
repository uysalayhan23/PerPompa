#!/usr/bin/env node
'use strict';
// SOFT-23: independently check real AVR EEPROM opcode ordering against
// source-level conservative single-byte torn-write cuts. No physical claim.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const srcSha='672d765a13068990efdd24f160602e41d6deea8f';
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
  flash:'c2d82b8a32bba640ed7461d1499d324017164cdb0ad2abc13f15206e7bf13f9f'},
 {hz:8000000,name:'8MHz',size:27234,
  flash:'03f2ba6272825eb9b2b1c0aa86be279b9cbfb0a254c7e0e2c740249fb7b026ab'}
];
function check(ok,why){if(!ok)throw Error(why);}
function blob(file){const b=fs.readFileSync(file);
 return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function sha256(b){return crypto.createHash('sha256').update(b).digest('hex');}
function invoke(exe,args,env={},expectFail=false){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,
   maxBuffer:16*1024*1024,env:{...process.env,...env}});
 check(!r.error&&(expectFail?r.status!==0:r.status===0),
   `EXECUTION_${expectFail?'NEGATIVE_NOT_CAUGHT':'FAILED'} ${path.basename(exe)} ${r.status} `+
   `${r.error||''} ${String(r.stderr||'').slice(-750)} ${String(r.stdout||'').slice(-700)}`);
 return r;
}
function symbol(nm,name){const line=nm.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
 check(line,`SYMBOL_MISSING ${name}`);
 return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;}
function eepePc(asm){const lines=asm.split(/\r?\n/).filter(s=>/\bsbi\s+0x1f,\s*1\s*;/.test(s));
 check(lines.length===1,'EEPE_OPCODE_UNCLASSIFIED');
 const m=lines[0].match(/^\s*([0-9a-f]+):/i);check(m,'EEPE_PC_MISSING');
 return `0x${m[1]}`;}
function metric(log,prefix){const line=log.split(/\r?\n/).find(s=>s.startsWith(prefix+' '));
 check(line,`METRIC_MISSING ${prefix}`);
 return Object.fromEntries(line.slice(prefix.length+1).split(' ').map(s=>s.split('=')));
}
function oneReplace(input,oldText,newText,label){
 check(input.split(oldText).length===2,`MUTANT_PATTERN_NOT_UNIQUE ${label}`);
 return input.replace(oldText,newText);
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node gate current16.elf current8.elf');
 const activeIno=path.join(active,'Peristaltic_Pump_Software_v1.07.ino');
 check(blob(activeIno)===srcSha,
  'ACTIVE_SOURCE_CHANGED');
 const inoText=fs.readFileSync(activeIno,'utf8');
 check(inoText.includes('#include "p004-migration-guard-candidate.h"')&&
  inoText.includes('migrationGate.save(values,review)')&&
  inoText.includes('migrationGate.boot(nullptr)'),
  'MIGRATION_GUARD_IS_NOT_WIRED_INTO_ACTIVE_FIRMWARE');
 check(blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSha,
  'FROZEN_V106_CHANGED');
 for(const[file,sha]of Object.entries(headers))
  check(blob(path.join(active,file))===sha&&blob(path.join(frozen,file))===sha,
   `PROTECTED_HEADER_CHANGED ${file}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&invoke('git',['-C',sim,'rev-parse','HEAD']).stdout.trim()===simSha,
  'SIMAVR_COMMIT_CHANGED');
 const arch=invoke('gcc',['-dumpmachine']).stdout.trim();
 const lib=path.join(sim,'simavr',`obj-${arch}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
 const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copyTool=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 const dumpTool=process.env.PERPOMPA_AVR_OBJDUMP||'avr-objdump';
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft23-'));
 const sourceModel=path.join(temp,'source-model'),probe=path.join(temp,'avr-probe');
 const sourceFile=path.join(__dirname,'v107-p004-soft23-cut.cpp');
 const guardSrc=fs.readFileSync(path.join(active,'p004-migration-guard-candidate.h'),'utf8');
 const storeSrc=fs.readFileSync(path.join(active,'p0-04-settings-store.h'),'utf8');
 const compiler=['-std=c++11','-O2','-Wall','-Wextra','-Werror'];
 invoke('g++',[...compiler,'-I',active,sourceFile,'-o',sourceModel]);
 const model=invoke(sourceModel,[]).stdout;
 check(model.includes('SOFT23_SYNTHETIC_POWER_CUT=220160/220160 MODEL_PASS')&&
  model.split(/\r?\n/).filter(s=>s.startsWith('SOFT23_STAGE ')).length===6,
  'SOURCE_CUT_ORACLE_COUNTS_UNEXPECTED');
 const traceByHz=new Map();
 let all=0,stages=0;
 for(const line of model.split(/\r?\n/)){
  if(line.startsWith('SOFT23_SLOT_B_TRACE ')){
   const m=line.match(/^SOFT23_SLOT_B_TRACE hz=(\d+) bytes=(.+)$/);
   check(m,'SOURCE_TRACE_FORMAT');traceByHz.set(Number(m[1]),m[2]);
  }
  if(!line.startsWith('SOFT23_STAGE '))continue;
  const row=metric(line,'SOFT23_STAGE');
  const expected={FIRST_MIGRATION:[49,166600,62720],SAVE_TO_B:[31,105400,39680],
    OVERWRITE_A:[6,20400,7680]}[row.name];
  check(expected&&Number(row.eepe_ops)===expected[0]&&
    Number(row.duration_us)===expected[1]&&Number(row.cases)===expected[2],
    `SOURCE_MODEL_STAGE_CHANGED ${row.name}`);
  const sum=Number(row.old)+Number(row.new)+Number(row.locked)+Number(row.review);
  check(sum===Number(row.cases),`SOURCE_MODEL_UNCOUNTED_RESULT ${row.name}`);
  all+=Number(row.cases);stages++;
 }
 check(all===220160&&stages===6&&traceByHz.size===2,
  'SOURCE_MODEL_PHASE_COUNT_WRONG');
 check(model.split(/\r?\n/).filter(s=>
  /^SOFT23_WITNESS_FAIL_CLOSED hz=(16000000|8000000) asymmetric=3\/3 SOURCE_PASS$/.test(s)
 ).length===2,'ASYMMETRIC_WITNESS_ORACLE_MISSING');
 invoke('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
  '-I',path.join(sim,'simavr','sim'),path.join(__dirname,'v107-avr-stack-probe.c'),
  lib,'-lm','-o',probe]);
 check(invoke(probe,['--self-test']).stdout.includes('SP_SAMPLER_CLASSIFIER=PASS'),
  'SP_SAMPLER_SELF_TEST');
 const makeFixture=path.join(temp,'fixture');
 invoke('g++',[...compiler,'-I',active,
  path.join(__dirname,'v107-avr-soft20-fixture.cpp'),'-o',makeFixture]);
 const images=profiles.flatMap(p=>[
  path.join(temp,`${p.name}-start.eep`),path.join(temp,`${p.name}-expected.eep`)]);
 check(invoke(makeFixture,images).stdout.includes('SOFT20_ORACLE=2/2 PASS'),
  'EEPROM_FIXTURE_SOURCE_CHANGED');
 let avrPassed=0;const gaps=[];
 for(const[i,p]of profiles.entries()){
  const elf=path.resolve(process.argv[i+2]);
  const bin=path.join(temp,`${p.name}.bin`);
  invoke(copyTool,['-O','binary','-j','.text','-j','.data',elf,bin]);
  const bytes=fs.readFileSync(bin);
  check(bytes.length===p.size&&sha256(bytes)===p.flash,
   `AVR_FLASH_PROFILE_CHANGED ${p.name}`);
  const nm=invoke(nmTool,['--defined-only',elf]).stdout;
  const disasm=invoke(dumpTool,['-d',elf]).stdout;
  const env={PERPOMPA_SOFT23_EEPE_TRACE:'1',
   PERPOMPA_SOFT20_EEPE_PC:eepePc(disasm),
   PERPOMPA_SOFT20_USB_ADDR:symbol(nm,'usb_start'),
   PERPOMPA_SOFT20_RNG_ADDR:symbol(nm,'rng_running'),
   PERPOMPA_SOFT20_PHASE_US:'0'};
  const cmd=[bin,String(p.hz),String(p.hz===16000000?100000000:60000000),
   ...[13,16,18,19,24].map(n=>symbol(nm,`__vector_${n}`)),
   symbol(nm,'__brkval'),symbol(nm,'__heap_start'),'--soft20-stale',
   symbol(nm,'lcd_init_ok'),images[i*2],symbol(nm,'menu_number_1'),
   symbol(nm,'in_menu'),symbol(nm,'in_action'),symbol(nm,'remote_started'),
   path.join(temp,`${p.name}-after.eep`)];
  const out=invoke(probe,cmd,env).stdout;
  const trace=metric(out,'SOFT23_EEPE_TRACE');
  const state=metric(out,'SOFT20_STALE_RESULT');
  const actual=trace.bytes;
  check(Number(trace.count)===31&&actual===traceByHz.get(p.hz)&&
   Number(state.eepe_count)===31&&state.final_usb==='0'&&
   state.final_rng==='0'&&state.final_step==='0'&&
   fs.readFileSync(cmd[cmd.length-1]).equals(fs.readFileSync(images[i*2+1])),
   `SOURCE_VS_REAL_ELF_ADDRESS_DATA_ORACLE_MISMATCH ${p.name}`);
  const minUs=Number(trace.min_gap_cycles)*1e6/p.hz;
  const maxUs=Number(trace.max_gap_cycles)*1e6/p.hz;
  check(minUs>1&&maxUs<20&&maxUs<3400,
   `SIMAVR_EEPE_TIMING_NOT_CLASSIFIED ${p.name}`);
  gaps.push({name:p.name,minUs,maxUs});avrPassed++;
  console.log(`SOFT23_${p.name}_AVR_EEPE_ADDRESS_DATA=31/31 MATCH SOURCE; `+
   `SIMAVR_EEPE_GAP_US=${minUs.toFixed(2)}..${maxUs.toFixed(2)} `+
   'REAL_EEPE_BUSY=NOT_MODELED');
 }
 // Version-pinned included headers remain untouched. Mutants live only in a
 // temp include dir; historical "NOT IN FIRMWARE" guard comment is inaccurate.
 const mutants=[
  {name:'TARGET_CURRENT_SLOT',store:oneReplace(storeSrc,
   'const uint16_t target=state==kLoaded?(latestIndex==0?kSlotB:kSlotA):kSlotA;',
   'const uint16_t target=state==kLoaded?(latestIndex==0?kSlotA:kSlotB):kSlotA;',
   'TARGET_CURRENT_SLOT')},
  {name:'COMMIT_BEFORE_PAYLOAD',store:oneReplace(storeSrc,
   'for(uint8_t i=0;i<29;i++) {',
   'ee_.update(target+29,kCommitted); for(uint8_t i=0;i<29;i++) {',
   'COMMIT_BEFORE_PAYLOAD')},
  {name:'FINAL_COMMIT_DROPPED',store:oneReplace(storeSrc,
   'ee_.update(target+29,kCommitted);',
   'ee_.update(target+29,0);',
   'FINAL_COMMIT_DROPPED')},
  {name:'WEAK_DOUBLE_WITNESS',guard:oneReplace(guardSrc,
   'return inspect(kWitnessA)==kValid && inspect(kWitnessB)==kValid;',
   'return inspect(kWitnessA)==kValid || inspect(kWitnessB)==kValid;',
   'WEAK_DOUBLE_WITNESS')}
 ];
 let caught=0;
 for(const m of mutants){
  const folder=path.join(temp,m.name);fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder,'p0-04-settings-store.h'),m.store||storeSrc);
  fs.writeFileSync(path.join(folder,'p004-migration-guard-candidate.h'),m.guard||guardSrc);
  const mutantExe=path.join(folder,'model');
  invoke('g++',[...compiler,'-I',folder,'-I',active,sourceFile,'-o',mutantExe]);
  const result=invoke(mutantExe,[],{},true);
  check(String(result.stderr).includes('SOFT23_CUT_MODEL=FAIL'),
   `MUTANT_UNCLASSIFIED_ERROR ${m.name}`);
  caught++;console.log(`SOFT23_MUTANT_${m.name}=CAUGHT`);
 }
 console.log(`SOFT23_SOURCE_ADVERSARIAL_1BYTE_CUTS=220160/220160 MODEL_PASS `+
   'PHASES=5 ALL_BYTE_VALUES=256 STAGES=3 CLOCK_PROFILES=2');
 console.log(`SOFT23_SOURCE_REAL_AVR_EEPE_ORDER=${avrPassed}/2 PASS `+
   `SOURCE_MUTANTS=${caught}/4 CAUGHT`);
 console.log('SOFT23_EEPROM_PROGRAMMING_3400US=INDEPENDENT_SYNTHETIC_MODEL; ' +
   'MIGRATION_GUARD=ACTIVE_IN_INO_WITH_HISTORICAL_HEADER_COMMENT_REVIEW; SIMAVR_EEPE_BUSY_UNREALISTIC=DETECTED; PHYSICAL_EEPROM=NOT_RUN; ' +
   'PHYSICAL_BROWNOUT=NOT_RUN; ALL_PATHS_ISR_STACK=REVIEW; ' +
   'P004=17/48_REVIEW+31/48_SERVICE_HOLD OLD_48/48=DO_NOT_PROMOTE; RELEASE_BLOCKED');
}catch(e){console.error(`SOFT23_GATE=FAIL ${e.message}`);process.exitCode=2;
}finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}
