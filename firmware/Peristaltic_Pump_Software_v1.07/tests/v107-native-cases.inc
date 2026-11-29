// Tests execute the ACTUAL source setup()/loop() with explicitly mocked peripherals.
// One process per scenario avoids sharing simulated reset state between tests.
static int checks = 0;
void check(bool condition, const char* message) {
  if (!condition) {
    fprintf(stderr, "V107_NATIVE_FAIL %s\n", message);
    exit(2);
  }
  ++checks;
}

void boot(bool migrated, bool hwReady, bool bootLow = false, bool lcdWorks = true,
          bool remoteHold = false, bool witnessDamaged = false, bool partialSlot = false) {
  EEPROM.reset();
  memset(hostPins, 0, sizeof(hostPins));
  hostPins[2] = HIGH;
  hostPins[5] = bootLow ? LOW : HIGH;
  hostMs = 200;
  hostUs = 0;
  hostStepRises = 0;
  hostLcdBeginOk = lcdWorks;
  hostReleaseD5DuringLcdPrint = false;
  hostPulseDuringLcdPrint = false;
  hostPulseHighGapMs = 40;
  hostPulseBurstCount = 1;
  Serial.inject("");
  if (migrated) {
    int values[perpompa_p004::kItems] = {};
    values[1] = 10;
    values[3] = 50;
    values[6] = 1;
    values[7] = 5000;
    values[10] = remoteHold ? REMOTE_HOLD : REMOTE_PULSE;
    check(migrationGate.save(values, true), "genuine new-record seed");
  }
  if (witnessDamaged) EEPROM.write(p004_migration_candidate::kWitnessA, 0x11);
  if (partialSlot) EEPROM.write(perpompa_p004::kSlotA, 0x11);
  if (hwReady) {
    hwSetup.boot();
    check(hwSetup.enter(true, true, true), "HW setup opened");
    check(hwSetup.chooseBoard(F_CPU == 16000000UL ?
      perpompa_hw::kProMini5V16MHz : perpompa_hw::kProMini3V3_8MHz), "board selected");
    check(hwSetup.nextPage() && hwSetup.nextPage(), "HW confirmation page");
    check(hwSetup.confirmAndSave(true, true, true, true), "genuine HW record seed");
  }
  setup();
  check(hostStepRises == 0 && hostPins[7] == LOW, "no STEP on boot");
  check(hostPins[A0] == LOW && !rng_running, "no RNG on boot");
  check(!in_action && !usb_start, "no saved motion resumes");
}

void tick(unsigned long advanceMs = 2) {
  loop();
  // The real TimerOne ISR runs once per millisecond, even while loop waits.
  for (unsigned long i = 0; i < advanceMs; ++i){ ++hostMs; Timer1.fire(); }
}

std::string usbPumpFrame() {
  const std::string content = "@2|p|1000|0";
  const uint16_t crc = p003v2::Parser::checksum(content.c_str(), content.size());
  char hex[8];
  snprintf(hex, sizeof(hex), "%04X", crc);
  return content + "|" + hex + "\n";
}

