// PerPompa v1.07 software-only host mock. NEVER represents real hardware timing.
#pragma once
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>

#define HIGH 1
#define LOW 0
#define OUTPUT 1
#define INPUT_PULLUP 2
#define A0 14
#define ATOMIC_RESTORESTATE 0
#define ATOMIC_BLOCK(_) for (bool host_atomic_once = true; host_atomic_once; host_atomic_once = false)
using byte = unsigned char;
using boolean = bool;

unsigned long hostMs = 200;
unsigned long hostUs = 0;
int hostPins[32] = {};
int hostStepRises = 0;
bool hostLcdBeginOk = true;
bool hostReleaseD5DuringLcdPrint = false; // QA-only contact edge inside blocking repaint.
bool hostPulseDuringLcdPrint = false;
unsigned long hostPulseHighGapMs = 40;
unsigned int hostPulseBurstCount = 1;
void hostPulseInsideLcd();

unsigned long millis() { return hostMs; }
void delay(unsigned long ms) { hostMs += ms; }
void delayMicroseconds(unsigned int us) { hostUs += us; }
void pinMode(int, int) {}
int digitalRead(int pin) { return hostPins[pin]; }
void digitalWrite(int pin, int value) {
  hostPins[pin] = value;
  if (pin == 7 && value == HIGH) ++hostStepRises;
}

class hd44780_I2Cexp {
public:
  int begin(int, int) { return hostLcdBeginOk ? 0 : 1; }
  void blink() {}
  void noBlink() {}
  void setCursor(int, int) {}
  size_t print(const char* s) {
    if (hostPulseDuringLcdPrint) hostPulseInsideLcd();
    if(hostReleaseD5DuringLcdPrint){
      hostPins[5] = HIGH;
      hostReleaseD5DuringLcdPrint = false;
    }
    return strlen(s);
  }
  size_t write(char) {
    if (hostPulseDuringLcdPrint) hostPulseInsideLcd();
    if(hostReleaseD5DuringLcdPrint){
      hostPins[5] = HIGH;
      hostReleaseD5DuringLcdPrint = false;
    }
    return 1;
  }
  size_t write(unsigned char) { return 1; }
};

class ClickEncoder {
public:
  enum Button { Open, Pressed, Held, Released, Clicked, DoubleClicked };
  Button button = Open;
  int16_t delta = 0;
  ClickEncoder(int, int, int, int) {}
  void service() {}
  void setAccelerationEnabled(bool) {}
  Button getButton() { Button result = button; button = Open; return result; }
  int16_t getValue() { int16_t result = delta; delta = 0; return result; }
};

struct TimerMock {
  void initialize(unsigned long) {}
  void (*callback)() = nullptr;
  void attachInterrupt(void (*cb)()) { callback = cb; }
  void fire() { if (callback) callback(); }
} Timer1;
void hostPulseInsideLcd() {
  hostPulseDuringLcdPrint = false;
  const auto spend = [](unsigned long count) {
    for (unsigned long i = 0; i < count; ++i){ ++hostMs; Timer1.fire(); }
  };
  for(unsigned int n = 0; n < hostPulseBurstCount; ++n){
    hostPins[5] = HIGH; spend(hostPulseHighGapMs);
    hostPins[5] = LOW; spend(100);
  }
  hostPins[5] = HIGH; spend(40);
}

struct HostEeprom {
  byte memory[1024];
  int updates = 0;
  int stopBeforeUpdate = -1;
  struct SimulatedPowerCut {};
  HostEeprom() { reset(); }
  void reset() { memset(memory, 0xff, sizeof(memory)); updates = 0; stopBeforeUpdate = -1; }
  byte read(int address) {
    if (address < 0 || address >= 1024) abort();
    return memory[address];
  }
  void write(int address, byte value) {
    if (address < 0 || address >= 1024) abort();
    memory[address] = value;
  }
  void update(int address, byte value) {
    if (stopBeforeUpdate >= 0 && updates >= stopBeforeUpdate) throw SimulatedPowerCut{};
    ++updates;
    write(address, value);
  }
};
using EEPROMClass = HostEeprom;
HostEeprom EEPROM;

struct HostSerial {
  std::string buffer;
  size_t offset = 0;
  std::string queuedOnAvailable;
  int injectOnAvailableQuery = 0;
  int availableQueries = 0;
  void begin(int) {}
  int available() {
    ++availableQueries;
    if (injectOnAvailableQuery && availableQueries == injectOnAvailableQuery) {
      buffer = queuedOnAvailable;
      offset = 0;
      injectOnAvailableQuery = 0;
      queuedOnAvailable.clear();
    }
    return static_cast<int>(buffer.size() - offset);
  }
  int read() { return available() ? static_cast<unsigned char>(buffer[offset++]) : -1; }
  void inject(const std::string& input) {
    buffer = input; offset = 0;
    injectOnAvailableQuery = 0; availableQueries = 0;
    queuedOnAvailable.clear();
  }
  void injectBetweenDrainAndOverflowCheck(const std::string& input) {
    inject("");
    queuedOnAvailable = input;
    injectOnAvailableQuery = 2;
  }
} Serial;

char* dtostrf(double value, signed char width, unsigned char decimals, char* output) {
  snprintf(output, 16, "%*.*f", static_cast<int>(width), static_cast<int>(decimals), value);
  return output;
}
