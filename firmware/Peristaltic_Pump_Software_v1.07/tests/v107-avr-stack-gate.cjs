#!/usr/bin/env node
'use strict';
// SOFT-06: pinned, bounded instruction-level AVR simulation; not hardware QA.
// Requires separately checked-out simavr (no repo dependency installation).
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const crypto = require('node:crypto');

const active = path.resolve(__dirname, '..');
const frozen = path.resolve(active, '..', 'Peristaltic_Pump_Software_v1.06');
const sourceSha = '42ee8972a71a08c810d5e67ef7ab039053ba32a6';
const frozenSha = '957f963c1d4f59a04f18a896e9f6c92890061a49';
const simavrSha = '13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const headers = {
  'hw-setup-profile.h': '4e4bcc7e13730917c436137edd3ce56d6c09d09e',
  'hw-setup-runtime.h': '574920f1228bc7db9237a816a3a6fab7dce85eb2',
  'p0-02-usb-parser.h': 'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
  'p0-04-settings-store.h': '566dd4cdd43685e45998ec75029a71c9e367e3eb',
  'p004-migration-guard-candidate.h': 'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
  'v2-parser.h': '1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const elfs = [
  { label: '16MHz', clock: 16000000, flash: 26992,
    sha256: '6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f' },
  { label: '8MHz', clock: 8000000, flash: 26988,
    sha256: 'e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c' }
];

