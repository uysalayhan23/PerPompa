#!/usr/bin/env node
'use strict';
// SOFT-20: REAL compiled-AVR negative/positive replay, EEPROM source oracle,
// fresh post-entry UART start and STOP. This is simavr, NOT physical approval.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const active = path.resolve(__dirname, '..');
const frozen = path.resolve(active, '..', 'Peristaltic_Pump_Software_v1.06');
const source = 'a56fcf3115a188f523cb06fe47e207b6c41326de';
const frozenSource = '957f963c1d4f59a04f18a896e9f6c92890061a49';
const simSha = '13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const headers = {
  'hw-setup-profile.h': '4e4bcc7e13730917c436137edd3ce56d6c09d09e',
  'hw-setup-runtime.h': '574920f1228bc7db9237a816a3a6fab7dce85eb2',
  'p0-02-usb-parser.h': 'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
  'p0-04-settings-store.h': '566dd4cdd43685e45998ec75029a71c9e367e3eb',
  'p004-migration-guard-candidate.h': 'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
  'v2-parser.h': '1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const profiles = [
  {
    tag: '16MHz', hz: 16000000, newSize: 27114,
    oldSha: '69ee40249306f56741bc5219ec6e6d9eae8d20fd719d6246cf4f1246e8e1b79f',
    newSha: 'a2d5181cb5432fc8ae8bff72acd28853f7842fd7df53336c491e84611de43726'
  },
  {
    tag: '8MHz', hz: 8000000, newSize: 27110,
    oldSha: 'fec3682e05ad72eeed5194513aae300af883ed5249eefb9ed1c569f27594ae5f',
    newSha: 'a8a81b4d36ac1da2b549cdadc0248d248c74b0bbb9f42851c987cfa8a9167606'
  }
];
const phases = [0, 250, 750, 1750, 3000]; // microseconds after first EEPE opcode
function check(ok, message) { if (!ok) throw Error(message); }
function gitBlob(name) {
  const b = fs.readFileSync(name);
  return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
}
function sha256(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex'); }
function run(name, args, vars = {}) {
  const r = cp.spawnSync(name, args, { encoding: 'utf8', timeout: 240000,
    maxBuffer: 12 * 1024 * 1024, env: { ...process.env, ...vars } });
  check(!r.error && r.status === 0,
    `EXEC_FAIL ${path.basename(name)} status=${r.status} ${r.error || ''}\n` +
    `${String(r.stderr || '').slice(-1400)}\n${String(r.stdout || '').slice(-1200)}`);
  return r.stdout;
}
function symbol(nm, name) {
  const line = nm.split(/\r?\n/).find(s => s.trim().endsWith(` ${name}`));
  check(line, `SYMBOL_NOT_FOUND ${name}`);
  return `0x${(parseInt(line.trim().split(/\s+/)[0], 16) & 0xffff).toString(16)}`;
}
function fields(output, label) {
  const line = output.split(/\r?\n/).find(s => s.startsWith(label + ' '));
  check(line, `OUTPUT_MISSING ${label}`);
  const parts = Object.fromEntries(line.slice(label.length + 1).split(' ').map(s => s.split('=')));
  return new Proxy(parts, { get(obj, key) {
    check(Object.hasOwn(obj, key) && /^\d+$/.test(obj[key]), `NONNUMERIC ${label}.${String(key)}`);
    return Number(obj[key]);
  } });
}
function eepePc(disassembly) {
  const lines = disassembly.split(/\r?\n/).filter(s => /\bsbi\s+0x1f,\s*1\s*;/.test(s));
  check(lines.length === 1, `EEPE_OPCODE_UNCLASSIFIED count=${lines.length}`);
  const m = lines[0].match(/^\s*([0-9a-f]+):/i);
  check(m, 'EEPE_PC_MISSING');
  return `0x${m[1]}`;
}
let tmp;
try {
  check(process.argv.length === 6,
    'USAGE: node v107-avr-soft20-stale-gate.cjs NEW16.elf NEW8.elf OLD16.elf OLD8.elf');
  check(gitBlob(path.join(active, 'Peristaltic_Pump_Software_v1.07.ino')) === source,
    'ACTIVE_V107_SOURCE_SHA_CHANGED');
  check(gitBlob(path.join(frozen, 'Peristaltic_Pump_Software_v1.06.ino')) === frozenSource,
    'FROZEN_V106_CHANGED');
  for (const [name, sha] of Object.entries(headers)) {
    check(gitBlob(path.join(active, name)) === sha &&
          gitBlob(path.join(frozen, name)) === sha, `SIX_HEADER_MISMATCH ${name}`);
  }
  const sim = process.env.PERPOMPA_SIMAVR_DIR;
  check(sim && run('git', ['-C', sim, 'rev-parse', 'HEAD']).trim() === simSha,
    'SIMAVR_COMMIT_MISMATCH');
  const arch = run('gcc', ['-dumpmachine']).trim();
  const lib = path.join(sim, 'simavr', `obj-${arch}`, 'libsimavr.a');
  check(fs.statSync(lib).size > 100000, 'SIMAVR_LIBRARY_MISSING');
  const nmTool = process.env.PERPOMPA_AVR_NM || 'avr-nm';
  const objcopy = process.env.PERPOMPA_AVR_OBJCOPY || 'avr-objcopy';
  const objdump = process.env.PERPOMPA_AVR_OBJDUMP || 'avr-objdump';
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perpompa-soft20-'));
  const fixture = path.join(tmp, 'fixture');
  const probe = path.join(tmp, 'probe');
  run('g++', ['-std=c++11', '-O2', '-Wall', '-Wextra', '-Werror',
    '-I', active, path.join(__dirname, 'v107-avr-soft20-fixture.cpp'), '-o', fixture]);
  const filenames = profiles.flatMap(p => [
    path.join(tmp, `${p.tag}-initial.eep`), path.join(tmp, `${p.tag}-expected.eep`)
  ]);
  check(run(fixture, filenames).includes('SOFT20_ORACLE=2/2 PASS'),
    'SOURCE_ORACLE_MISSING');
  run('gcc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
    '-I', path.join(sim, 'simavr', 'sim'),
    path.join(__dirname, 'v107-avr-stack-probe.c'), lib, '-lm', '-o', probe]);
  check(run(probe, ['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),
    'PROBE_SELF_TEST_FAILED');
  let oldCaught = 0, newPassed = 0, freshStarts = 0, oracleMatches = 0;
  for (const [i, p] of profiles.entries()) {
    const initial = filenames[i * 2], expected = filenames[i * 2 + 1];
    check(fs.statSync(initial).size === 1024 && fs.statSync(expected).size === 1024,
      `EEPROM_IMAGE_LENGTH ${p.tag}`);
    for (const revision of ['new', 'old']) {
      const elf = path.resolve(process.argv[revision === 'new' ? i + 2 : i + 4]);
      const flash = path.join(tmp, `${p.tag}-${revision}.bin`);
      run(objcopy, ['-O', 'binary', '-j', '.text', '-j', '.data', elf, flash]);
      const bytes = fs.readFileSync(flash);
      const hash = revision === 'new' ? p.newSha : p.oldSha;
      check(sha256(bytes) === hash &&
        (revision === 'old' || bytes.length === p.newSize),
      `FLASH_IMAGE_SHA_WRONG ${p.tag} ${revision}`);
      const nm = run(nmTool, ['--defined-only', elf]);
      const asm = run(objdump, ['-d', elf]);
      const vectors = [13, 16, 18, 19, 24].map(n => symbol(nm, `__vector_${n}`));
      const envBase = {
        PERPOMPA_SOFT20_EEPE_PC: eepePc(asm),
        PERPOMPA_SOFT20_USB_ADDR: symbol(nm, 'usb_start'),
        PERPOMPA_SOFT20_RNG_ADDR: symbol(nm, 'rng_running')
      };
      const baseArgs = [flash, String(p.hz), String(p.hz === 16000000 ? 100000000 : 60000000),
        ...vectors, symbol(nm, '__brkval'), symbol(nm, '__heap_start'),
        '--soft20-stale', symbol(nm, 'lcd_init_ok'), initial,
        symbol(nm, 'menu_number_1'), symbol(nm, 'in_menu'),
        symbol(nm, 'in_action'), symbol(nm, 'remote_started')];
      for (const phase of phases) {
        const resultEeprom = path.join(tmp, `output-${p.tag}-${revision}-${phase}.eep`);
        const log = run(probe, [...baseArgs, resultEeprom], {
          ...envBase, PERPOMPA_SOFT20_PHASE_US: String(phase)
        });
        const m = fields(log, 'SOFT20_STALE_RESULT');
        const menu = fields(log, 'SOFT08_RESULT');
        check(menu.events_completed === 48 && menu.events_total === 48 &&
          menu.menu === 9 && menu.in_action === 1 && menu.boot === 0 &&
          menu.eeprom_changed === 30 && m.eepe_count === 31 &&
          m.preentry_sent === 17 && m.fresh_sent === 17 &&
          m.fresh_stop_sent === 1 && m.prefresh_sampled === 1 &&
          m.total_steps > 0 && m.final_usb === 0 &&
          m.final_rng === 0 && m.final_step === 0 &&
          m.uart_rx_at_write === 0 &&
          m.uart_rx_end === 35 && m.timer1_end > m.timer1_at_write,
          `INCOMPLETE_INPUT_OR_FRESH_STOP ${p.tag}/${revision}/${phase} ${log.slice(-900)}`);
        check(fs.readFileSync(resultEeprom).equals(fs.readFileSync(expected)),
          `EEPROM_SOURCE_ORACLE_MISMATCH ${p.tag}/${revision}/${phase}`);
        oracleMatches++;
        if (revision === 'old') {
          check(m.pre_fresh_usb === 1 && m.pre_fresh_steps > 0,
            `OLD_REPLAY_NEGATIVE_NOT_CAUGHT ${p.tag}/${phase} ${log.slice(-900)}`);
          oldCaught++;
        } else {
          check(m.pre_fresh_usb === 0 && m.pre_fresh_steps === 0,
            `NEW_PREENTRY_REPLAY ${p.tag}/${phase} ${log.slice(-900)}`);
          newPassed++; freshStarts++;
        }
      }
    }
  }
  console.log(`SOFT20_AVR_8_16_NEW_STALE_IDLE=${newPassed}/10 SIM_PASS`);
  console.log(`SOFT20_AVR_8_16_OLD_REPLAY_NEGATIVE=${oldCaught}/10 CAUGHT`);
  console.log(`SOFT20_AVR_FRESH_START_AND_STOP=${freshStarts}/10 SIM_PASS`);
  console.log(`SOFT20_AVR_EEPROM_SOURCE_ORACLE=${oracleMatches}/20 SIM_PASS`);
  console.log(`SOFT20_AVR_8_16_PHASES_US=${phases.join(',')}; SIMAVR_COMMIT=${simSha}`);
  console.log('REAL_EEPE_BUSY_TIMING=NOT_RUN; POWER_CUT=NOT_RUN; ' +
    'MOTOR_PHYSICAL=NOT_RUN; ISR_ALL_PATHS=REVIEW; RELEASE_BLOCKED');
} catch (err) {
  console.error(`SOFT20_AVR_GATE=FAIL ${err.message}`);
  process.exitCode = 1;
} finally {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
}
