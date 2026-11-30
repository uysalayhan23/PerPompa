#!/usr/bin/env node
'use strict';
// Current-source AVR compile gate (SOFT-04 baseline; SOFT-14R revision).
// No upload, Actions, hardware, or firmware edits.
// Requires a separately installed, pinned Arduino CLI/core/libraries toolchain.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const active = path.resolve(__dirname, '..');
const frozen = path.resolve(active, '..', 'Peristaltic_Pump_Software_v1.06');
const sourceSha = '1ca53e176c34234ddb422caa1ba367ef6bedebe6';
const frozenSha = '957f963c1d4f59a04f18a896e9f6c92890061a49';
const headers = {
  'hw-setup-profile.h': '4e4bcc7e13730917c436137edd3ce56d6c09d09e',
  'hw-setup-runtime.h': '574920f1228bc7db9237a816a3a6fab7dce85eb2',
  'p0-02-usb-parser.h': 'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
  'p0-04-settings-store.h': '566dd4cdd43685e45998ec75029a71c9e367e3eb',
  'p004-migration-guard-candidate.h': 'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
  'v2-parser.h': '1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const pinnedClickEncoder = {
  'ClickEncoder.h': '975c74c3676b3e24c6963f57b80bf8bab7c2f1ede6b20f60593c3a08712ea367',
  'ClickEncoder.cpp': '680aa659da23951f562a772c6e8950ed63779f6a1130b6d29c54bec9dc99ef3b'
};

function blob(file) {
  const buffer = fs.readFileSync(file);
  return crypto.createHash('sha1').update(`blob ${buffer.length}\0`).update(buffer).digest('hex');
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function checked(condition, message) {
  if (!condition) throw new Error(message);
}
function run(executable, args) {
  const outcome = cp.spawnSync(executable, args, {
    encoding: 'utf8', timeout: 180000, maxBuffer: 4 * 1024 * 1024
  });
  if (outcome.error) throw new Error(`${args[0]} ${outcome.error.message}`);
  checked(outcome.status === 0, `${args[0]} EXIT=${outcome.status}\n${outcome.stderr}\n${outcome.stdout}`);
  return `${outcome.stdout}\n${outcome.stderr}`;
}

let temp;
try {
  const sketch = path.join(active, 'Peristaltic_Pump_Software_v1.07.ino');
  const frozenSketch = path.join(frozen, 'Peristaltic_Pump_Software_v1.06.ino');
  checked(blob(sketch) === sourceSha && blob(frozenSketch) === frozenSha,
    'SOURCE_SHA_OR_FROZEN_REFERENCE_CHANGED');
  for (const [file, sha] of Object.entries(headers)) {
    checked(blob(path.join(active, file)) === sha && blob(path.join(frozen, file)) === sha,
      `HEADER_SHA_CHANGED ${file}`);
  }
  console.log(`SOURCE_GATE=PASS ${sourceSha}; FROZEN_V106_REFERENCE=UNCHANGED`);

  const cli = process.env.PERPOMPA_ARDUINO_CLI || 'arduino-cli';
  const clickEncoder = process.env.PERPOMPA_CLICKENCODER_DIR;
  const configDir = process.env.PERPOMPA_ARDUINO_CONFIG_DIR;
  checked(clickEncoder, 'NOT_RUN: set PERPOMPA_CLICKENCODER_DIR to pinned 0xPIT/encoder checkout');
  for (const [file, sha] of Object.entries(pinnedClickEncoder)) {
    checked(sha256(path.join(clickEncoder, file)) === sha, `CLICKENCODER_SHA_CHANGED ${file}`);
  }
  const baseArgs = configDir ? ['--config-dir', configDir] : [];
  const version = run(cli, [...baseArgs, 'version']);
  checked(/Version:\s*1\.6\.0\b/.test(version), 'ARDUINO_CLI_VERSION_NOT_PINNED_1.6.0');
  const cores = run(cli, [...baseArgs, 'core', 'list']);
  checked(/^arduino:avr\s+1\.8\.8\s/m.test(cores), 'ARDUINO_AVR_CORE_NOT_PINNED_1.8.8');
  const libraries = run(cli, [...baseArgs, 'lib', 'list']);
  checked(/^hd44780\s+1\.3\.2\s/m.test(libraries), 'HD44780_NOT_PINNED_1.3.2');
  checked(/^TimerOne\s+1\.1\.1\s/m.test(libraries), 'TIMERONE_NOT_PINNED_1.1.1');
  checked(/^ClickEncoder\s/m.test(libraries), 'CLICKENCODER_NOT_INSTALLED');
  console.log('TOOLCHAIN_GATE=PASS CLI=1.6.0 AVR_CORE=1.8.8 HD44780=1.3.2 TIMERONE=1.1.1 CLICKENCODER_SHA=PINNED');

  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'perpompa-v107-avr-'));
  const results = [];
  for (const [label, cpu] of [['16MHz', '16MHzatmega328'], ['8MHz', '8MHzatmega328']]) {
    const output = run(cli, [
      ...baseArgs, 'compile', '--fqbn', `arduino:avr:pro:cpu=${cpu}`,
      '--build-path', path.join(temp, label), '--warnings', 'all',
      '--libraries', path.dirname(clickEncoder), active
    ]);
    const flash = output.match(/Sketch uses (\d+) bytes[^\n]*Maximum is (\d+) bytes/);
    const memory = output.match(/Global variables use (\d+) bytes[^\n]*leaving (\d+) bytes[^\n]*Maximum is (\d+) bytes/);
    checked(flash && memory, `SIZE_REPORT_MISSING ${label}`);
    const flashBytes = Number(flash[1]), flashMax = Number(flash[2]);
    const staticSram = Number(memory[1]), staticFree = Number(memory[2]), sramMax = Number(memory[3]);
    checked(flashBytes <= flashMax && staticSram <= sramMax && staticSram + staticFree === sramMax,
      `MEMORY_LIMIT_FAIL ${label}`);
    const warningCount = (output.match(/warning:/g) || []).length;
    results.push({ label, flashBytes, flashMax, staticSram, staticFree, sramMax, warningCount });
    console.log(`${label}_AVR_COMPILE=PASS FLASH=${flashBytes}/${flashMax} SRAM=${staticSram}/${sramMax} STATIC_FREE=${staticFree} WARNINGS=${warningCount}`);
  }
  console.log(`AVR_COMPILE=2/2 PASS; SOURCE_SHA=${sourceSha}`);
  console.log('WARNINGS=REVIEW; ALL_ISR_STACK_PEAK=NOT_RUN; EEPROM_PHYSICAL=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
} catch (error) {
  console.error(`V107_CURRENT_AVR_COMPILE_GATE=FAIL_OR_NOT_RUN ${error.message}`);
  process.exitCode = 2;
} finally {
  if (temp) fs.rmSync(temp, { recursive: true, force: true });
}