function check(condition, message) {
  if (!condition) throw new Error(message);
}
function blob(file) {
  const content = fs.readFileSync(file);
  return crypto.createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex');
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function run(binary, args, options = {}) {
  const result = cp.spawnSync(binary, args, {
    encoding: 'utf8', timeout: 180000, maxBuffer: 8 * 1024 * 1024, ...options
  });
  check(!result.error && result.status === 0,
    `COMMAND_FAILED ${binary} EXIT=${result.status} ${result.error?.message || ''}\n${result.stderr || ''}\n${result.stdout || ''}`);
  return result.stdout;
}
function sourceGate() {
  const sketch = path.join(active, 'Peristaltic_Pump_Software_v1.07.ino');
  check(blob(sketch) === sourceSha,
    'ACTIVE_SOURCE_CHANGED');
  check(blob(path.join(frozen, 'Peristaltic_Pump_Software_v1.06.ino')) === frozenSha,
    'FROZEN_SOURCE_CHANGED');
  for (const [file, sha] of Object.entries(headers)) {
    check(blob(path.join(active, file)) === sha && blob(path.join(frozen, file)) === sha,
      `HEADER_SHA_CHANGED ${file}`);
  }
  console.log('SOURCE_GATE=PASS; ACTIVE_V107_SOURCE_PINNED; FROZEN_V106_UNCHANGED');
  const serialMethods = [...fs.readFileSync(sketch, 'utf8').matchAll(/\bSerial\s*\.\s*([A-Za-z_]\w*)\s*\(/g)]
    .map(match => match[1]);
  check(serialMethods.includes('begin') && serialMethods.includes('read') &&
    serialMethods.includes('available') &&
    serialMethods.every(method => ['begin', 'read', 'available'].includes(method)),
    'SERIAL_SOURCE_USAGE_CHANGED');
  console.log('SERIAL_SOURCE_METHODS=begin,available,read; SERIAL_TX_API_CALLS=0; UART_UDRE_RUNTIME_COVERAGE=NOT_RUN');
}
function nmAddress(symbols, name) {
  const found = symbols.split(/\r?\n/).find(line => line.trim().endsWith(` ${name}`));
  check(found, `ELF_SYMBOL_MISSING ${name}`);
  const pieces = found.trim().split(/\s+/);
  check(/^[0-9a-fA-F]+$/.test(pieces[0]), `ELF_SYMBOL_ADDRESS_INVALID ${name}`);
  return Number.parseInt(pieces[0], 16);
}
function readResult(output) {
  const line = output.split(/\r?\n/).find(s => s.startsWith('SOFT06_RESULT '));
  check(line && output.includes('BOUNDED_SIM_SCENARIO=PASS'), 'SIM_RESULT_NOT_PASS');
  const fields = Object.fromEntries(line.slice('SOFT06_RESULT '.length).split(' ').map(item => item.split('=')));
  const number = key => {
    check(fields[key] && /^(?:0x[0-9a-fA-F]+|\d+)$/.test(fields[key]), `SIM_RESULT_MISSING ${key}`);
    return Number(fields[key]);
  };
  return { fields, number };
}
function readLcd(output) {
  const line = output.split(/\r?\n/).find(s => s.startsWith('SOFT07_LCD_RESULT '));
  check(line, 'SOFT07_LCD_REPORT_MISSING');
  const values = Object.fromEntries(line.slice('SOFT07_LCD_RESULT '.length).split(' ')
    .map(item => item.split('=')));
  const get = key => {
    check(values[key] && /^\d+$/.test(values[key]), `SOFT07_LCD_FIELD_MISSING ${key}`);
    return Number(values[key]);
  };
  return get;
}

let temp;
try {
  sourceGate();
  check(process.argv.length === 4,
    'USAGE: node v107-avr-stack-gate.cjs /path/16MHz.elf /path/8MHz.elf');
  for (let i = 0; i < elfs.length; i++) {
    check(sha256(path.resolve(process.argv[i+2])) === elfs[i].sha256,
      `ELF_PROFILE_OR_SHA_MISMATCH ${elfs[i].label}`);
  }
  const simavr = process.env.PERPOMPA_SIMAVR_DIR;
  check(simavr, 'NOT_RUN: PERPOMPA_SIMAVR_DIR must point to the pinned upstream checkout');
  const rev = run('git', ['-C', simavr, 'rev-parse', 'HEAD']).trim();
  check(rev === simavrSha, `SIMAVR_SOURCE_COMMIT_CHANGED ${rev}`);
  const cc = process.env.PERPOMPA_HOST_CC || 'gcc';
  const machine = run(cc, ['-dumpmachine']).trim();
  const objcopy = process.env.PERPOMPA_AVR_OBJCOPY || 'avr-objcopy';
  const nm = process.env.PERPOMPA_AVR_NM || 'avr-nm';
  const library = path.join(simavr, 'simavr', `obj-${machine}`, 'libsimavr.a');
  if (!fs.existsSync(library)) {
    run('make', ['-C', path.join(simavr, 'simavr'), 'libsimavr', '-j1']);
  }
  check(fs.statSync(library).size > 100000, 'SIMAVR_STATIC_LIBRARY_MISSING');
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'perpompa-soft06-'));
  const executable = path.join(temp, 'avr_stack_probe');
  run(cc, ['-O2', '-Wall', '-Wextra', '-Werror',
    '-I', path.join(simavr, 'simavr', 'sim'),
    path.join(__dirname, 'v107-avr-stack-probe.c'), library, '-lm', '-o', executable]);
  const classifier = run(executable, ['--self-test']);
  check(classifier.includes('SP_SAMPLER_CLASSIFIER=PASS') &&
    classifier.includes('NEGATIVE_INCOMPLETE_PAIR=CAUGHT') &&
    classifier.includes('NEGATIVE_DOUBLE_SPH=CAUGHT'), 'SP_CLASSIFIER_SELFTEST_FAILED');
  console.log('SP_CLASSIFIER=PASS; CLASSIFIER_NEGATIVES=2/2_CAUGHT');

  for (let i = 0; i < elfs.length; i++) {
    const profile = elfs[i];
    const elf = path.resolve(process.argv[i+2]);
    const image = path.join(temp, `${profile.label}.bin`);
    run(objcopy, ['-O', 'binary', '-j', '.text', '-j', '.data', elf, image]);
    check(fs.statSync(image).size === profile.flash, `AVR_IMAGE_SIZE_MISMATCH ${profile.label}`);
    const nmText = run(nm, ['--defined-only', elf]);
    const vectors = [13,16,18,19,24].map(n => nmAddress(nmText, `__vector_${n}`));
    const brkval = nmAddress(nmText, '__brkval') & 0xffff;
    const bssEnd = nmAddress(nmText, '_end') & 0xffff;
    const args = [image, String(profile.clock), '2000000',
      ...vectors.map(v => `0x${v.toString(16)}`),
      `0x${brkval.toString(16)}`, `0x${bssEnd.toString(16)}`];
    const output = run(executable, args);
    const { number } = readResult(output);
    check(number('clock') === profile.clock && number('instructions') === 2000000 &&
      number('cpu_state') === 2 && number('initial_sp') === 0x08ff &&
      number('min_completed_sp') === 0x07fc && number('high_writes') === 12 &&
      number('interim_skipped') === 11 && number('completed_pairs') === 12 &&
      number('pending_pair') === 0 && number('invalid_sp') === 0 &&
      number('heap_collision') === 0 && number('injected_uart') === 20 &&
      number('uart_rx') === 20 && number('timer1') > 0 &&
      number('timer0') > 0 && number('twi') > 0 &&
      number('highest_brkval') === 0x0674 && number('min_sim_heap_gap') === 417,
    `BOUNDED_SIM_OBSERVATION_CHANGED ${profile.label}`);
    console.log(`${profile.label}_BOUNDED_SIM=PASS INSTRUCTIONS=2000000 MIN_COMPLETED_SP=0x07fc SIM_HEAP_GAP_OBSERVED_MIN=417 UART_RX=20/20 TIMER1_ISR=${number('timer1')} TIMER0_ISR=${number('timer0')} TWI_ISR=${number('twi')} UART_UDRE_ISR=${number('uart_udre')} SPH_SPL_PAIRS=${number('completed_pairs')}`);

    // SOFT-07: a minimal PCF8574-like I2C ACK/latch stand-in opens the LCD
    // software success path; it does NOT model a real I2C backpack or display.
    const lcdAddr = nmAddress(nmText, 'lcd_init_ok') & 0xffff;
    const extended = [image, String(profile.clock), '4000000',
      ...vectors.map(v => `0x${v.toString(16)}`),
      `0x${brkval.toString(16)}`, `0x${bssEnd.toString(16)}`];
    const virtualResult = run(executable, [...extended, '--virtual-lcd', `0x${lcdAddr.toString(16)}`]);
    const extendedSP = readResult(virtualResult).number;
    const lcd = readLcd(virtualResult);
    const expectedSp = profile.label === '16MHz' ? 0x07ce : 0x07c4;
    const expectedGap = profile.label === '16MHz' ? 346 : 336;
    check(extendedSP('instructions') === 4000000 && extendedSP('min_completed_sp') === expectedSp &&
      extendedSP('min_sim_heap_gap') === expectedGap && extendedSP('completed_pairs') === 30 &&
      extendedSP('interim_skipped') === 29 && extendedSP('pending_pair') === 0 &&
      extendedSP('invalid_sp') === 0 && extendedSP('heap_collision') === 0 &&
      extendedSP('injected_uart') === 20 && extendedSP('uart_rx') === 20 &&
      extendedSP('uart_udre') === 0 && extendedSP('twi') === 474 &&
      lcd('ready') === 1 && lcd('i2c_starts') === 90 &&
      lcd('i2c_address_acks') === 83 && lcd('i2c_data_acks') === 291 &&
      lcd('i2c_reads') === 3 && lcd('eeprom_changed') === 0,
    `SOFT07_VIRTUAL_LCD_OBSERVATION_CHANGED ${profile.label}`);

    const negative = cp.spawnSync(executable,
      [...extended, '--virtual-lcd-nack', `0x${lcdAddr.toString(16)}`],
      { encoding:'utf8', timeout:180000, maxBuffer:8*1024*1024 });
    check(!negative.error && negative.status === 2 &&
      negative.stderr.includes('SOFT07_VIRTUAL_LCD_SCENARIO=FAIL_OR_NOT_RUN') &&
      readLcd(negative.stdout)('ready') === 0 &&
      readLcd(negative.stdout)('i2c_address_acks') === 0,
    `SOFT07_NEGATIVE_NACK_NOT_CAUGHT ${profile.label}`);
    console.log(`${profile.label}_VIRTUAL_LCD_SIM=PASS LCD_READY=1 TWI_ISR=${extendedSP('twi')} MIN_COMPLETED_SP=0x${expectedSp.toString(16)} MIN_MODEL_HEAP_GAP=${expectedGap} EEPROM_CHANGED=0 UART_UDRE_ISR=0 LCD_NACK_NEGATIVE=CAUGHT`);
  }
  console.log(`SOFT06_BOUNDED_AVR_SIM=2/2 PASS; SOURCE_SHA=${sourceSha}; SIMAVR_COMMIT=${simavrSha}`);
  console.log('SOFT07_VIRTUAL_LCD_SIM=2/2 PASS; LCD_NACK_NEGATIVES=2/2 CAUGHT; EEPROM_SAVE_PATH=NOT_RUN; UART_UDRE_SOURCE_NOT_REFERENCED');
  console.log('ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN; REAL_STACK_PEAK=NOT_RUN; EEPROM_POWER_CUT=NOT_RUN; G01_G10=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
} catch (error) {
  console.error(`SOFT06_AVR_SIM_GATE=FAIL_OR_NOT_RUN ${error.message}`);
  process.exitCode = 2;
} finally {
  if (temp) fs.rmSync(temp, { recursive: true, force: true });
}
