#!/usr/bin/env node
'use strict';
// SOFT-05: inspect already-built, source-pinned AVR ELFs. Inventory only:
// NOT a complete interrupt call-path proof, stack high-water mark or hardware test.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const active = path.resolve(__dirname, '..');
const frozen = path.resolve(active, '..', 'Peristaltic_Pump_Software_v1.06');
const sourceSha = '42ee8972a71a08c810d5e67ef7ab039053ba32a6';
const frozenSha = '957f963c1d4f59a04f18a896e9f6c92890061a49';
const headers = {
  'hw-setup-profile.h': '4e4bcc7e13730917c436137edd3ce56d6c09d09e',
  'hw-setup-runtime.h': '574920f1228bc7db9237a816a3a6fab7dce85eb2',
  'p0-02-usb-parser.h': 'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
  'p0-04-settings-store.h': '566dd4cdd43685e45998ec75029a71c9e367e3eb',
  'p004-migration-guard-candidate.h': 'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
  'v2-parser.h': '1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
// Exact ELFs observed from isolated Arduino CLI 1.6.0 + arduino:avr 1.8.8
// with the dependency pins described in AVR_ACCEPTANCE.md on 2026-11-28.
const profileElfs = {
  '16MHz': { sha256: '6cc21e2d61d7327b223760f40845122fe6b569d3c3d098bdc6b58fac6355449f', flash: 26992 },
  '8MHz': { sha256: 'e258f3c1c865e86c257c11b937e7fca8ebdb1841576e17ec747e38c48913b01c', flash: 26988 }
};
// ATmega328P iom328p.h vector numbers, checked against installed AVR libc.
const activeVectors = new Map([
  [13, 'TIMER1_OVF'], [16, 'TIMER0_OVF'], [18, 'USART_RX'],
  [19, 'USART_UDRE'], [24, 'TWI']
]);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function gitBlob(file) {
  const bytes = fs.readFileSync(file);
  return crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function execute(executable, args) {
  const result = cp.spawnSync(executable, args, { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  assert(!result.error && result.status === 0, `TOOL_FAILED ${executable}: ${result.error?.message || result.stderr}`);
  return result.stdout;
}
function verifySource() {
  assert(gitBlob(path.join(active, 'Peristaltic_Pump_Software_v1.07.ino')) === sourceSha,
    'SOURCE_SHA_MISMATCH');
  assert(gitBlob(path.join(frozen, 'Peristaltic_Pump_Software_v1.06.ino')) === frozenSha,
    'FROZEN_SOURCE_SHA_MISMATCH');
  for (const [name, sha] of Object.entries(headers)) {
    assert(gitBlob(path.join(active, name)) === sha && gitBlob(path.join(frozen, name)) === sha,
      `HEADER_SHA_MISMATCH ${name}`);
  }
}
function analyzeSymbols(nmText) {
  const symbols = new Map();
  for (const line of nmText.split(/\r?\n/)) {
    const found = line.match(/^([0-9a-fA-F]+)\s+([A-Za-z])\s+(__bad_interrupt|__vector_\d+)$/);
    if (!found) continue;
    assert(!symbols.has(found[3]), `DUPLICATE_SYMBOL ${found[3]}`);
    symbols.set(found[3], { address: Number.parseInt(found[1], 16), type: found[2] });
  }
  const bad = symbols.get('__bad_interrupt');
  assert(bad && bad.type === 'T', 'BAD_INTERRUPT_HANDLER_MISSING');
  for (let vector = 1; vector <= 25; vector += 1) {
    const name = `__vector_${vector}`;
    const symbol = symbols.get(name);
    assert(symbol, `VECTOR_MISSING ${name}`);
    if (activeVectors.has(vector)) {
      assert(symbol.type === 'T' && symbol.address !== bad.address, `ACTIVE_ISR_MISSING ${name}`);
    } else {
      assert(symbol.type === 'W' && symbol.address === bad.address, `UNEXPECTED_ACTIVE_ISR ${name}`);
    }
  }
  assert([...symbols.keys()].filter(k => /^__vector_/.test(k)).length === 25,
    'UNEXPECTED_VECTOR_COUNT');
  return { active: [...activeVectors.entries()].map(([vector, name]) => `${vector}:${name}`),
    eepromReady: 'DEFAULT_WEAK_ALIAS' };
}
function analyzeSizes(sizeText, expectedFlash) {
  function section(name) {
    const line = sizeText.split(/\r?\n/).find(s => s.trim().startsWith(`${name} `));
    assert(line, `SECTION_MISSING ${name}`);
    const parts = line.trim().split(/\s+/);
    assert(parts[0] === name && /^\d+$/.test(parts[1]), `SECTION_INVALID ${name}`);
    return Number(parts[1]);
  }
  const flash = section('.text') + section('.data');
  const sram = section('.data') + section('.bss');
  assert(flash === expectedFlash, `FLASH_CHANGED ${flash}`);
  assert(sram === 1371, `STATIC_SRAM_CHANGED ${sram}`);
  return { flash, sram, staticFree: 2048 - sram };
}
function timer1UsesIndirectCallback(disassembly) {
  const start = disassembly.search(/^[0-9a-f]+ <__vector_13>:/m);
  assert(start >= 0, 'TIMER1_DISASSEMBLY_MISSING');
  const remaining = disassembly.slice(start);
  const headerEnd = remaining.indexOf('\n');
  const tail = remaining.slice(headerEnd + 1);
  const followingSymbol = tail.search(/^[0-9a-f]+ <[^>]+>:/m);
  const body = followingSymbol < 0 ? tail : tail.slice(0, followingSymbol);
  assert(/\bicall\b/.test(body), 'TIMER1_INDIRECT_CALLBACK_CHANGED');
}
function selfTest() {
  const rows = ['00000290 T __bad_interrupt'];
  for (let vector = 1; vector <= 25; vector += 1) {
    rows.push(activeVectors.has(vector)
      ? `${(0x300 + 4 * vector).toString(16).padStart(8, '0')} T __vector_${vector}`
      : `00000290 W __vector_${vector}`);
  }
  const positive = rows.join('\n');
  assert(analyzeSymbols(positive).active.length === 5, 'SELFTEST_POSITIVE_FAILED');
  for (const [label, sample] of [
    ['EEPROM_ISR_MUTANT', positive.replace('00000290 W __vector_22', '00000300 T __vector_22')],
    ['TIMER1_LOST', positive.replace(/^[^\n]+ __vector_13$/m, '00000290 W __vector_13')],
    ['VECTOR_MISSING', positive.replace(/^[^\n]+ __vector_24$/m, '')]
  ]) {
    let rejected = false;
    try { analyzeSymbols(sample); } catch (_) { rejected = true; }
    assert(rejected, `SELFTEST_MUTANT_NOT_CAUGHT ${label}`);
  }
  console.log('ISR_INVENTORY_CLASSIFIER_SELFTEST=1/1 PASS; NEGATIVE_MUTANTS=3/3 CAUGHT');
}

try {
  verifySource();
  selfTest();
  if (process.argv.length === 3 && process.argv[2] === '--self-test') {
    console.log('ELF_INSPECTION=NOT_RUN; STACK_PEAK=NOT_RUN; RELEASE_BLOCKED');
  } else {
    assert(process.argv.length === 4, 'USAGE: node v107-avr-isr-inventory.cjs /path/16MHz.elf /path/8MHz.elf');
    const nm = process.env.PERPOMPA_AVR_NM || 'avr-nm';
    const size = process.env.PERPOMPA_AVR_SIZE || 'avr-size';
    const objdump = process.env.PERPOMPA_AVR_OBJDUMP || 'avr-objdump';
    let count = 0;
    for (const [profile, expected] of Object.entries(profileElfs)) {
      const elf = path.resolve(process.argv[profile === '16MHz' ? 2 : 3]);
      assert(sha256(elf) === expected.sha256, `ELF_SHA256_MISMATCH ${profile}`);
      const vectors = analyzeSymbols(execute(nm, ['--defined-only', elf]));
      const measured = analyzeSizes(execute(size, ['-A', elf]), expected.flash);
      timer1UsesIndirectCallback(execute(objdump, ['-d', elf]));
      console.log(`${profile}_ELF_ISR_INVENTORY=PASS SHA256=${expected.sha256} ACTIVE=${vectors.active.join(',')} EE_READY=${vectors.eepromReady} FLASH=${measured.flash} STATIC_SRAM=${measured.sram} STATIC_FREE=${measured.staticFree} TIMER1_INDIRECT_CALL=SEEN`);
      count += 1;
    }
    assert(count === 2, 'ELF_PROFILE_COUNT_MISMATCH');
    console.log(`ELF_ISR_INVENTORY=2/2 PASS; SOURCE_SHA=${sourceSha}; FROZEN_V106_SHA=${frozenSha}`);
    console.log('ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN; REAL_STACK_PEAK=NOT_RUN; EEPROM_POWER_CUT=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
  }
} catch (error) {
  console.error(`SOFT05_ISR_INVENTORY=FAIL_OR_NOT_RUN ${error.message}`);
  process.exitCode = 2;
}
