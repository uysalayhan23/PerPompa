#!/usr/bin/env node
'use strict';
/* SOFT-42: source-coupled AVR SREG.I instruction-boundary intervals versus
 * UART 9600 8N1 STOP samples, UCSR0A->UDR0 and bounded TWI timeout.
 * Disposable in-memory C probe and JS gate overlays: the SOFT40/41 gates
 * and shared C probe remain byte-for-byte frozen for historic 586 rebound.
 *
 * NOT a physical RXD waveform, interrupt-entry latency, DOR, motor T_STOP
 * or EEPROM power-cut acceptance. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const tests=__dirname,root=path.resolve(tests,'..');
const oldGate=path.join(tests,'v107-avr-soft40-single-stop-gate.cjs');
const oldModel=path.join(tests,'v107-avr-soft41-rxb-stop-oracle-gate.cjs');
const shared=path.join(tests,'v107-avr-stop-probe.c');
const overlay=path.join(tests,'v107-avr-soft42-sreg-overlay.h');
const modes=['usb_wire_s40_single','usb_wire_s40_white_x',
 'usb_wire_s40_x_first','usb_wire_s40_x_last',
 'usb_wire_s40_no_x','usb_wire_s40_white_no_x'];
const profiles=[{hz:16000000,ubrr:207},{hz:8000000,ubrr:103}];
const shifts=[0,125,250];
function must(ok,msg){if(!ok)throw Error(msg);}
function blob(b){return crypto.createHash('sha1')
 .update('blob '+b.length+'\0').update(b).digest('hex');}
function readPinned(p,expected){
 const b=fs.readFileSync(p);
 must(blob(b)===expected,'SOURCE_PIN_RED_'+path.basename(p));
 return b.toString('utf8');
}
function replaceOnce(src,needle,replacement,tag){
 const pos=src.indexOf(needle);
 must(pos>=0&&src.indexOf(needle,pos+needle.length)<0,'OVERLAY_ANCHOR_RED_'+tag);
 return src.slice(0,pos)+replacement+src.slice(pos+needle.length);
}
function run(cmd,args,extraEnv={},maxBuffer=16*1024*1024){
 const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:600000,maxBuffer,
  env:{...process.env,...extraEnv}});
 must(!r.error&&r.status===0,'EXEC_RED_'+path.basename(cmd)+'_'+r.status+
  ' '+String(r.stdout).slice(-500)+' '+String(r.stderr).slice(-500));
 return r.stdout;
}
function fields(line){
 must(line.startsWith('SOFT42_SREG_CASE '),'NO_SREG_TAG');
 return Object.fromEntries(line.slice(17).split(' ').map(p=>p.split('=')));
}
function num(o,k){
 must(/^\d+$/.test(o[k]||''),'SREG_NONNUMERIC_'+k);
 return Number(o[k]);
}
function parseIntervals(f){
 const raw=f.intervals||'';
 const w=raw?raw.split(',').map(s=>{
  const x=s.split(':');
  must(x.length===4&&x.every(q=>/^\d+$/.test(q)),'WINDOW_SERIALIZATION_RED');
  return{begin:+x[0],end:+x[1],beginPc:+x[2],endPc:+x[3]};
 }):[];
 must(w.length===num(f,'windows')&&num(f,'dropped')===0,
  'WINDOW_DROP_OR_COUNT_RED_'+f.hz+'/'+f.mode+'/p'+f.phase+'/TWI'+f.twi+
  '/parse'+w.length+'/stored'+f.windows+'/dropped'+f.dropped);
 for(let i=0;i<w.length;i++){
  must(w[i].begin<w[i].end,'EMPTY_SREG_INTERVAL');
  must(w[i].beginPc<32768&&w[i].endPc<32768,
   'SREG_PC_OUTSIDE_PINNED_32K_AVR_FLASH');
  if(i)must(w[i-1].end<=w[i].begin,'SREG_WINDOW_ORDER_OR_OVERLAP_RED');
 }
 return w;
}
function inside(w,cycle){return w.some(v=>v.begin<=cycle&&cycle<v.end);}
function touches(w,lo,hi){return w.some(v=>v.begin<hi&&v.end>lo);}
function overlap(w,lo,hi){
 return w.reduce((sum,v)=>sum+Math.max(0,Math.min(hi,v.end)-Math.max(lo,v.begin)),0);
}
function stopOffsets(p){const bit=8*(p.ubrr+1);
 must(bit*10===p.hz*1040/1000000,'U2X_8N1_BIT_RED');
 return [9.375,9.5,9.625].map(m=>Math.round(m*bit));
}
function selfTest(){
 let controls=0;
 const w=[{begin:10,end:20},{begin:30,end:40}];
 must(inside(w,10)&&inside(w,19)&&!inside(w,20)&&!inside(w,30-1),
  'HALF_OPEN_BORDER_RED');controls++;
 must(!touches(w,20,30)&&touches(w,19,21)&&
  overlap(w,0,50)===20,'GAP_IS_NOT_CONTINUOUS_MASK_RED');controls++;
 const wrongUnion={begin:10,end:40};
 must(inside([wrongUnion],25)&&!inside(w,25),
  'BAD_FAULT_AS_SINGLE_MASK_MUTANT_NOT_CAUGHT');controls++;
 const adjacent=[{begin:10,end:20},{begin:20,end:30}];
 must(inside(adjacent,20)&&overlap(adjacent,10,30)===20&&
  !touches(adjacent,30,31),'ZERO_LENGTH_REOPEN_NOT_A_VISIBLE_I_GAP');controls++;
 for(const p of profiles){
  const s=stopOffsets(p);
  must(s[0]<s[1]&&s[1]<s[2]&&s[2]<p.hz*1040/1000000,
   'SAMPLE4_5_6_NOT_BEFORE_FULL_FRAME');controls++;
  const uncertain=Math.round(8*(p.ubrr+1)/8);
  must(uncertain>0&&s[2]-s[0]===uncertain*2,
   'SAMPLE_CLOCK_SYNCHRONIZER_BOUND_RED');controls++;
 }
 /* Two documented-overrun CONDITION policies, neither silicon proof of
  * dropped byte identity. x-last is NOT guaranteed to survive a full FIFO. */
 for(const bytes of [[' ','\r','x','\n'],[' ','\r',' ','x']]){
  const waitingLost=bytes[2],incomingLost=bytes[3];
  must((waitingLost==='x')!==(incomingLost==='x'),
   'DOR_IDENTITY_POLICY_MUST_DIVERGE');controls++;
 }
 return controls;
}
function makeC(source,headerPath){
 let c=replaceOnce(source,'#include "avr_ioport.h"',
  '#include "avr_ioport.h"\n#include '+JSON.stringify(headerPath),
  'INCLUDE_HEADER');
 c=replaceOnce(c,'int mask_active=0,active_isr=-1;',
  'int mask_active=0,active_isr=-1;\n'+
  '  const int s42_enabled=soft40&&getenv("PERPOMPA_SOFT42_SREG_TRACE");\n'+
  '  S42Trace s42={0};\n',
  'CONTEXT');
 c=replaceOnce(c,
  'if(!mask_active){mask_active=1;mask_since=avr->cycle;}',
  'if(!mask_active){mask_active=1;mask_since=avr->cycle;\n'+
  '          if(s42_enabled){s42.begin_pc=avr->pc;\n'+
  '            s42.segment_since=avr->cycle;}}',
  'SREG_BEGIN');
 c=replaceOnce(c,
  'if(masked>max_irq_mask)max_irq_mask=masked;\n        mask_active=0;',
  'if(masked>max_irq_mask)max_irq_mask=masked;\n'+
  '        if(s42_enabled)s42_close(&s42,s42.segment_since,avr->cycle,\n'+
  '          avr->pc,start,fcpu,(unsigned)phase);\n'+
  '        mask_active=0;',
  'SREG_END');
 c=replaceOnce(c,
  'avr->run_cycle_count=0;avr_run(avr);',
  'const uint16_t s42_op=s42_enabled&&avr->pc<32767u?\n'+
  '      (uint16_t)avr->flash[avr->pc]|\n'+
  '        ((uint16_t)avr->flash[avr->pc+1]<<8):0;\n'+
  '    const int s42_pre_mask=s42_enabled&&!avr->sreg[S_I]&&mask_active;\n'+
  '    avr->run_cycle_count=0;avr_run(avr);\n'+
  '    /* RETI/SEI can set I and simavr can immediately service a pending\n'+
  '     * IRQ inside the SAME avr_run. Pre/post I=0 polls alone merge two\n'+
  '     * distinct masks; split that transition as zero-length open gap. */\n'+
  '    if(s42_pre_mask&&!avr->sreg[S_I]&&\n'+
  '       (s42_op==0x9518u||s42_op==0x9478u)) {\n'+
  '      s42_close(&s42,s42.segment_since,avr->cycle,avr->pc,\n'+
  '        start,fcpu,(unsigned)phase);\n'+
  '      s42.back_to_back++;s42.segment_since=avr->cycle;\n'+
  '      s42.begin_pc=avr->pc;\n'+
  '    }',
  'SREG_RETI_SPLIT');
 c=replaceOnce(c,
  'if(timing_enabled&&mask_active&&avr->cycle>=mask_since) {',
  'if(s42_enabled&&mask_active){s42.censored++;\n'+
  '    s42.censored_begin=s42.segment_since;\n'+
  '    s42.censored_end=avr->cycle;}\n'+
  '  if(timing_enabled&&mask_active&&avr->cycle>=mask_since) {',
  'SREG_CENSOR');
 c=replaceOnce(c,
  'if(soft40)printf("SOFT40_SINGLE_STOP_RESULT ',
  'if(s42_enabled)s42_emit(&s42,fcpu,mode,(unsigned)phase,\n'+
  '    (unsigned)fault_enabled,soft40_first_wire_cycle,\n'+
  '    soft40_x_inject_cycle,soft40_x_udr_cycle,\n'+
  '    fault_start_cycle,fault_timeout_cycle,max_irq_mask);\n'+
  '  if(soft40)printf("SOFT40_SINGLE_STOP_RESULT ',
  'SREG_REPORT');
 c=replaceOnce(c,
  'const uint32_t begin_us=1500000u+(uint32_t)phase*7350u;',
  'const char *s42_shift=getenv("PERPOMPA_SOFT42_PHASE_SHIFT_US");\n'+
  '      const uint32_t begin_us=1500000u+(uint32_t)phase*7350u+\n'+
  '        (uint32_t)read_num(s42_shift?s42_shift:"0",250u);',
  'MICROSECOND_PHASE_SWEEP');
 return c;
}
function makeGate(src,headerC){
 let js=replaceOnce(src,"const root=path.resolve(__dirname,'..');",
  'const root='+JSON.stringify(root)+';','GATE_ROOT');
 js=replaceOnce(js,"path.join(__dirname,'v107-avr-stop-probe.c')",
  JSON.stringify(headerC),'GATE_TEMP_PROBE');
 js=replaceOnce(js,"path.join(__dirname,'v107-avr-stop-fixture.cpp')",
  JSON.stringify(path.join(tests,'v107-avr-stop-fixture.cpp')),
  'GATE_FIXTURE');
 js=replaceOnce(js,'const out=run(probe,args,env);',
  'const out=run(probe,args,env);\n'+
  '     const s42=out.split(/\\r?\\n/).find(l=>l.startsWith("SOFT42_SREG_CASE "));\n'+
  '     must(s42,"SOFT42_SREG_TRACE_MISSING");console.log(s42);',
  'GATE_PER_CASE');
 return js;
}

