// SOFT-14 QA: source parser's uint32_t millisecond wrap and STOP precedence.
// Host parser unit-level evidence only; AVR instructions tested separately.
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "p0-02-usb-parser.h"

static void require(bool ok,const char *message) {
  if(!ok){std::fprintf(stderr,"SOFT14_NATIVE_FAIL %s\n",message);std::exit(2);}
}
static uint16_t crc(const char *s) {
  uint16_t v=0xffff;
  for(;*s;s++) {
    v^=(uint16_t)(uint8_t)*s<<8;
    for(int i=0;i<8;i++)v=(v&0x8000)?(uint16_t)((v<<1)^0x1021):(uint16_t)(v<<1);
  }
  return v;
}
static void valid(char *out,size_t max) {
  const char *body="@2|p|1000|0";
  std::snprintf(out,max,"%s|%04X\n",body,crc(body));
}
static perpompa_usb::Event send(perpompa_usb::Parser &p,const char *s,uint32_t at,unsigned spacing) {
  perpompa_usb::Event event{perpompa_usb::kNone,{0,0,0}};
  for(unsigned i=0;s[i];i++)event=p.feed((uint8_t)s[i],at+i*spacing);
  return event;
}
int main() {
  char frame[40];valid(frame,sizeof(frame));
  // Every test deliberately crosses 0xffffffff -> 0 within the packet/timeout.
  const uint32_t bases[]={UINT32_MAX-15u,UINT32_MAX-30u,UINT32_MAX-46u,
                           UINT32_MAX-100u,UINT32_MAX-1u};
  unsigned passed=0;
  for(const uint32_t base:bases) {
    {
      perpompa_usb::Parser parser;
      auto e=send(parser,frame,base,3);
      require(e.kind==perpompa_usb::kPending,"valid frame must be held until queue-drained tick");
      e=parser.tick(base+3*(uint32_t)(std::strlen(frame)-1)+1);
      require(e.kind==perpompa_usb::kPump && e.value[0]==1000 && e.value[1]==0,
              "valid wrap-crossing frame becomes Pump exactly once");
      require(parser.tick(base+100).kind==perpompa_usb::kNone,
              "committed packet cannot repeat after wrap");
      passed++;
    }
    {
      perpompa_usb::Parser parser;
      auto e=send(parser,"@2|p|1000|0|",base,1);
      require(e.kind==perpompa_usb::kPending,"partial frame must remain pending");
      const uint32_t last=base+(uint32_t)std::strlen("@2|p|1000|0|")-1u;
      require(parser.tick(last+39u).kind==perpompa_usb::kNone,
              "39ms idle must not expire partial frame");
      require(parser.tick(last+40u).kind==perpompa_usb::kReject,
              "40ms idle timeout must expire partial frame across wrap");
      require(send(parser,frame,last+45u,1).kind==perpompa_usb::kPending &&
              parser.tick(last+45u+(uint32_t)std::strlen(frame)).kind==perpompa_usb::kPump,
              "valid frame must recover after timeout");
      passed++;
    }
    {
      perpompa_usb::Parser parser;
      require(send(parser,frame,base,1).kind==perpompa_usb::kPending,
              "complete held action pending");
      require(parser.feed('x',base+(uint32_t)std::strlen(frame)).kind==perpompa_usb::kStop,
              "same-batch immediate x overrides held Pump");
      require(parser.tick(base+(uint32_t)std::strlen(frame)+1).kind==perpompa_usb::kNone,
              "cancelled Pump cannot run after STOP");
      passed++;
    }
    {
      perpompa_usb::Parser parser;
      require(send(parser,frame,base,1).kind==perpompa_usb::kPending,
              "pending Pump for trailing-byte negative");
      require(parser.feed('z',base+(uint32_t)std::strlen(frame)).kind==perpompa_usb::kReject,
              "any trailing byte must cancel action");
      require(parser.tick(base+(uint32_t)std::strlen(frame)+1).kind==perpompa_usb::kNone,
              "rejected Pump cannot reappear");
      passed++;
    }
    {
      perpompa_usb::Parser parser;
      require(send(parser,"@2|p|1000|0|0000\n",base,1).kind==perpompa_usb::kReject,
              "bad CRC must reject");
      require(send(parser,frame,base+100u,1).kind==perpompa_usb::kPending &&
              parser.tick(base+100u+(uint32_t)std::strlen(frame)).kind==perpompa_usb::kPump,
              "bad CRC must not poison next valid frame");
      passed++;
    }
    {
      perpompa_usb::Parser parser;
      require(send(parser,"@2|p|100",base,1).kind==perpompa_usb::kPending,
              "incomplete frame remains pending");
      require(parser.feed('x',base+20u).kind==perpompa_usb::kStop,
              "STOP resets active partial frame");
      require(send(parser,frame,base+25u,1).kind==perpompa_usb::kPending &&
              parser.tick(base+25u+(uint32_t)std::strlen(frame)).kind==perpompa_usb::kPump,
              "fresh valid after STOP must be allowed");
      passed++;
    }
  }
  std::printf("SOFT14_PARSER_32BIT_WRAP=%u/%u HOST_PASS; REAL_AVR=SEPARATE; PHYSICAL_NOT_RUN; RELEASE_BLOCKED\n",passed,passed);
}
