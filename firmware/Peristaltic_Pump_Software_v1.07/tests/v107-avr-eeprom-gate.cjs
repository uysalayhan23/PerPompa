#!/usr/bin/env node
'use strict';
// SOFT-08/09: operator GPIO -> real AVR menu -> source-bound EEPROM image,
// plus atomic ClickEncoder getButton() race regression over 8/16 MHz phases.
// Only a bounded simavr software model, never physical EEPROM timing/hold-up QA.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const active = path.resolve(__dirname, '..');
const frozen = path.resolve(active, '..', 'Peristaltic_Pump_Software_v1.06');
const srcBlob = '42ee8972a71a08c810d5e67ef7ab039053ba32a6';
const frozenBlob = '957f963c1d4f59a04f18a896e9f6c92890061a49';
const simavrCommit = '13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const headerBlobs = {
  'hw-setup-profile.h': '4e4bcc7e13730917c436137edd3ce56d6c09d09e',
  'hw-setup-runtime.h': '574920f1228bc7db9237a816a3a6fab7dce85eb2',
  'p0-02-usb-parser.h': 'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
  'p0-04-settings-store.h': '566dd4cdd43685e45998ec75029a71c9e367e3eb',
  'p004-migration-guard-candidate.h': 'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
  'v2-parser.h': '1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const profiles = [
  { label:'16MHz', clock:16000000, flash:26992, sha256:'6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f' },
  { label:'8MHz', clock:8000000, flash:26988, sha256:'e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c' }
];
function assert(ok, msg) { if (!ok) throw new Error(msg); }
function sha256(content) { return crypto.createHash('sha256').update(content).digest('hex'); }
function gitBlob(file) {
  const data = fs.readFileSync(file);
  return crypto.createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
}
function run(command, args) {
  const r = cp.spawnSync(command, args, {encoding:'utf8',timeout:180000,maxBuffer:8*1024*1024});
  assert(!r.error && r.status === 0,
    `COMMAND_FAIL ${command}: exit=${r.status} ${r.error?.message||''}\n${r.stderr||''}\n${r.stdout||''}`);
  return r.stdout;
}
function symbol(nm, name) {
  const match = nm.split(/\r?\n/).find(s => s.trim().endsWith(` ${name}`));
  assert(match, `MISSING_ELF_SYMBOL ${name}`);
  return Number.parseInt(match.trim().split(/\s+/)[0], 16) & 0xffff;
}
function values(text, prefix) {
  const line = text.split(/\r?\n/).find(s => s.startsWith(prefix+' '));
  assert(line, `REPORT_MISSING ${prefix}`);
  const obj = Object.fromEntries(line.slice(prefix.length+1).split(' ').map(pair=>pair.split('=')));
  return key => {
    assert(obj[key] && /^(?:0x[0-9a-fA-F]+|\d+)$/.test(obj[key]), `FIELD_MISSING ${prefix}.${key}`);
    return Number(obj[key]);
  };
}
function mustMatchFile(actual, expected, label) {
  assert(fs.readFileSync(actual).equals(fs.readFileSync(expected)), `EEPROM_BYTES_DIFFER ${label}`);
}
function sourceGate() {
  assert(gitBlob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===srcBlob &&
    gitBlob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenBlob, 'SKETCH_BLOB_CHANGED');
  for(const [file,hash] of Object.entries(headerBlobs)) {
    assert(gitBlob(path.join(active,file))===hash && gitBlob(path.join(frozen,file))===hash,
      `HEADER_BLOB_CHANGED ${file}`);
  }
  console.log(`SOURCE_GATE=PASS; ACTIVE_V107_SKETCH_BLOB=${srcBlob}; FROZEN_V106_SKETCH_BLOB=${frozenBlob}`);
}

