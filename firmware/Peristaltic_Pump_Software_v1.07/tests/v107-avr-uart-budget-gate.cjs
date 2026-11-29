#!/usr/bin/env node
'use strict';
// SOFT-15: real AVR instructions + synthetic 31/32/33/63-byte UART RX-ring
// occupancy. Direct RAM queue injection intentionally does NOT claim real
// UART overrun, line timing, motor STOP latency or physical acceptance.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const expectedSource='a56fcf3115a188f523cb06fe47e207b6c41326de';
const expectedFrozen='957f963c1d4f59a04f18a896e9f6c92890061a49';
const simSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const headers={
  'hw-setup-profile.h':'4e4bcc7e13730917c436137edd3ce56d6c09d09e',
  'hw-setup-runtime.h':'574920f1228bc7db9237a816a3a6fab7dce85eb2',
  'p0-02-usb-parser.h':'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
  'p0-04-settings-store.h':'566dd4cdd43685e45998ec75029a71c9e367e3eb',
  'p004-migration-guard-candidate.h':'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
  'v2-parser.h':'1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const images=[
  {clock:16000000,tag:'16MHz',length:27114,
    sha:'a2d5181cb5432fc8ae8bff72acd28853f7842fd7df53336c491e84611de43726'},
  {clock:8000000,tag:'8MHz',length:27110,
    sha:'a8a81b4d36ac1da2b549cdadc0248d248c74b0bbb9f42851c987cfa8a9167606'}
];
function check(ok,why){if(!ok)throw Error(why);}
function sha256(data){return crypto.createHash('sha256').update(data).digest('hex');}
function blob(file){const b=fs.readFileSync(file);
  return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function run(program,args,env){const r=cp.spawnSync(program,args,{encoding:'utf8',
  timeout:180000,maxBuffer:8*1024*1024,env:{...process.env,...env}});
  check(!r.error&&r.status===0,`EXEC_FAIL ${program} ${r.status} ${r.stderr||r.error||''}`);
  return r.stdout;}
function symbol(nm,name){const line=nm.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
  check(line,`NO_SYMBOL ${name}`);
  return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;}
function parse(raw){const l=raw.split(/\r?\n/).find(x=>x.startsWith('SOFT10_RESULT '));
  check(l,'NO_PROBE_RESULT');
  const v=Object.fromEntries(l.slice(14).split(' ').map(s=>s.split('=')));
  return {num:k=>{check(/^-?\d+$/.test(v[k]||''),`NO_NUMBER ${k}`);return +v[k];},
    str:k=>v[k]};}
let tmp;
try {
  check(process.argv.length===4,'USAGE: node gate.cjs 16MHz.elf 8MHz.elf');
  check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===expectedSource,
    'CURRENT_V107_SOURCE_SHA_CHANGED');
  check(blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===expectedFrozen,
    'FROZEN_V106_SOURCE_SHA_CHANGED');
  for(const [file,sha] of Object.entries(headers))
    check(blob(path.join(active,file))===sha&&blob(path.join(frozen,file))===sha,
      `ACTIVE_OR_FROZEN_HEADER_CHANGED ${file}`);
  const sim=process.env.PERPOMPA_SIMAVR_DIR;
  check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,
    'SIMAVR_COMMIT_CHANGED');
  const machine=run('gcc',['-dumpmachine']).trim();
  const lib=path.join(sim,'simavr',`obj-${machine}`,'libsimavr.a');
  check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
  const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
  const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft15-'));
  const probe=path.join(tmp,'probe'),fixture=path.join(tmp,'fixture');
  run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
    '-I',path.join(sim,'simavr','sim'),
    path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
  run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',active,
    path.join(__dirname,'v107-avr-stop-fixture.cpp'),'-o',fixture]);
  const eeprom=images.map(x=>path.join(tmp,`${x.tag}.eep`));
  run(fixture,eeprom);
  let passed=0;
  for(let i=0;i<images.length;i++){
    const p=images[i],elf=path.resolve(process.argv[i+2]);
    const bin=path.join(tmp,`${p.tag}.bin`);
    run(objcopy,['-O','binary','-j','.text','-j','.data',elf,bin]);
    const bytes=fs.readFileSync(bin);
    check(bytes.length===p.length&&sha256(bytes)===p.sha,
      `LIVE_AVR_FLASH_SHA_MISMATCH ${p.tag}`);
    const table=run(nmTool,['--defined-only',elf]);
    const symbols=['lcd_init_ok','menu_number_1','in_action','remote_started',
      'usb_start','rng_running'].map(k=>symbol(table,k));
    const serial=symbol(table,'Serial'),drop=symbol(table,'usbDropUntilEmpty');
    for(const mode of ['usb_budget_31','usb_budget_32','usb_budget_33',
      'usb_budget_63','usb_budget_stop','usb_budget_validstop']) {
      const phases=mode==='usb_budget_stop'||mode==='usb_budget_validstop'?
        [0,1,2,3,4]:[0,2,4];
      let modePassed=0;
      for(const phase of phases){
        const r=parse(run(probe,[bin,String(p.clock),eeprom[i],...symbols,mode,
          String(phase)],{PERPOMPA_SOFT15_SERIAL_ADDR:serial,
          PERPOMPA_SOFT15_DROP_ADDR:drop}));
        const n=k=>r.num(k);
        const target=mode==='usb_budget_validstop'?18:
          mode==='usb_budget_31'?31:mode==='usb_budget_32'?32:
          mode==='usb_budget_33'?33:63;
        // Adapter holds a completed START until queue drain; a following x
        // cancels it before commitment, so only the later fresh START counts.
        const extra=0;
        const overflow=target>32;
        const ev=r.str('events').match(/^(\d+)\/(\d+)$/);
        const ok=r.str('mode')===mode&&n('phase')===phase&&ev&&ev[1]===ev[2]&&
          n('lcd')===1&&n('menu')===9&&n('action')===1&&
          n('eeprom_changed')===0&&n('i2c_acks')>100&&
          n('budget_injected')===1&&n('budget_rx_size')===target&&
          n('budget_drop_seen')===(overflow?1:0)&&
          n('budget_drop_cleared')===(overflow?1:0)&&
          n('budget_stop_offset')===(mode==='usb_budget_stop'?phase*15:-1)&&
          n('usb_starts')===2+extra&&n('usb_stops')===2+extra&&
          n('last_usb_start_ms')>1750&&n('last_usb_stop_ms')>2250&&
          n('step_rises_at_first_usb_start')===0&&
          n('step_rises_at_second_usb_start')===n('step_rises_at_first_usb_stop')&&
          n('step_rises')===n('step_rises_at_last_usb_stop')&&
          n('step_rises')>n('step_rises_at_first_usb_stop')&&
          n('usb_start')===0&&n('rng')===0&&n('step_port')===0;
        check(ok,`SOFT15_FAIL ${p.tag} ${mode} phase=${phase} `+
          ['budget_rx_size','budget_drop_seen','budget_drop_cleared',
            'usb_starts','usb_stops','last_usb_start_ms','last_usb_stop_ms',
            'step_rises','step_rises_at_first_usb_stop',
            'step_rises_at_second_usb_start'].map(k=>`${k}=${n(k)}`).join(' '));
        modePassed++;passed++;
      }
      console.log(`SOFT15_${p.tag}_${mode}=${modePassed}/${phases.length} AVR_SIM_PASS`);
    }
  }
  console.log(`SOFT15_AVR_RX_RING=${passed}/${2*(4*3+2*5)} PASS `+
    'SOURCE_PINNED FLASH_PINNED SYNTHETIC_NOT_PHYSICAL');
} catch(e){console.error('SOFT15_AVR_BLOCKED',e.message);process.exitCode=2;}
finally {if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}