let scratch;
try{
 must(process.argv.length===4,'USAGE: gate pinned16.elf pinned8.elf');
 const c=readPinned(shared,'d8b00f38b37d418c363cb5b6affaa220441e3285');
 const g=readPinned(oldGate,'06e9ea34c99ad71554141898cc2e44941f94c3e4');
 readPinned(oldModel,'d348c3fc94057fa8c165921326251553e1851af1');
 readPinned(overlay,'6241e31f60827d040ba0a834e88cbf3307472a11');
 must(!c.includes('SOFT42_SREG_CASE'),'NEGATIVE_ORIGINAL_PROBE_ALREADY_INSTRUMENTED');
 const controls=selfTest();
 const baseline=run(process.execPath,[oldModel,process.argv[2],process.argv[3]]);
 must(baseline.includes('SOFT41_RXB_STOP_GATE=PASS AVR_SOURCE_TRACE=48/48'),
  'SOFT41_BASELINE_NOT_PASS');
 scratch=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft42-'));
 const tempC=path.join(scratch,'sreg-probe.c');
 const tempGate=path.join(scratch,'soft40-overlay-gate.cjs');
 fs.writeFileSync(tempC,makeC(c,overlay));
 fs.writeFileSync(tempGate,makeGate(g,tempC));
 let runs=0,positive=0,negative=0,faults=0,early=0;
 let sampled=0,sampleMasked=0,waitSampled=0,waitNotMasked=0;
 let uncertain=0,windowsTotal=0,maxSpan=0,maxLegacy=0,censoredBeyondFocus=0;
 let split=0,openGaps=0,maskInTwi=0;
 const seen=new Set();
 for(const shift of shifts){
  const stdout=run(process.execPath,[tempGate,process.argv[2],process.argv[3]],{
   PERPOMPA_SOFT42_SREG_TRACE:'1',
   PERPOMPA_SOFT42_PHASE_SHIFT_US:String(shift)
  },32*1024*1024);
  must(stdout.includes('SOFT40_SINGLE_X_GATE=PASS AVR_POSITIVE=32/32 '+
   'OMITTED_X_NEGATIVE=16/16'),'SOFT40_OVERLAY_BEHAVIOR_CHANGED');
  const lines=stdout.split(/\r?\n/).filter(x=>x.startsWith('SOFT42_SREG_CASE '));
  must(lines.length===48,'NOT_48_WINDOW_TRACES_'+shift);
  for(const line of lines){
   if(process.env.PERPOMPA_SOFT42_TRACE==='1')console.log(line);
   const f=fields(line),hz=num(f,'hz'),phase=num(f,'phase');
   const twi=num(f,'twi'),mode=f.mode;
   must(profiles.some(p=>p.hz===hz)&&modes.includes(mode)&&
    [0,2].includes(phase)&&[0,1].includes(twi),'BAD_CASE_AXIS');
   const key=[shift,hz,mode,phase,twi].join('/');
   must(!seen.has(key),'DUPLICATE_AXIS_'+key);seen.add(key);
   const w=parseIntervals(f),first=num(f,'first_wire');
   const xStart=num(f,'x_start'),xUdr=num(f,'x_udr');
   const twiStart=num(f,'twi_start'),twiEnd=num(f,'twi_end');
   const legacy=num(f,'legacy_max'),closed=num(f,'max_closed');
   const censored=num(f,'censored'),censorBegin=num(f,'censored_begin');
   const censorEnd=num(f,'censored_end');
   must(num(f,'all_closed')>=w.length&&closed>0&&closed<=legacy,
    'MASK_MAX_RED_'+key+'/all'+f.all_closed+'/w'+w.length+
    '/closed'+closed+'/legacy'+legacy);
   /* Simulator run may end while inside an ISR far AFTER the stop/fault
    * focus window. Such a right-censored interval is not a completed mask,
    * never used for positive overlap or a maximum. */
   const focusEnd=first+8500*hz/1000000;
   must(censored<=1&&(censored===0?(!censorBegin&&!censorEnd):
     (censorEnd>=censorBegin&&censorBegin>focusEnd)),
     'SREG_RIGHT_CENSOR_TOUCHES_TEST_WINDOW_'+key+'/c'+censored+
     '/begin'+censorBegin+'/end'+censorEnd+'/focusEnd'+focusEnd);
   censoredBeyondFocus+=censored;
   must(first>0&&num(f,'dropped')===0,'NO_WIRE_OR_SREG_OVERFLOW');
   const p=profiles.find(v=>v.hz===hz),offset=stopOffsets(p);
   const absent=mode.endsWith('_no_x');
   if(absent){
    must(!xStart&&!xUdr,'OMITTED_X_NOT_NEGATIVE_'+key);negative++;
   } else {
    must(xStart>=first&&xUdr>xStart,'SOURCE_X_UDR_SEQUENCE_RED_'+key);
    positive++;
    if(xUdr-xStart<offset[0]){
     must(mode==='usb_wire_s40_x_last',
      'SILICON_PRE_STOP_SIMAVR_ERROR_UNEXPECTED_MODE');early++;
    } else must(mode!=='usb_wire_s40_x_last','NO_EARLY_FIFO_ALTERNATE');
    for(const s of offset){
     const pt=xStart+s;
     const isMasked=inside(w,pt);
     if(isMasked)sampleMasked++;
     if(twiStart<=pt&&pt<twiEnd){waitSampled++;
      if(!isMasked)waitNotMasked++;
     }
     const clockUncertainty=8*(p.ubrr+1)/8;
     if(w.some(a=>Math.abs(a.begin-pt)<=clockUncertainty||
                  Math.abs(a.end-pt)<=clockUncertainty))uncertain++;
     sampled++;
    }
   }
   if(twi){
    must(twiStart>0&&twiEnd>twiStart&&twiEnd-twiStart<2100*hz/1e6,
     'TWI_BOUNDED_TIMEOUT_RED');faults++;
    const covered=overlap(w,twiStart,twiEnd);
    if(covered>0)maskInTwi++;
    if(covered>0&&covered<twiEnd-twiStart)openGaps++;
   } else must(!twiStart&&!twiEnd,'FAULT_IN_NEGATIVE_CONTROL');
   split+=num(f,'back_to_back');
   windowsTotal+=w.length;maxSpan=Math.max(maxSpan,closed*1e6/hz);
   maxLegacy=Math.max(maxLegacy,legacy*1e6/hz);
   runs++;
  }
 }
 must(runs===144&&positive===96&&negative===48&&faults===72&&
  sampled===288&&early===24&&seen.size===144,'NOT_FULL_PHASE_SWEEP');
 for(const shift of shifts)for(const p of profiles)for(const mode of modes)
  for(const phase of [0,2])for(const twi of [0,1])
   must(seen.has([shift,p.hz,mode,phase,twi].join('/')),
    'MISSING_CARTESIAN_AXIS');
 must(windowsTotal>0&&maxLegacy>1200&&maxLegacy<1600,
  'SREG_WINDOW_OBSERVATION_MISSING');
 /* Observed source-coupled RED/green fingerprint, not a theoretical claim
  * that all TWI wait windows necessarily equal hardware IRQ-disabled spans. */
 must(windowsTotal===64166&&sampleMasked===81&&waitSampled===54&&
  waitNotMasked===0&&openGaps===0&&maskInTwi===72&&uncertain===101&&
  censoredBeyondFocus===10&&split===0&&
  Math.abs(maxSpan-1501.75)<0.2&&Math.abs(maxLegacy-1501.75)<0.2,
  'SOURCE_SREG_STOP_PHASE_FINGERPRINT_CHANGED');
 console.log('SOFT42_SREG_PHASE_GATE=PASS SOURCE_AVR_8_16=144/144 '+
  'SOURCE_SINGLE_X='+positive+'/96 OMITTED_X_NEGATIVES='+negative+'/48 '+
  'TWI_BOUNDED_TIMEOUTS='+faults+'/72 USB_PHASE_SHIFTS_US='+shifts.join(',')+
  ' X_LAST_SIMAVR_PRE_FIRST_STOP='+early+'/96 '+
  'SOURCE_SREG_WINDOWS='+windowsTotal+' MAX_CLOSED_MASK_US='+maxSpan.toFixed(1)+
  ' HISTORICAL_MAX_IRQ_MASK_US='+maxLegacy.toFixed(1)+
  ' BACK_TO_BACK_ISR_SPLITS='+split+
  ' RIGHT_CENSORED_OUTSIDE_FOCUS='+censoredBeyondFocus+
  ' STOP4_5_6_MODEL_POINTS='+sampled+' SREG_MASKED_SAMPLES='+sampleMasked+
  ' TWI_WAIT_COVERS_SAMPLES='+waitSampled+
  ' TWI_WAIT_WITHOUT_SREG_MASK='+waitNotMasked+
  ' TWI_WAIT_HAS_UNMASKED_GAPS='+openGaps+
  ' TWI_WITH_MASK_WINDOWS='+maskInTwi+
  ' UART_SAMPLE_CLOCK_BOUNDARY_REVIEW='+uncertain+
  ' ORACLE_NEGATIVE_CONTROLS='+controls+
  ' DOR_WAITING_OR_INCOMING_LOSS_POLICY=MODEL_ONLY '+
  ' ACTUAL_RXD_WAVEFORM_NOT_SIMULATED PHYSICAL_DOR_NOT_RUN '+
  ' MOTOR_T_STOP_NOT_RUN RELEASE_BLOCKED');
}catch(e){
 console.error('SOFT42_SREG_PHASE_GATE=FAIL '+e.message);
 process.exitCode=2;
}finally{
 if(scratch)fs.rmSync(scratch,{recursive:true,force:true});
}