let temp;
try {
  sourceGate();
  assert(process.argv.length===4 || process.argv.length===5,
    'USAGE: node v107-avr-eeprom-gate.cjs 16MHz.elf 8MHz.elf [historical_nonatomic_8MHz.elf]');
  const historic8 = process.argv.length===5 ? path.resolve(process.argv[4]) : null;
  if(historic8) assert(sha256(fs.readFileSync(historic8))===
    '482d7f0cbfc99f87ac30dd360d80b7f3ffd139124919aa1d5c54baae763cbdca',
    'HISTORICAL_NONATOMIC_8MHZ_ELF_SHA_MISMATCH');
  for(let i=0;i<profiles.length;i++)
    assert(sha256(fs.readFileSync(path.resolve(process.argv[i+2])))===profiles[i].sha256,
      `ELF_PROFILE_OR_SHA_MISMATCH ${profiles[i].label}`);
  const simavr = process.env.PERPOMPA_SIMAVR_DIR;
  assert(simavr,'NOT_RUN: set PERPOMPA_SIMAVR_DIR to pinned upstream simavr checkout');
  assert(run('git',['-C',simavr,'rev-parse','HEAD']).trim()===simavrCommit,
    'SIMAVR_CHECKOUT_SHA_CHANGED');
  const cc=process.env.PERPOMPA_HOST_CC||'gcc';
  const cxx=process.env.PERPOMPA_HOST_CXX||'g++';
  const nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
  const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  const machine=run(cc,['-dumpmachine']).trim();
  const library=path.join(simavr,'simavr',`obj-${machine}`,'libsimavr.a');
  if(!fs.existsSync(library)) run('make',['-C',path.join(simavr,'simavr'),'libsimavr','-j1']);
  assert(fs.statSync(library).size>100000,'SIMAVR_LIB_MISSING');
  temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft08-'));
  const fixtureTool=path.join(temp,'source_fixture');
  const simProbe=path.join(temp,'avr_eeprom_probe');
  run(cxx,['-std=c++11','-O2','-Wall','-Wextra','-Werror',
    '-I',active,path.join(__dirname,'v107-avr-eeprom-fixture.cpp'),'-o',fixtureTool]);
  run(cc,['-O2','-Wall','-Wextra','-Werror','-I',path.join(simavr,'simavr','sim'),
    path.join(__dirname,'v107-avr-stack-probe.c'),library,'-lm','-o',simProbe]);
  const starting=path.join(temp,'initial.eep');
  const expected=path.join(temp,'expected_after_save.eep');
  const corrupt=path.join(temp,'invalid_witness.eep');
  run(fixtureTool,[starting,expected,corrupt]);
  for(const f of [starting,expected,corrupt]) assert(fs.statSync(f).size===1024,`FIXTURE_SIZE_BAD ${f}`);
  assert(sha256(fs.readFileSync(starting))==='798101820ad3849ee61a4345d14f1bef3e943707ca7bb04ee014930c86f66b5e','START_FIXTURE_CHANGED');
  assert(sha256(fs.readFileSync(expected))==='7b9cd98c04a40d0cecb5e06bfecf6019fd07b8ba6727c054d04ac6458bf15b47','EXPECTED_FIXTURE_CHANGED');
  assert(fs.readFileSync(starting)[144] !== fs.readFileSync(corrupt)[144], 'LOCKED_WITNESS_NOT_MUTATED');
  console.log('GATE_SOURCE_FIXTURES=PASS; CAL=1000_TO_1001; BAD_WITNESS=LOCKED');

  for(let i=0;i<profiles.length;i++) {
    const profile=profiles[i],elf=path.resolve(process.argv[i+2]);
    const image=path.join(temp,`${profile.label}.bin`);
    run(objcopy,['-O','binary','-j','.text','-j','.data',elf,image]);
    assert(fs.statSync(image).size===profile.flash,`FLASH_SIZE_CHANGED ${profile.label}`);
    const symbols=run(nm,['--defined-only',elf]);
    const vectors=[13,16,18,19,24].map(n=>symbol(symbols,`__vector_${n}`));
    const shared=[image,String(profile.clock),'90000000',
      ...vectors.map(n=>`0x${n.toString(16)}`),
      `0x${symbol(symbols,'__brkval').toString(16)}`,
      `0x${symbol(symbols,'_end').toString(16)}`];
    const lcd=`0x${symbol(symbols,'lcd_init_ok').toString(16)}`;
    const menu=`0x${symbol(symbols,'menu_number_1').toString(16)}`;
    const inMenu=`0x${symbol(symbols,'in_menu').toString(16)}`;
    const inAction=`0x${symbol(symbols,'in_action').toString(16)}`;
    const boot=`0x${symbol(symbols,'migrationBoot').toString(16)}`;
    const scenarios=[
      { label:'SAVE', mode:'--soft08-menu', fixture:starting, oracle:expected, changed:30, events:42, boot:0, committed:165, enteredAction:true },
      { label:'NO_SAVE', mode:'--soft08-no-save', fixture:starting, oracle:starting, changed:0, events:40, boot:0, committed:255, enteredAction:false },
      { label:'BAD_WITNESS', mode:'--soft08-menu', fixture:corrupt, oracle:corrupt, changed:0, events:42, boot:2, committed:255, enteredAction:true }
    ];
    for(const test of scenarios) {
      const outputImage=path.join(temp,`${profile.label}_${test.label}.eep`);
      const stdout=run(simProbe,[...shared,test.mode,lcd,test.fixture,menu,inMenu,inAction,boot,outputImage]);
      mustMatchFile(outputImage,test.oracle,`${profile.label}_${test.label}`);
      const avr=values(stdout,'SOFT06_RESULT');
      const lcdState=values(stdout,'SOFT07_LCD_RESULT');
      const ee=values(stdout,'SOFT08_RESULT');
      const window=values(stdout,'SOFT08_EEPROM_WINDOW');
      const init=values(stdout,'SOFT08_START');
      const actionSeen=/^SOFT08_MENU .* in_action=1 /m.test(stdout);
      assert(init('menu')===0 && init('boot')===test.boot &&
        ee('events_completed')===test.events && ee('events_total')===test.events &&
        ee('menu')===8 && ee('in_action')===0 &&
        ee('boot')===test.boot && ee('slot_a_commit')===165 &&
        ee('slot_b_commit')===test.committed && ee('eeprom_changed')===test.changed &&
        lcdState('ready')===1 && lcdState('eeprom_changed')===test.changed &&
        avr('cpu_state')===2 && avr('heap_collision')===0 && avr('invalid_sp')===0 &&
        avr('pending_pair')===0 && avr('injected_uart')===20 && avr('uart_rx')===20 &&
        avr('uart_udre')===0 && avr('timer1')>100 && avr('timer0')>100 && avr('twi')>100 &&
        actionSeen===test.enteredAction,`SOFT08_RUNTIME_STATE_CHANGED ${profile.label}_${test.label}`);
      if(test.label==='SAVE') {
        assert(window('change_batches')>0 && window('first_step')>0 &&
          window('last_step')>=window('first_step'),`EEPROM_WRITE_WINDOW_MISSING ${profile.label}`);
      } else assert(window('change_batches')===0,`NEGATIVE_EEPROM_WRITE ${profile.label}_${test.label}`);
      console.log(`${profile.label}_${test.label}=PASS EEPROM_MATCH=1024/1024 CHANGED=${ee('eeprom_changed')} BOOT=${ee('boot')} COMMIT_B=${ee('slot_b_commit')} ISR_TWI=${avr('twi')} MIN_SIM_SP=0x${avr('min_completed_sp').toString(16)} EEPROM_CHANGE_SNAPSHOTS=${window('change_batches')}`);
      if(test.label==='SAVE') console.log(`${profile.label}_EEPROM_WRITE_SNAPSHOT_WINDOW=OBSERVED TWI_ISR_DELTA=${window('twi_last')-window('twi_first')} TIMER1_ISR_DELTA=${window('timer1_last')-window('timer1_first')} UART_RX_ISR_DELTA=${window('uart_rx_last')-window('uart_rx_first')} MODEL_ONLY`);
    }
    if(historic8) {
      const phases=Array.from({length:25},(_,n)=>n);
      let timer1Overlap=0;
      for(const phase of phases) {
        const outputImage=path.join(temp,`${profile.label}_atomic_phase_${phase}.eep`);
        const stdout=run(simProbe,[...shared,'--soft09-timing',lcd,starting,
          menu,inMenu,inAction,boot,outputImage,String(phase)]);
        mustMatchFile(outputImage,expected,`${profile.label}_phase_${phase}`);
        const avr=values(stdout,'SOFT06_RESULT');
        const ee=values(stdout,'SOFT08_RESULT');
        const timing=values(stdout,'SOFT09_FINE_TIMING');
        assert(ee('eeprom_changed')===30 && ee('slot_b_commit')===0xa5 &&
          ee('events_completed')===42 && ee('menu')===8 && ee('boot')===0 &&
          timing('phase_ms')===phase && timing('fine_start_step')>0 &&
          timing('first_byte_step')>timing('fine_start_step') &&
          timing('last_byte_step')>timing('first_byte_step') &&
          timing('byte_transitions')===31 && timing('byte_changes')===31 &&
          timing('twi_between_bytes')===0 && timing('timer1_between_bytes')<=1 &&
          timing('twi_last_before_first_cycle')>0 &&
          timing('twi_last_before_first_cycle')<timing('first_byte_cycle') &&
          timing('twi_first_after_last_cycle')>timing('last_byte_cycle') &&
          avr('heap_collision')===0 && avr('invalid_sp')===0 && avr('pending_pair')===0 &&
          /^SOFT08_MENU .* menu=8 in_menu=0 in_action=1 /m.test(stdout),
        `ATOMIC_PHASE_FAILED ${profile.label}_${phase}`);
        if(timing('timer1_between_bytes')>0) timer1Overlap++;
      }
      console.log(`${profile.label}_SOFT09_ATOMIC_PHASES=25/25 PASS; EEPROM_BYTE_TRANSITIONS=31/31 EACH; TWI_BETWEEN_BYTE_TRANSITIONS=0/25; TIMER1_BETWEEN_BYTE_TRANSITIONS=${timer1Overlap}/25 OBSERVED; PHYSICAL_NOT_RUN`);
    }
  }
  console.log('SOFT08_NATIVE_AVR_EEPROM_SIM=2/2 PASS; NO_SAVE_NEGATIVES=2/2 CAUGHT; BAD_WITNESS_NEGATIVES=2/2 CAUGHT');
  if(historic8) {
    const oldImage=path.join(temp,'historical_nonatomic_8MHz.bin');
    run(objcopy,['-O','binary','-j','.text','-j','.data',historic8,oldImage]);
    assert(fs.statSync(oldImage).size===26756,'HISTORICAL_NONATOMIC_IMAGE_SIZE_CHANGED');
    const oldSymbols=run(nm,['--defined-only',historic8]);
    const oldVec=[13,16,18,19,24].map(n=>symbol(oldSymbols,`__vector_${n}`));
    const oldShared=[oldImage,'8000000','90000000',
      ...oldVec.map(n=>`0x${n.toString(16)}`),
      `0x${symbol(oldSymbols,'__brkval').toString(16)}`,
      `0x${symbol(oldSymbols,'_end').toString(16)}`];
    const oldInput=[`0x${symbol(oldSymbols,'lcd_init_ok').toString(16)}`,starting,
      `0x${symbol(oldSymbols,'menu_number_1').toString(16)}`,
      `0x${symbol(oldSymbols,'in_menu').toString(16)}`,
      `0x${symbol(oldSymbols,'in_action').toString(16)}`,
      `0x${symbol(oldSymbols,'migrationBoot').toString(16)}`];
    let historicallyLost=0;
    let historicallySaved=0;
    for(let phase=0;phase<25;phase++) {
      const lost=phase>=10 && phase<=18;
      const expectedOutput=lost?starting:expected;
      const changed=lost?0:30;
      const outputImage=path.join(temp,`historical_8MHz_phase_${phase}.eep`);
      const stdout=run(simProbe,[...oldShared,'--soft09-timing',...oldInput,outputImage,String(phase)]);
      mustMatchFile(outputImage,expectedOutput,`historical_8MHz_phase_${phase}`);
      const ee=values(stdout,'SOFT08_RESULT');
      const timing=values(stdout,'SOFT09_FINE_TIMING');
      assert(ee('eeprom_changed')===changed &&
        timing('byte_transitions')===(lost?0:31) &&
        (/^SOFT08_MENU .* menu=8 in_menu=0 in_action=1 /m.test(stdout))===!lost,
        `HISTORICAL_RACE_NEGATIVE_NOT_CAUGHT phase=${phase}`);
      if(lost)historicallyLost++;else historicallySaved++;
    }
    assert(historicallyLost===9 && historicallySaved===16,
      'HISTORICAL_8MHZ_LOST_CLICK_SWEEP_MISMATCH');
    console.log('SOFT09_HISTORICAL_NONATOMIC_8MHZ_NEGATIVE=CAUGHT; PHASES=25; CLICK_LOST=9; SAVE=16; PHASE_0_SAVE=YES; PHASE_11_CLICK_LOST=YES');
    console.log('SOFT09_ATOMIC_8_16_PHASE_SWEEP=50/50 PASS; HISTORIC_NEGATIVE=CAUGHT; TWI_DURING_SIMAVR_BYTE_TRANSITIONS=NOT_OBSERVED');
  } else console.log('SOFT09_PHASE_SWEEP=NOT_RUN; HISTORICAL_NEGATIVE_ELF_NOT_SUPPLIED');
  console.log('EEPROM_REAL_WRITE_TIMING=NOT_RUN; EEPROM_POWER_CUT=NOT_RUN; ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN; REAL_STACK_PEAK=NOT_RUN; G01_G10=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
} catch(err) {
  console.error(`SOFT08_AVR_EEPROM_GATE=FAIL_OR_NOT_RUN ${err.message}`);
  process.exitCode=2;
} finally {
  if(temp) fs.rmSync(temp,{recursive:true,force:true});
}
