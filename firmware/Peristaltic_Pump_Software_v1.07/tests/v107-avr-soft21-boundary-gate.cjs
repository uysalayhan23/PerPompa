#!/usr/bin/env node
'use strict';
// SOFT-21: byte-start before USB Clicked vs USART RXC delivered after it.
// This uses pinned simavr UART_FIFO timing, NOT a physical 9600-baud waveform.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const dir = path.resolve(__dirname, '..');
const frozen = path.resolve(dir, '..', 'Peristaltic_Pump_Software_v1.06');
const activeBlob = '672d765a13068990efdd24f160602e41d6deea8f';
const oldBlob = 'a56fcf3115a188f523cb06fe47e207b6c41326de';
const frozenBlob = '957f963c1d4f59a04f18a896e9f6c92890061a49';
const simSha = '13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const headers = {
  'hw-setup-profile.h':'4e4bcc7e13730917c436137edd3ce56d6c09d09e',
  'hw-setup-runtime.h':'574920f1228bc7db9237a816a3a6fab7dce85eb2',
  'p0-02-usb-parser.h':'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
  'p0-04-settings-store.h':'566dd4cdd43685e45998ec75029a71c9e367e3eb',
  'p004-migration-guard-candidate.h':'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
  'v2-parser.h':'1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const profiles = [
  { hz:16000000, name:'16MHz', newLength:27238,
    newSha:'c2d82b8a32bba640ed7461d1499d324017164cdb0ad2abc13f15206e7bf13f9f',
    oldSha:'a2d5181cb5432fc8ae8bff72acd28853f7842fd7df53336c491e84611de43726' },
  { hz:8000000, name:'8MHz', newLength:27234,
    newSha:'03f2ba6272825eb9b2b1c0aa86be279b9cbfb0a254c7e0e2c740249fb7b026ab',
    oldSha:'a8a81b4d36ac1da2b549cdadc0248d248c74b0bbb9f42851c987cfa8a9167606' }
];
const crossLeadsUs = [150,300,450,600,900];
const completeBeforeLeadsUs = [1600,2400];
const allLeadsUs = [...crossLeadsUs,...completeBeforeLeadsUs];
function check(ok, why) { if (!ok) throw Error(why); }
function gitBlob(file) {
  const b=fs.readFileSync(file);
  return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
}
function sha256(b) { return crypto.createHash('sha256').update(b).digest('hex'); }
function run(exe,args,env={}) {
  const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,
    maxBuffer:12*1024*1024,env:{...process.env,...env}});
  check(!r.error&&r.status===0,`EXEC_FAIL ${path.basename(exe)} exit=${r.status} `+
    `${r.error||''}\n${String(r.stderr||'').slice(-900)}\n${String(r.stdout||'').slice(-850)}`);
  return r.stdout;
}
function symbol(nm,name) {
  const line=nm.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
  check(line,`MISSING_SYMBOL ${name}`);
  return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
function eepePc(asm) {
  const lines=asm.split(/\r?\n/).filter(s=>/\bsbi\s+0x1f,\s*1\s*;/.test(s));
  check(lines.length===1,'EEPROM_OPCODE_UNCLASSIFIED');
  const pc=lines[0].match(/^\s*([0-9a-f]+):/i);
  check(pc,'EEPROM_OPCODE_PC_MISSING');
  return `0x${pc[1]}`;
}
function fields(log,prefix) {
  const line=log.split(/\r?\n/).find(s=>s.startsWith(prefix+' '));
  check(line,`OUTPUT_MISSING ${prefix}`);
  const fields=Object.fromEntries(line.slice(prefix.length+1).split(' ').map(v=>v.split('=')));
  return new Proxy(fields,{get(fields,key){
    check(Object.hasOwn(fields,key)&&/^\d+$/.test(fields[key]),
      `INVALID_NUMBER ${prefix}.${String(key)}`);
    return Number(fields[key]);
  }});
}
let tmp;
try {
  check(process.argv.length===6,
    'USAGE: node v107-avr-soft21-boundary-gate.cjs NEW16.elf NEW8.elf OLD16.elf OLD8.elf');
  check(gitBlob(path.join(dir,'Peristaltic_Pump_Software_v1.07.ino'))===activeBlob,
    'CURRENT_SOURCE_BLOB_CHANGED');
  check(gitBlob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenBlob,
    'FROZEN_V106_CHANGED');
  for(const [name,sha] of Object.entries(headers))
    check(gitBlob(path.join(dir,name))===sha&&gitBlob(path.join(frozen,name))===sha,
      `SIX_HEADER_CHANGED ${name}`);
  const sim=process.env.PERPOMPA_SIMAVR_DIR;
  check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,
    'SIMAVR_COMMIT_CHANGED');
  const arch=run('gcc',['-dumpmachine']).trim();
  const lib=path.join(sim,'simavr',`obj-${arch}`,'libsimavr.a');
  check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
  const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
  const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  const dump=process.env.PERPOMPA_AVR_OBJDUMP||'avr-objdump';
  tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft21-'));
  const fixture=path.join(tmp,'fixture'),probe=path.join(tmp,'probe');
  run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',dir,
    path.join(__dirname,'v107-avr-soft20-fixture.cpp'),'-o',fixture]);
  const images=profiles.flatMap(p=>[
    path.join(tmp,`${p.name}-initial.eep`),path.join(tmp,`${p.name}-expected.eep`)]);
  check(run(fixture,images).includes('SOFT20_ORACLE=2/2 PASS'),
    'EEPROM_SOURCE_ORACLE_UNAVAILABLE');
  run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
    '-I',path.join(sim,'simavr','sim'),
    path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
  check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),
    'SP_SAMPLER_SELFTEST_FAILED');
  let oldReplayCaught=0,guardPassed=0,priorRxPassed=0,freshStopPassed=0,oraclePassed=0;
  let minLateUs=100000,maxLateUs=0;
  for(const [i,p] of profiles.entries())for(const revision of ['new','old']){
    const elf=path.resolve(process.argv[revision==='new'?i+2:i+4]);
    const flash=path.join(tmp,`${p.name}-${revision}.bin`);
    run(copy,['-O','binary','-j','.text','-j','.data',elf,flash]);
    const bytes=fs.readFileSync(flash);
    check(sha256(bytes)===(revision==='new'?p.newSha:p.oldSha) &&
      (revision!=='new'||bytes.length===p.newLength),
      `AVR_FLASH_PIN_MISMATCH ${p.name}/${revision}`);
    const nm=run(nmTool,['--defined-only',elf]);
    const asm=run(dump,['-d',elf]);
    const env={PERPOMPA_SOFT20_EEPE_PC:eepePc(asm),
      PERPOMPA_SOFT20_USB_ADDR:symbol(nm,'usb_start'),
      PERPOMPA_SOFT20_RNG_ADDR:symbol(nm,'rng_running')};
    const initial=images[2*i],expected=fs.readFileSync(images[2*i+1]);
    check(fs.statSync(initial).size===1024&&expected.length===1024,
      `EEPROM_ORACLE_SIZE ${p.name}`);
    const args=[flash,String(p.hz),String(p.hz===16000000?100000000:60000000),
      ...[13,16,18,19,24].map(n=>symbol(nm,`__vector_${n}`)),
      symbol(nm,'__brkval'),symbol(nm,'__heap_start'),'--soft21-boundary',
      symbol(nm,'lcd_init_ok'),initial,symbol(nm,'menu_number_1'),
      symbol(nm,'in_menu'),symbol(nm,'in_action'),symbol(nm,'remote_started')];
    const calibrate=run(probe,[...args,path.join(tmp,`cal-${p.name}-${revision}.eep`)],env);
    const calibration=fields(calibrate,'SOFT21_BOUNDARY_RESULT');
    check(calibration.entry_cycle>0&&calibration.first_input_cycle===0 &&
      calibration.first_rx_cycle===0,`ENTRY_CALIBRATION_FAILED ${p.name}/${revision}`);
    for(const lead of allLeadsUs){
      const snapshot=path.join(tmp,`${p.name}-${revision}-${lead}.eep`);
      const log=run(probe,[...args,snapshot],{
        ...env,PERPOMPA_SOFT21_TARGET_ENTRY_CYCLE:String(calibration.entry_cycle),
        PERPOMPA_SOFT21_LEAD_US:String(lead)});
      const b=fields(log,'SOFT21_BOUNDARY_RESULT');
      const m=fields(log,'SOFT20_STALE_RESULT');
      const menu=fields(log,'SOFT08_RESULT');
      check(b.lead_us===lead&&b.entry_cycle>0&&
        b.first_input_cycle>0&&b.first_input_cycle<b.entry_cycle&&
        b.first_rx_cycle>b.first_input_cycle,
        `NOT_PREENTRY_INPUT ${p.name}/${revision}/${lead}`);
      const rxLatencyUs=(b.first_rx_cycle-b.first_input_cycle)*1000000/p.hz;
      check(rxLatencyUs>900&&rxLatencyUs<1350,
        `UNMODELED_UART_RXC_LATENCY ${p.name}/${revision}/${lead} ${rxLatencyUs}`);
      check(m.eepe_count===31&&m.preentry_sent===17&&m.fresh_sent===17&&
        m.fresh_stop_sent===1&&m.prefresh_sampled===1&&m.total_steps>0&&
        m.final_usb===0&&m.final_rng===0&&m.final_step===0&&
        m.uart_rx_end===35&&menu.events_completed===48&&menu.menu===9&&
        menu.in_action===1&&menu.eeprom_changed===30,
        `INCOMPLETE_UART_STOP_OR_EEPROM ${p.name}/${revision}/${lead}`);
      check(fs.readFileSync(snapshot).equals(expected),
        `EEPROM_SOURCE_ORACLE_MISMATCH ${p.name}/${revision}/${lead}`);
      oraclePassed++;
      if(crossLeadsUs.includes(lead)){
        check(b.first_rx_cycle>b.entry_cycle,
          `RXC_NOT_AFTER_ENTRY ${p.name}/${revision}/${lead}`);
        const afterUs=(b.first_rx_cycle-b.entry_cycle)*1000000/p.hz;
        minLateUs=Math.min(minLateUs,afterUs);maxLateUs=Math.max(maxLateUs,afterUs);
        if(revision==='old'){
          check(m.pre_fresh_usb===1&&m.pre_fresh_steps>0,
            `HISTORIC_PREENTRY_START_NOT_REPLAYED ${p.name}/${lead}`);
          oldReplayCaught++;
        } else {
          check(m.pre_fresh_usb===0&&m.pre_fresh_steps===0,
            `GUARD_FAILED_PREENTRY_REPLAY ${p.name}/${lead}`);
          guardPassed++;
        }
      } else {
        check(b.first_rx_cycle<b.entry_cycle&&
          m.pre_fresh_usb===0&&m.pre_fresh_steps===0,
          `COMPLETED_PREENTRY_FRAME_REPLAY ${p.name}/${revision}/${lead}`);
        priorRxPassed++;
      }
      if(revision==='new')freshStopPassed++;
    }
  }
  console.log(`SOFT21_8_16_OLD_INFLIGHT_REPLAY_NEGATIVE=${oldReplayCaught}/10 CAUGHT`);
  console.log(`SOFT21_8_16_NEW_INFLIGHT_GUARD=${guardPassed}/10 SIM_PASS`);
  console.log(`SOFT21_RXC_PREENTRY_CONTROL=${priorRxPassed}/8 SIM_PASS`);
  console.log(`SOFT21_NEW_FRESH_START_STOP=${freshStopPassed}/14 SIM_PASS`);
  console.log(`SOFT21_EEPROM_SOURCE_ORACLE=${oraclePassed}/28 SIM_PASS`);
  console.log(`SOFT21_RXC_DELIVERY_AFTER_ENTRY_US_RANGE=${minLateUs.toFixed(1)}..${maxLateUs.toFixed(1)} SIM_MODEL_ONLY`);
  console.log(`SOFT21_MODEL_PHASES_US=${allLeadsUs.join(',')} SIMAVR=${simSha}`);
  console.log(`SOFT21_SOURCE=${activeBlob} OLD_SOURCE=${oldBlob}; `+
    'UART_BIT_WAVEFORM=NOT_RUN; REAL_EEPE_BUSY_TIMING=NOT_RUN; ' +
    'PHYSICAL_NOT_RUN; ALL_PATHS_ISR_STACK=REVIEW; RELEASE_BLOCKED');
} catch(err) {
  console.error(`SOFT21_AVR_GATE=FAIL ${err.message}`);
  process.exitCode=2;
} finally { if(tmp)fs.rmSync(tmp,{recursive:true,force:true}); }
