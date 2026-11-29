#!/usr/bin/env node
'use strict';
// New v1.07 host-only full-sketch safety regression: no Actions, device, upload, or AVR claim.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const target = path.resolve(__dirname, '..');
const sketchFile = path.join(target, 'Peristaltic_Pump_Software_v1.07.ino');
const bytes = fs.readFileSync(sketchFile);
const sha = crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const sourceSha = '1ca53e176c34234ddb422caa1ba367ef6bedebe6';
if (sha !== sourceSha) {
  console.error('SOURCE_CHANGED: v1.07 source SHA gate BLOCKED', sha);
  process.exit(2);
}

const raw = bytes.toString('utf8').replace(/\r\n/g, '\n');
const testHeader = fs.readFileSync(path.join(__dirname, 'v107-native-host.hpp'), 'utf8');
const testCases = fs.readFileSync(path.join(__dirname, 'v107-native-cases.inc'), 'utf8');
const prototypes = [...raw.matchAll(/^(?:void|boolean|bool|int8_t|long|int)\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)\s*\{/gm)]
  .map(hit => `${hit[0].slice(0, hit[0].indexOf('{')).trim()};`).join('\n');
const cases = [
  'locked_idle', 'hw_locked', 'ready_idle', 'witness_damaged', 'partial_slot',
  'lcd_fail_closed', 'local_stop',
  'usb_stop', 'usb_stale_after_save', 'usb_entry_quarantine', 'usb_entry_rollover', 'usb_bad_crc', 'usb_trailing_data', 'usb_stop_same_batch',
  'usb_zero_rate', 'usb_overflow', 'usb_budget_31', 'usb_budget_32',
  'usb_budget_33', 'usb_budget_63', 'usb_budget_stop_order', 'usb_budget_fresh',
  'usb_budget_whitespace',
  'usb_irq_window_race', 'usb_timeout',
  'remote_boot_low', 'remote_hold_lcd_release', 'remote_pulse_lcd_release',
  'remote_menu_selection_guard',
  'remote_pulse_lcd_close', 'remote_pulse_lcd_bounce', 'remote_pulse_lcd_overflow',
  'remote_hold_to_pulse_no_replay', 'remote_pulse_to_hold_high_stop',
  'remote_pulse_boot_low_irq', 'remote_pulse_overflow_rearm',
  'remote_pulse_stop', 'remote_debounce',
  'remote_hold_stress', 'usb_sequence_stress', 'remote_stale_click',
  'remote_dose_hold_latch', 'remote_dose_hw_inhibit', 'dose_finish'
];
const mutations = [
  {
    name: 'REMOTE_MENU_SELECTION_GUARD_REMOVED',
    before: 'if (in_menu || in_action || hwUiActive || menu_number_1 != 0) return;',
    after: 'if (in_menu || in_action || hwUiActive) return;',
    caughtBy: 'remote_menu_selection_guard'
  },
  {
    name: 'MODE_CHANGE_REPLAYS_STALE_HOLD_EDGE',
    before: 'remote_pulse_irq_pending = 0;\n      remote_pulse_irq_overflow = false;\n      remote_stable_state = remote_pulse_irq_stable;',
    after: 'remote_pulse_irq_pending = 1;\n      remote_pulse_irq_overflow = false;\n      remote_stable_state = remote_pulse_irq_stable;',
    caughtBy: 'remote_hold_to_pulse_no_replay'
  },
  {
    name: 'MODE_CHANGE_REMOTE_STOP_BYPASSED',
    before: 'if (remote_started){\n      remote_stop();\n      hwForceIdle();\n    }',
    after: 'if (false && remote_started){\n      remote_stop();\n      hwForceIdle();\n    }',
    caughtBy: 'remote_pulse_to_hold_high_stop'
  },
  {
    name: 'PULSE_ISR_LOW_EVENT_DROPPED',
    before: 'if (remote_pulse_irq_pending < 3) ++remote_pulse_irq_pending;',
    after: 'if (false && remote_pulse_irq_pending < 3) ++remote_pulse_irq_pending;',
    caughtBy: 'remote_pulse_lcd_close'
  },
  {
    name: 'PULSE_ISR_DEBOUNCE_BYPASSED',
    before: '(uint32_t)(now - remote_pulse_irq_change_ms) >= REMOTE_DEBOUNCE_MS',
    after: 'true',
    caughtBy: 'remote_pulse_lcd_bounce'
  },
  {
    name: 'HOLD_LCD_RELEASE_POST_START_GUARD_REMOVED',
    before: 'if (menu[10].value == REMOTE_HOLD && digitalRead(REMOTE_PIN) != LOW){',
    after: 'if (false && menu[10].value == REMOTE_HOLD && digitalRead(REMOTE_PIN) != LOW){',
    caughtBy: 'remote_hold_lcd_release'
  },
  {
    name: 'PULSE_WRONGLY_INHIBITED_ON_LCD_RELEASE',
    before: 'if (menu[10].value == REMOTE_HOLD && digitalRead(REMOTE_PIN) != LOW){',
    after: 'if (digitalRead(REMOTE_PIN) != LOW){',
    caughtBy: 'remote_pulse_lcd_release'
  },
  {
    name: 'USB_ENTRY_MILLIS_WRAP_BROKEN',
    before: '(uint32_t)(millis()-usbEntryGuardStartMs)>=5UL',
    after: 'millis()>=usbEntryGuardStartMs+5UL',
    caughtBy: 'usb_entry_rollover'
  },
  {
    name: 'USB_ENTRY_RECEIVE_QUARANTINE_DISABLED',
    before: 'if (usbEntryGuardActive) {',
    after: 'if (false && usbEntryGuardActive) {',
    caughtBy: 'usb_entry_quarantine'
  },
  {
    name: 'USB_ENTRY_BOTH_RX_BARRIERS_DISABLED',
    before: 'if (menu_number_1 == 9 && in_action) {',
    after: 'if (false && menu_number_1 == 9 && in_action) {',
    caughtBy: 'usb_stale_after_save'
  },
  {
    name: 'UART_BUDGET_OFF_BY_ONE',
    before: 'uint8_t budget=32;',
    after: 'uint8_t budget=31;',
    caughtBy: 'usb_budget_32'
  },
  {
    name: 'UART_BUDGET_OVERFLOW_DISABLED',
    before: 'if (!budget && Serial.available()) {',
    after: 'if (false && Serial.available()) {',
    caughtBy: 'usb_budget_33'
  },
  {
    name: 'UART_RX_WINDOW_RACE_REINTRODUCED',
    before: 'if (!budget && Serial.available()) {',
    after: 'if (Serial.available()) {',
    caughtBy: 'usb_irq_window_race'
  },
  {
    name: 'BYPASS_MIGRATION_AND_HW',
    before: 'return migrationBoot==p004_migration_candidate::kNewReady && hwSetup.permit(path,false);',
    after: 'return true;',
    caughtBy: 'locked_idle'
  },
  {
    name: 'SKIP_LCD_LOOP_GUARD',
    before: 'void loop() {\n  if (!lcd_init_ok) { hwForceIdle(); return; }',
    after: 'void loop() {\n  if (false) { hwForceIdle(); return; }',
    caughtBy: 'lcd_fail_closed'
  },
  {
    name: 'STOP_LEAVES_USB_RUNNING',
    before: 'void hwForceIdle(){digitalWrite(MOTOR_STEP_PIN,LOW);set_rng_running(false);usb_start=false;}',
    after: 'void hwForceIdle(){digitalWrite(MOTOR_STEP_PIN,LOW);set_rng_running(false);}',
    caughtBy: 'usb_stop'
  },
  {
    name: 'REMOTE_STOP_SKIPS_ACTION_EXIT',
    before: 'void remote_stop(){\n  if (in_action && menu_number_1 == 0){',
    after: 'void remote_stop(){\n  if (false && menu_number_1 == 0){',
    caughtBy: 'remote_hold_stress'
  },
  {
    name: 'STALE_PRE_STOP_CLICK_UNFILTERED',
    before: 'if (b == ClickEncoder::Clicked && menu_number_1 == 0 && !in_action &&\n    start_action_stop_seen && encoder_button_pending &&',
    after: 'if (false && b == ClickEncoder::Clicked && menu_number_1 == 0 && !in_action &&\n    start_action_stop_seen && encoder_button_pending &&',
    caughtBy: 'remote_stale_click'
  },
  {
    name: 'STALE_REMOTE_LATCH_BYPASSES_HW_INHIBIT',
    before: 'return migrationBoot==p004_migration_candidate::kNewReady && hwSetup.permit(path,false);',
    after: 'return migrationBoot==p004_migration_candidate::kNewReady &&\n    (remote_started || hwSetup.permit(path,false));',
    caughtBy: 'remote_dose_hw_inhibit'
  }
];