int main(int argc, char** argv) {
  if (argc < 2 || argc > 3) return 4;
  std::string test = argv[1];
  if (argc == 3 && test != "eeprom_cut") return 4;
  if (test == "locked_idle") {
    boot(false, false);
    menu_number_1 = 0;
    menu[6].value = 1;
    delay_us = 625;
    in_action = true;
    tick();
    check(hostStepRises == 0 && hostPins[7] == LOW, "unmigrated EEPROM denies START");
    check(!rng_running && !in_action, "locked START returns idle");
  } else if (test == "hw_locked") {
    boot(true, false);
    menu_number_1 = 0;
    menu[6].value = 1;
    delay_us = 625;
    in_action = true;
    tick();
    check(hostStepRises == 0 && !rng_running, "unconfirmed HW denies STEP");
  } else if (test == "ready_idle") {
    boot(true, true);
    check(migrationBoot == p004_migration_candidate::kNewReady, "migration ready");
    check(hwSetup.permit(perpompa_hw::kLocalPump, false), "HW permit ready");
    tick(); tick();
    check(hostStepRises == 0 && !rng_running, "authorized record alone cannot START");
  } else if (test == "witness_damaged") {
    boot(true, true, false, true, false, true);
    check(migrationBoot == p004_migration_candidate::kLocked, "damaged witness locks migration");
    menu_number_1 = 0;
    menu[6].value = 1;
    delay_us = 625;
    in_action = true;
    tick();
    check(hostStepRises == 0 && !rng_running, "damaged witness denies STEP");
  } else if (test == "partial_slot") {
    boot(false, true, false, true, false, false, true);
    check(migrationBoot == p004_migration_candidate::kLocked, "partial virgin slot is locked");
    menu_number_1 = 0;
    menu[6].value = 1;
    delay_us = 625;
    in_action = true;
    tick();
    check(hostStepRises == 0 && !rng_running, "partial slot denies STEP");
  } else if (test == "lcd_fail_closed") {
    boot(true, true, false, false);
    check(!lcd_init_ok, "LCD init failure observed");
    menu_number_1 = 0;
    menu[6].value = 1;
    delay_us = 625;
    in_action = true;
    tick();
    check(hostStepRises == 0 && hostPins[7] == LOW, "LCD failure denies movement");
    check(!rng_running, "LCD failure denies RNG signal");
  } else if (test == "local_stop") {
    boot(true, true);
    menu_number_1 = 0;
    menu[6].value = 1;
    delay_us = 625;
    encoder->button = ClickEncoder::Clicked;
    tick();
    check(hostStepRises == 1 && in_action && rng_running, "local START makes one step");
    encoder->button = ClickEncoder::Clicked;
    tick();
    check(hostStepRises == 1 && !in_action && !rng_running, "local STOP adds no step");
    check(hostPins[7] == LOW && hostPins[A0] == LOW, "local STOP outputs idle");
  } else if (test == "usb_stale_after_save") {
    boot(true, true);
    menu_number_1 = 8;
    in_action = true;
    Serial.inject(usbPumpFrame()); // arrives during a non-USB EEPROM save
    tick(); // actual case 8 save and exit; UART RX remains unread
    check(!in_action && !usb_start && !rng_running && hostStepRises == 0,
          "non-USB save remains motor idle");
    check(Serial.available() > 0, "pre-USB UART frame was buffered while saving");
    menu_number_1 = 9; // operator navigates from Save Settings to USB
    encoder->button = ClickEncoder::Clicked; // fresh click opens USB action
    tick();
    check(hostStepRises == 0 && !usb_start && !rng_running,
          "USB entry must not replay pre-entry UART START");
    tick(5); tick(); // allow the entry RX quarantine to expire before fresh START
    Serial.inject(usbPumpFrame()); // genuinely new command after USB entry
    tick();
    check(hostStepRises == 1 && usb_start && rng_running,
          "fresh post-entry UART START must remain accepted");
    Serial.inject("x");tick();
    check(hostStepRises == 1 && !usb_start && !rng_running,
          "fresh post-entry STOP returns to safe idle");
  } else if (test == "usb_entry_quarantine") {
    boot(true, true);
    menu_number_1 = 9;
    encoder->button = ClickEncoder::Clicked;
    tick();
    check(in_action && usbEntryGuardActive && !usb_start,
          "opening USB starts a bounded receive quarantine");
    Serial.inject(usbPumpFrame()); // in-flight or immediate-entry command
    tick(5);
    check(hostStepRises == 0 && !usb_start && !rng_running,
          "a command delivered during USB entry must be discarded");
    tick(); // first eligible turn only arms; cannot replay the discarded frame
    check(!usbEntryGuardActive && hostStepRises == 0 && !usb_start,
          "quarantine ends without replay after enough elapsed time");
    Serial.inject(usbPumpFrame());tick();
    check(hostStepRises == 1 && usb_start && rng_running,
          "a new START after entry quarantine remains accepted");
    Serial.inject("x");tick();
    check(hostStepRises == 1 && !usb_start && !rng_running,
          "STOP after a newly accepted START leaves safe idle");
  } else if (test == "usb_entry_rollover") {
    boot(true, true);
    hostMs = UINT32_MAX-2u; // test-only 32-bit millis() rollover setup
    menu_number_1=9;
    encoder->button=ClickEncoder::Clicked;
    loop();
    check(in_action && usbEntryGuardActive &&
          (uint32_t)usbEntryGuardStartMs==UINT32_MAX-2u,
          "USB entry arms on the last milliseconds before wrap");
    hostMs=UINT32_MAX-1u;
    Serial.inject(usbPumpFrame());loop();
    check(usbEntryGuardActive && !usb_start && hostStepRises==0,
          "an old START is dropped before millis wraps");
    hostMs=0;loop();
    check(usbEntryGuardActive && !usb_start && hostStepRises==0,
          "guard holds for less than five modular milliseconds");
    hostMs=2;loop();
    check(!usbEntryGuardActive && !usb_start && hostStepRises==0,
          "guard releases at five elapsed modular milliseconds");
    Serial.inject(usbPumpFrame());loop();
    check(usb_start && rng_running && hostStepRises==1,
          "post-rollover fresh START is accepted");
    Serial.inject("x");loop();
    check(!usb_start && !rng_running && hostStepRises==1,
          "post-rollover STOP safely clears motor state");
  } else if (test == "usb_stop") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    Serial.inject(usbPumpFrame());
    tick();
    check(hostStepRises == 1 && usb_start && rng_running, "valid CRC USB pump accepted");
    Serial.inject("x");
    tick();
    check(hostStepRises == 1 && !usb_start && !rng_running, "USB STOP wins before next STEP");
    check(hostPins[7] == LOW && hostPins[A0] == LOW, "USB STOP outputs idle");
  } else if (test == "usb_bad_crc") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    Serial.inject("@2|p|1000|0|0000\n");
    tick();
    check(hostStepRises == 0 && !usb_start && !rng_running, "bad CRC denied");
  } else if (test == "usb_trailing_data") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    Serial.inject(usbPumpFrame() + "z");
    tick();
    check(hostStepRises == 0 && !usb_start && !rng_running,
          "valid frame followed by garbage must not START");
  } else if (test == "usb_stop_same_batch") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    Serial.inject(usbPumpFrame() + "x");
    tick();
    check(hostStepRises == 0 && !usb_start && !rng_running,
          "STOP in same batch wins over completed START frame");
  } else if (test == "usb_zero_rate") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    const std::string content = "@2|p|0|0";
    char hex[8];
    snprintf(hex, sizeof(hex), "%04X", p003v2::Parser::checksum(content.c_str(), content.size()));
    Serial.inject(content + "|" + hex + "\n");
    tick();
    check(hostStepRises == 0 && !usb_start && !rng_running,
          "correct CRC does not authorize zero-rate START");
  } else if (test == "usb_overflow") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    Serial.inject(usbPumpFrame());
    tick();
    check(hostStepRises == 1, "pump initially running");
    Serial.inject(std::string(80, 'z'));
    tick();
    check(hostStepRises == 1 && !usb_start && !rng_running, "overflow must fail closed");
    tick();
    check(hostStepRises == 1 && hostPins[7] == LOW, "overflow discard adds no STEP");
  } else if (test == "usb_budget_31" || test == "usb_budget_32" ||
             test == "usb_budget_33" || test == "usb_budget_63") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    Serial.inject(usbPumpFrame());
    tick();
    check(usb_start && rng_running && hostStepRises == 1,
          "bounded-queue case starts from running pump");
    const size_t count=test == "usb_budget_31" ? 31 :
      test == "usb_budget_32" ? 32 : test == "usb_budget_33" ? 33 : 63;
    Serial.inject(std::string(count, 'z'));
    tick();
    check(Serial.available() == static_cast<int>(count > 32 ? count-32 : 0),
          "exactly 32 or fewer bytes read per action loop");
    check(usbDropUntilEmpty == (count > 32),
          "discard flag activates only when the 32-byte budget is exhausted with backlog");
    check(hostStepRises == 1 && !usb_start && !rng_running &&
          hostPins[7] == LOW && hostPins[A0] == LOW,
          "full queue and parser rejects fail closed without another STEP");
    tick();
    check(!usbDropUntilEmpty && Serial.available() == 0,
          "discard mode drains backlog and exits on empty queue");
  } else if (test == "usb_budget_stop_order") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    Serial.inject(usbPumpFrame());
    tick();
    check(hostStepRises == 1 && usb_start, "running before mixed START/STOP batch");
    Serial.inject(usbPumpFrame() + "x");
    tick();
    check(hostStepRises == 1 && !usb_start && !rng_running &&
          hostPins[7] == LOW && !usbDropUntilEmpty,
          "STOP overrides a valid new START in one under-budget batch");
  } else if (test == "usb_budget_fresh") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    Serial.inject(usbPumpFrame());
    tick();
    check(hostStepRises == 1 && usb_start, "running before bounded overload");
    Serial.inject(std::string(63,'z'));
    tick();
    check(usbDropUntilEmpty && !usb_start && !rng_running,
          "over-budget backlog stops the pump");
    tick();
    check(!usbDropUntilEmpty && Serial.available() == 0 &&
          hostStepRises == 1, "backlog fully discarded without a new STEP");
    Serial.inject(usbPumpFrame());
    tick();
    check(usb_start && rng_running && hostStepRises == 2,
          "fresh CRC-valid command after drained overload can START");
    Serial.inject("x");
    tick();
    check(!usb_start && !rng_running && hostStepRises == 2,
          "fresh command still honors explicit STOP");
  } else if (test == "usb_budget_whitespace") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    Serial.inject(usbPumpFrame());
    tick();
    check(hostStepRises == 1 && usb_start, "pump running before white-space RX backlog");
    // Parser deliberately ignores whitespace when no frame is active. A
    // 63-byte backlog in the *software RX ring*, unlike bytes lost before
    // that ring by hardware/simulator overrun, must still fail closed.
    Serial.inject(std::string(63,' '));
    tick();
    check(usbDropUntilEmpty && !usb_start && !rng_running &&
          hostStepRises == 1 && Serial.available() == 31,
          "white-space RX backlog triggers budget fail-closed, not parser reject");
    tick();
    check(!usbDropUntilEmpty && Serial.available() == 0 &&
          hostStepRises == 1 && hostPins[7] == LOW,
          "discarded white-space backlog adds no STEP");
  } else if (test == "usb_irq_window_race") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    // A byte becomes available after the bounded loop's empty observation,
    // before its old unconditional overflow check. The 32-byte budget is
    // still untouched; this MUST NOT be treated as an overflow.
    Serial.injectBetweenDrainAndOverflowCheck(usbPumpFrame());
    tick();
    check(hostStepRises == 0 && !usb_start && !rng_running,
          "not-yet-read packet cannot start a pump");
    check(Serial.available() == static_cast<int>(usbPumpFrame().size()),
          "new UART bytes remain queued instead of being discarded");
    tick();
    check(hostStepRises == 1 && usb_start && rng_running,
          "IRQ-window valid CRC packet survives to next bounded loop");
    Serial.inject("x");
    tick();
    check(hostStepRises == 1 && !usb_start && !rng_running,
          "IRQ-window recovery still honors an immediate STOP");
  } else if (test == "usb_timeout") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    Serial.inject("@2|p|1000");
    tick();
    hostMs += 42;
    tick();
    check(hostStepRises == 0 && !usb_start && !rng_running, "partial frame timeout denied");
  } else if (test == "remote_boot_low") {
    boot(true, true, true, true, true);
    check(!remote_armed && !remote_started, "D5 LOW boot disarmed");
    tick(40); tick();
    check(hostStepRises == 0 && !in_action, "held LOW does not START");
    hostPins[5] = HIGH;
    tick(40); tick();
    check(remote_armed && !in_action, "fresh HIGH only arms D5");
    hostPins[5] = LOW;
    tick(40); tick();
    check(in_action && remote_started, "fresh LOW starts Hold mode");
    tick();
    check(hostStepRises == 1 && rng_running, "new D5 contact runs pump");
    hostPins[5] = HIGH;
    tick(40); tick();
    check(!in_action && !rng_running, "Hold release stops pump");
  } else if (test == "remote_hold_lcd_release") {
    boot(true, true, false, true, true);
    check(menu[10].value == REMOTE_HOLD && hwSetup.permit(perpompa_hw::kRemotePump,false),
          "Hold setup and motor permit ready");
    hostPins[5] = LOW;
    lcd_cache_valid = false; // Force the source's real lcd.write repaint path.
    hostReleaseD5DuringLcdPrint = true;
    remote_start(); // The actual function performs a blocking LCD repaint.
    check(hostPins[5] == HIGH && !hostReleaseD5DuringLcdPrint,
          "D5 was released inside LCD repaint, not before remote_start");
    check(!remote_started && !in_action && !rng_running && !usb_start,
          "Hold must not arm motor after its contact opened during LCD I2C");
    tick();
    check(hostStepRises == 0 && hostPins[7] == LOW,
          "delayed Hold repaint must not emit a STEP or RNG");
    hostPins[5] = LOW;
    remote_start();
    check(in_action && remote_started,
          "valid held LOW after repaint still starts normally");
    tick();
    check(hostStepRises == 1 && rng_running,
          "fresh valid Hold start still drives exactly one step");
  } else if (test == "remote_pulse_lcd_release") {
    boot(true, true, false, true, false);
    check(menu[10].value == REMOTE_PULSE &&
          hwSetup.permit(perpompa_hw::kRemotePump,false),
          "Pulse setup and motor permit ready");
    hostPins[5] = LOW;
    lcd_cache_valid = false;
    hostReleaseD5DuringLcdPrint = true;
    remote_start();
    check(hostPins[5] == HIGH && !hostReleaseD5DuringLcdPrint,
          "Pulse contact released inside LCD repaint");
    check(in_action && remote_started,
          "Pulse start is edge-triggered and survives an immediate release");
    tick();
    check(hostStepRises == 1 && rng_running,
          "Pulse release during repaint still permits a legitimate STEP");
  } else if (test == "remote_menu_selection_guard") {
    boot(true, true, false, true, false);
    check(menu[10].value == REMOTE_PULSE && remote_armed,
          "Pulse mode and HIGH-arm precondition");
    menu_number_1 = 10; // Remote selected; edit mode has already ended.
    in_menu = false;
    for(int i=0;i<5;i++){
      hostPins[5] = LOW;
      tick(40);tick();
      check(!remote_started && !in_action && !rng_running &&
            menu_number_1 == 10 && hostStepRises == 0,
            "fresh D5 ISR LOW must not hijack Remote selection before Save");
      hostPins[5] = HIGH;
      tick(40);tick();
    }
    menu_number_1 = 8; // Save selection is an ACTION, not in_menu edit.
    hostPins[5] = LOW;
    tick(40);tick();
    check(!remote_started && !in_action && menu_number_1 == 8 &&
          hostStepRises == 0 && hostPins[7] == LOW,
          "D5 cannot steal the Save selection even with in_menu false");
    hostPins[5] = HIGH;
    tick(40);tick();
    menu_number_1 = 0;
    hostPins[5] = LOW;
    tick(40);tick();
    check(remote_started && in_action && menu_number_1 == 0,
          "a new qualified D5 contact may START only on the main screen");
    tick();
    check(hostStepRises == 1 && rng_running,
          "legitimate main-screen Pulse preserves motor behavior");
  } else if (test == "remote_pulse_lcd_close" || test == "remote_pulse_lcd_bounce" ||
             test == "remote_pulse_lcd_overflow") {
    boot(true, true, false, true, false);
    check(menu[10].value == REMOTE_PULSE && remote_armed,
          "Pulse close-pair setup has valid source settings and HIGH arm");
    hostPins[5] = LOW;
    tick(40); // First qualified LOW is captured by Timer1 during this interval.
    lcd_cache_valid = false; // Force the real source's LCD write path.
    hostPulseDuringLcdPrint = true;
    hostPulseHighGapMs = test == "remote_pulse_lcd_close" ? 40 : 20;
    if(test == "remote_pulse_lcd_overflow"){
      hostPulseHighGapMs = 40;
      hostPulseBurstCount = 4; // Bounded ISR queue must fail closed if overrun.
    }
    tick(); // The first START repaints LCD while ISR captures the second pair.
    check(!hostPulseDuringLcdPrint && hostPins[5] == HIGH,
          "independent second contact occurred inside real source LCD repaint");
    tick(40);tick();
    if(test == "remote_pulse_lcd_overflow"){
      check(!remote_started && !in_action && !rng_running && hostPins[7] == LOW,
            "overflowing distinct Pulse requests must stop and inhibit the motor");
    }else if(test == "remote_pulse_lcd_close"){
      check(!remote_started && !in_action && !rng_running && hostPins[7] == LOW,
            "distinct 40ms HIGH gap must deliver second Pulse STOP after LCD");
    }else{
      check(remote_started && in_action,
            "20ms HIGH bounce must not act as a distinct Pulse STOP");
    }
  } else if (test == "remote_pulse_to_hold_high_stop") {
    boot(true, true, false, true, false);
    hostPins[5] = LOW;
    tick(40);tick();
    check(remote_started && in_action,
          "Pulse starts with one qualified LOW before a mode change");
    hostPins[5] = HIGH;
    tick(40);tick();
    check(remote_pulse_irq_stable == HIGH && remote_stable_state == HIGH &&
          remote_started && in_action,
          "Pulse remains latched after released HIGH");
    menu[10].value = REMOTE_HOLD; // QA-only operator selection after stable HIGH.
    tick(40);tick();
    check(!remote_started && !in_action && !rng_running && hostPins[7] == LOW,
          "entering Hold on a released contact must stop a latched Pulse motor");
  } else if (test == "remote_hold_to_pulse_no_replay") {
    boot(true, true, false, true, true);
    check(menu[10].value == REMOTE_HOLD && remote_armed,
          "Hold starts released and armed");
    // A qualified LOW occurs while the main loop is blocked in Hold mode.
    // The existing Timer1 callback still runs and must not queue a Pulse START.
    const auto spend = [](unsigned long duration) {
      for(unsigned long i = 0; i < duration; ++i){ ++hostMs; Timer1.fire(); }
    };
    hostPins[5] = LOW; spend(45);
    hostPins[5] = HIGH; spend(45);
    check(remote_pulse_irq_stable == HIGH && !in_action && !remote_started,
          "blocked Hold closure completed without a motor action");
    menu[10].value = REMOTE_PULSE; // QA-only mode selection before next loop.
    tick(40);tick();
    check(!in_action && !remote_started && !rng_running && hostStepRises == 0,
          "an old Hold closure must not replay as Pulse START after mode change");
    hostPins[5] = LOW;
    tick(40);tick();tick();
    check(in_action && remote_started && rng_running,
          "a genuinely new LOW after entering Pulse still starts normally");
  } else if (test == "remote_pulse_boot_low_irq") {
    boot(true, true, true, true, false);
    check(!remote_armed && !remote_started && remote_pulse_irq_stable == LOW,
          "Pulse boot LOW remains disarmed");
    tick(40);tick();
    check(!remote_started && hostStepRises == 0,
          "stable LOW held from power-up cannot start Pulse");
    hostPins[5] = HIGH;
    tick(40);tick();
    check(remote_armed && !remote_started,
          "30ms qualified HIGH only arms Pulse after boot LOW");
    hostPins[5] = LOW;
    tick(40);tick();tick();
    check(remote_started && in_action && rng_running,
          "first fresh qualified LOW starts Pulse after boot release");
    hostPins[5] = HIGH;
    tick(40);tick();
    check(remote_started && in_action,
          "released Pulse contact remains latched until new closure");
    hostPins[5] = LOW;
    tick(40);tick();
    check(!remote_started && !in_action && !rng_running && hostPins[7] == LOW,
          "newly qualified second closure stops Pulse after boot LOW");
  } else if (test == "remote_pulse_overflow_rearm") {
    boot(true, true, false, true, false);
    hostPins[5] = LOW;
    tick(40);
    lcd_cache_valid = false;
    hostPulseDuringLcdPrint = true;
    hostPulseHighGapMs = 40;
    hostPulseBurstCount = 4;
    tick();tick(40);tick();
    check(!remote_started && !in_action && !rng_running &&
          remote_pulse_irq_pending == 0 && !remote_pulse_irq_overflow,
          "overflow fails closed and clears the bounded pending queue");
    const int stoppedSteps = hostStepRises;
    tick(40);tick();
    check(!remote_started && hostStepRises == stoppedSteps,
          "no stale Pulse replay is permitted after queue overflow");
    hostPins[5] = LOW;
    tick(40);tick();tick();
    check(remote_started && in_action && rng_running,
          "a wholly new qualified LOW after overflow can rearm Pulse");
  } else if (test == "remote_pulse_stop") {
    boot(true, true);
    hostPins[5] = LOW;
    tick(40); tick();
    check(in_action && remote_started, "Pulse first contact starts");
    tick();
    check(hostStepRises == 1, "Pulse drives one step");
    hostPins[5] = HIGH;
    tick(40); tick();
    hostPins[5] = LOW;
    tick(40); tick();
    check(!in_action && !rng_running, "Pulse second closure stops");
    check(hostPins[7] == LOW, "Pulse STOP STEP idle");
  } else if (test == "remote_debounce") {
    boot(true, true);
    hostPins[5] = LOW;
    tick(12);
    hostPins[5] = HIGH;
    tick(12);
    hostPins[5] = LOW;
    tick(12);
    hostPins[5] = HIGH;
    tick(12);
    check(!in_action && !remote_started && hostStepRises == 0,
          "contact bounce shorter than 30ms cannot START");
  } else if (test == "remote_hold_stress") {
    boot(true, true, false, true, true);
    for (int cycle = 0; cycle < 96; ++cycle) {
      // A new Hold start requires a stable closure, not a series of short bounces.
      for (int bounce = 0; bounce < 4; ++bounce) {
        hostPins[5] = LOW;
        tick(3);
        hostPins[5] = HIGH;
        tick(3);
      }
      check(!in_action && !remote_started && hostPins[A0] == LOW,
            "bouncing contact must not arm motor");
      hostPins[5] = LOW;
      tick(40); tick();
      check(in_action && remote_started, "new stable Hold LOW starts");
      const int before = hostStepRises;
      tick();
      check(hostStepRises == before + 1 && rng_running, "one expected Hold step");
      hostPins[5] = HIGH;
      tick(40); tick();
      check(!in_action && !remote_started && !rng_running,
            "debounced Hold release stops action");
      const int afterStop = hostStepRises;
      tick(); tick();
      check(hostStepRises == afterStop && hostPins[7] == LOW && hostPins[A0] == LOW,
            "no extra STEP/RNG after acknowledged Hold STOP");
    }
  } else if (test == "usb_sequence_stress") {
    boot(true, true);
    menu_number_1 = 9;
    in_action = true;
    const std::string valid = usbPumpFrame();
    uint32_t random = 0x9e3779b9u; // Fixed seed for exact replay.
    auto next = [&random]() -> uint32_t {
      random ^= random << 13;
      random ^= random >> 17;
      random ^= random << 5;
      return random;
    };
    for (int cycle = 0; cycle < 256; ++cycle) {
      Serial.inject("x");
      tick();
      check(!usb_start && !rng_running, "each USB stress cycle begins idle");
      const int beforeStart = hostStepRises;
      // The same valid CRC frame arrives in varying byte chunks, without timeout.
      for (size_t pos = 0; pos < valid.size();) {
        const size_t amount = 1 + (next() % 8);
        const std::string part = valid.substr(pos, amount);
        pos += part.size();
        Serial.inject(part);
        tick(1 + (next() % 5));
      }
      check(usb_start && rng_running && hostStepRises == beforeStart + 1,
            "chunked valid CRC command starts exactly one pulse");
      const int beforeStop = hostStepRises;
      switch (cycle % 7) {
        case 0: Serial.inject("x"); tick(); break;
        case 1: Serial.inject("@2|p|1000|0|0000\n"); tick(); break;
        case 2: Serial.inject(valid + "x"); tick(); break;
        case 3: Serial.inject(valid + "z"); tick(); break;
        case 4: Serial.inject(std::string(80, 'z')); tick(); break;
        case 5:
          Serial.inject("@2|p|1000"); tick();
          hostMs += 42; tick();
          break;
        case 6:
          Serial.inject("@2|p|1000|"); tick();
          Serial.inject("x"); tick();
          break;
      }
      check(hostStepRises == beforeStop && !usb_start && !rng_running,
            "STOP/reject must prevent a second USB STEP");
      check(hostPins[7] == LOW && hostPins[A0] == LOW,
            "USB stress STOP outputs idle");
      // A later empty loop cannot re-arm the old command.
      tick(); tick();
      check(hostStepRises == beforeStop && !usb_start,
            "no USB restart without a fresh valid frame");
    }
  } else if (test == "remote_stale_click") {
    boot(true, true, false, true, true);
    hostPins[5] = LOW;
    tick(40); tick(); tick();
    check(in_action && remote_started && rng_running,
          "stable Hold contact starts before local button event");
    hostPins[2] = LOW;
    tick(10);
    check(encoder_button_pending, "pre-STOP encoder press is recorded");
    hostPins[2] = HIGH;
    hostPins[5] = HIGH;
    tick(40); tick();
    check(!in_action && !remote_started && !rng_running,
          "Hold release exits before delayed local Clicked event");
    const int atStop = hostStepRises;
    encoder->button = ClickEncoder::Clicked;
    tick(); tick();
    check(!in_action && !rng_running && hostStepRises == atStop,
          "delayed pre-STOP click cannot restart motor");
    hostPins[2] = LOW;
    tick(10);
    hostPins[2] = HIGH;
    encoder->button = ClickEncoder::Clicked;
    tick();
    check(in_action && rng_running && hostStepRises == atStop + 1,
          "fresh post-STOP click still starts normally");
  } else if (test == "remote_dose_hold_latch") {
    boot(true, true, false, true, true);
    menu[6].value = 0;
    steps = 2;
    delay_us = 625;
    hostPins[5] = LOW;
    tick(40); tick(); tick(); tick(); tick();
    check(hostStepRises == 2 && !in_action && !rng_running && remote_started,
          "Hold Dose auto-finishes two steps but leaves contact latch active");
    check(hwSetup.permit(perpompa_hw::kLocalDose, false) ==
          hwSetup.permit(perpompa_hw::kRemoteDose, false),
          "current safety permit policy treats valid local and remote paths equally");
    encoder->button = ClickEncoder::Clicked;
    tick(); tick(); tick();
    check(hostStepRises == 4 && !in_action && !rng_running,
          "fresh local click after Dose performs exactly one additional Dose");
    hostPins[5] = HIGH;
    tick(40); tick(); tick();
    check(!remote_started && hostStepRises == 4 && !rng_running,
          "later Hold release clears stale remote latch without adding STEP");
  } else if (test == "remote_dose_hw_inhibit") {
    boot(true, true, false, true, true);
    menu[6].value = 0;
    steps = 2;
    delay_us = 625;
    hostPins[5] = LOW;
    tick(40); tick(); tick(); tick(); tick();
    check(hostStepRises == 2 && !in_action && remote_started,
          "initial authorized Hold Dose ends before QA-only inhibit");
    EEPROM.update(perpompa_hw::kSetupArmAddress, perpompa_hw::kSetupLocked);
    check(!hwSetup.permit(perpompa_hw::kLocalDose, false) &&
          !hwSetup.permit(perpompa_hw::kRemoteDose, false),
          "QA-only invalidated HW arm blocks both path labels");
    encoder->button = ClickEncoder::Clicked;
    tick(); tick();
    check(hostStepRises == 2 && !in_action && !rng_running,
          "stale remote flag must not bypass hardware inhibit on local click");
    hostPins[5] = HIGH;
    tick(40); tick();
    hostPins[5] = LOW;
    tick(40); tick(); tick();
    check(!in_action && !remote_started && hostStepRises == 2 && !rng_running,
          "fresh remote contact after QA inhibit must also be denied");
  } else if (test == "dose_finish") {
    boot(true, true);
    menu_number_1 = 0;
    menu[6].value = 0;
    steps = 2;
    delay_us = 625;
    in_action = true;
    tick(); tick(); tick();
    check(hostStepRises == 2 && !in_action, "dose stops at exactly two steps");
    check(!rng_running && hostPins[7] == LOW, "dose completion idle");
  } else if (test == "eeprom_cut") {
    if (argc != 3) return 4;
    const int cut = atoi(argv[2]);
    if (cut < 0 || cut > 31) return 4;
    boot(true, true);
    check(migrationBoot == p004_migration_candidate::kNewReady, "pre-cut valid record");
    menu[7].value = 6000;
    EEPROM.updates = 0;
    EEPROM.stopBeforeUpdate = cut;
    bool simulatedCut = false;
    bool saveSucceeded = false;
    try { saveSucceeded = saveSettingsAtomic(); }
    catch (const HostEeprom::SimulatedPowerCut&) { simulatedCut = true; }
    EEPROM.stopBeforeUpdate = -1;
    check(simulatedCut == (cut < 31), "31 exact software write cut boundaries");
    check(saveSucceeded == (cut == 31), "save completes only after commit");
    // Simulated restart: RAM run flags are reset; EEPROM bytes are preserved.
    in_action = false;
    usb_start = false;
    remote_started = false;
    rng_running = false;
    step_counter = 0;
    menu_number_1 = 0;
    menu_number_2 = 1;
    setup();
    check(migrationBoot == p004_migration_candidate::kNewReady, "valid committed record survives cut");
    check(menu[7].value == (cut == 31 ? 6000 : 5000), "old-or-complete cal only");
    tick();
    check(hostStepRises == 0 && !rng_running && !in_action,
          "interrupted EEPROM save cannot auto-restart pump");
  } else return 4;
  printf("V107_HOST_CASE=%s CHECKS=%d F_CPU=%lu PASS; MOCK_ONLY\n",
    test.c_str(), checks, (unsigned long)F_CPU);
}