function sourceProgram(source) {
  // Arduino core/library interfaces are mocked. Six ORIGINAL local headers are compiled.
  const lines = source.replace(/^\s*#include\s*<[^>]+>[^\n]*$/gm, '');
  return testHeader + '\n#include "p0-02-usb-parser.h"\n' + prototypes + '\n' + lines + '\n' + testCases;
}
function run(command, args) {
  const result = cp.spawnSync(command, args, { encoding: 'utf8', timeout: 120000, maxBuffer: 1048576 });
  if (result.error) throw Error(`${command}: ${result.error.message}`);
  return result;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perpompa-v107-safety-'));
try {
  let passed = 0;
  let caught = 0;
  for (const hz of [8000000, 16000000]) {
    for (const optimization of ['O0', 'O2']) {
    for (const [name, source, tests, mutant] of [
      ['CURRENT', raw, cases, false],
      ...mutations.map(mutation => {
        const count = raw.split(mutation.before).length - 1;
        if (count !== 1) throw Error(`MUTATION_ANCHOR_${mutation.name}=${count}`);
        return [mutation.name, raw.replace(mutation.before, mutation.after), [mutation.caughtBy], true];
      })
    ]) {
      const cpp = path.join(tmp, `${name}-${hz}-${optimization}.cpp`);
      const exe = path.join(tmp, `${name}-${hz}-${optimization}`);
      fs.writeFileSync(cpp, sourceProgram(source));
      const compile = run(process.env.CXX || 'g++', [
        '-std=c++17', `-${optimization}`, '-Wno-unused-parameter',
        '-fsanitize=undefined,float-cast-overflow', '-fno-sanitize-recover=all',
        `-DF_CPU=${hz}UL`, '-I', target, cpp, '-o', exe
      ]);
      if (compile.status !== 0) throw Error(`COMPILE_FAIL ${name}/${hz}/${optimization}\n${compile.stderr}`);
      for (const test of tests) {
        const outcome = run(exe, [test]);
        if (!mutant && outcome.status !== 0) throw Error(`FAIL ${hz}/${optimization}/${test}\n${outcome.stdout}${outcome.stderr}`);
        if (mutant && outcome.status !== 2) throw Error(`MUTANT_NOT_CAUGHT ${name}/${hz}/${optimization}/${test}\n${outcome.stdout}${outcome.stderr}`);
        if (mutant) ++caught; else ++passed;
      }
      if (!mutant) {
        // Each cut is an immediate-write HOST model only. It cannot prove EEPROM
        // EEPE busy duration, torn-byte power failures, or hardware endurance.
        for (let cut = 0; cut <= 31; ++cut) {
          const outcome = run(exe, ['eeprom_cut', String(cut)]);
          if (outcome.status !== 0) throw Error(`EEPROM_HOST_CUT_FAIL ${hz}/${optimization}/${cut} status=${outcome.status} signal=${outcome.signal}\n${outcome.stdout}${outcome.stderr}`);
          ++passed;
        }
      }
    }
    }
  }
  console.log(`V107_FULL_SOURCE_NATIVE_GCC_8_16_O0_O2=${passed}/${(cases.length + 32) * 4} PASS`);
  console.log(`V107_EEPROM_HOST_CUT_SUBSET=128/128 PASS; IMMEDIATE_WRITE_MODEL_ONLY`);
  console.log(`V107_NEGATIVE_MUTANTS=${caught}/${mutations.length * 4} DETECTED`);
  console.log(`SOURCE_SHA=${sha}; AVR_COMPILE=NOT_RUN; REAL_TIMING=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED`);
} catch (error) {
  console.error(`V107_SOFTWARE_GATE=FAIL ${error.message}`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
