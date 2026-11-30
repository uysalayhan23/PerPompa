#!/usr/bin/env node
'use strict';
/* SOFT-41: first-STOP-bit-sample versus full-frame RXC discrimination on the
 * real compiled AVR's UDR0 PC, plus a deliberately separate identity-preserving
 * 2-RXB+shift/DOR MODEL. No physical USART or motor safety PASS is possible. */
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const crypto=require('node:crypto');
const tests=__dirname,root=path.resolve(tests,'..');
const gate=path.join(tests,'v107-avr-soft40-single-stop-gate.cjs');
const profiles=[{hz:16000000,ubrr:207},{hz:8000000,ubrr:103}];
function must(ok,msg){if(!ok)throw Error(msg);}
function blob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function fields(line,key){must(line.startsWith(key+' '),'BAD_LINE_'+key);
 return Object.fromEntries(line.slice(key.length+1).split(' ').map(p=>p.split('=')));}
function integer(f,k){must(/^\d+$/.test(f[k]||''),'NON_NUMERIC_'+k);return Number(f[k]);}
function near(a,b,delta=2){return Math.abs(a-b)<=delta;}

/* Source-and-cycle-coupled observational evidence, *not* a silicon UART.
 * The source itself locks the fixed AVR ELF and corrected simavr C model. */
let records=[];
function avrCases(elf16,elf8){
 const r=cp.spawnSync(process.execPath,[gate,elf16,elf8],{
  encoding:'utf8',timeout:300000,maxBuffer:12*1024*1024,
  env:{...process.env,PERPOMPA_SOFT41_TRACE:'1'}});
 must(!r.error&&r.status===0,'SOFT40_PARENT_GATE_RED_'+r.status+' '+String(r.stdout).slice(-800)+' '+String(r.stderr).slice(-600));
 must(r.stdout.includes('SOFT40_SINGLE_X_GATE=PASS AVR_POSITIVE=32/32 OMITTED_X_NEGATIVE=16/16'),
  'BASELINE_NOT_48_PASS');
 records=r.stdout.split(/\r?\n/).filter(s=>s.startsWith('SOFT41_AVR_CASE '))
  .map(s=>fields(s,'SOFT41_AVR_CASE'));
 must(records.length===48,'MISSING_48_SOURCE_CASES');
}

/* ATmega328P datasheet §19.7/§19.8: U2X=1, 8 samples/bit. Majority
 * votes 4/5/6; all three sample points are modelled, while the conservative
 * "physically impossible" check uses the earliest FIRST STOP sample (4).
 * The UART may transfer well BEFORE the complete 10-bit 1040us line frame. */
function bitCycles(hz){const p=profiles.find(v=>v.hz===hz);must(p,'BAD_CLOCK');
 const b=8*(p.ubrr+1);must(b*10===hz*1040/1000000,'BAUD_DRIFT');return b;}
function samplePoints(hz){const bit=bitCycles(hz);return [4,5,6].map(n=>
  Math.round((9+(n-1)/8)*bit));}
function sampleStop(levels){must(levels.length===3,'THREE_SAMPLES_REQUIRED');
 return levels.filter(Boolean).length>=2;}

/* Hardware-intended MODEL. Each frame's start and sampled STOP is an event;
 * two completed unread frames may occupy RXB, with one third in shift. If a
 * new START occurs at that occupancy, DOR is flagged and the waiting identity
 * is treated as lost by this candidate policy. The datasheet defines DOR,
 * not the exact lost identity: REAL_LOST_ID=NOT_OBSERVED. CPU service is a
 * synthetic 48 AVR cycles, not a measured worst-case firmware ISR latency. */
function model({hz,bytes,spacing=1040,maskEndUs=0,maskStartUs=0,
 serviceCycles=48,fifoSize=2,stopSamples=[1,1,1]}){
 const cycle=us=>Math.round(us*hz/1000000),bit=bitCycles(hz);
 const events=[],fifo=[],delivered=[],lost=[],dorStarts=[],errors=[];
 const firstSample=samplePoints(hz)[0];
 bytes.forEach((value,id)=>{
  const start=cycle(id*spacing);
  events.push({at:start,kind:'start',id,value});
  events.push({at:start+Math.round(bit*9)+Math.round((6-1)*bit/8),
   kind:'stop',id,value});
 });
 if(maskStartUs>0)events.push({at:cycle(maskStartUs),kind:'mask'});
 if(maskEndUs>0)events.push({at:cycle(maskEndUs),kind:'unmask'});
 const priority={stop:0,start:1,mask:2,unmask:3,read:4};
 const order=()=>events.sort((a,b)=>a.at-b.at||priority[a.kind]-priority[b.kind]);
 order();
 let waiting=null,masked=maskStartUs===0&&maskEndUs>0,queued=false,dorPending=false;
 const enqueue=at=>{if(masked||queued||!fifo.length)return;
  queued=true;events.push({at:at+serviceCycles,kind:'read'});order();};
 while(events.length){
  const e=events.shift();
  if(e.kind==='mask')masked=true;
  else if(e.kind==='unmask'){masked=false;enqueue(e.at);}
  else if(e.kind==='start'){
   if(fifo.length===fifoSize&&waiting){lost.push(waiting);waiting=null;
    dorStarts.push(e.id);dorPending=true;}
  }else if(e.kind==='stop'){
   if(!sampleStop(stopSamples))errors.push({id:e.id,type:'FE'});
   const entry={value:e.value,id:e.id,status:(sampleStop(stopSamples)?0:0x10)};
   if(fifo.length<fifoSize)fifo.push(entry);
   else if(!waiting)waiting=entry;
   else {lost.push(waiting);waiting=entry;dorStarts.push(e.id);dorPending=true;}
   enqueue(e.at);
  }else if(e.kind==='read'){
   queued=false;
   if(!masked&&fifo.length){const next=fifo.shift();
    // DOR association to one UCSR status here is only an oracle convention.
    delivered.push({...next,status:next.status|(dorPending?0x08:0)});
    dorPending=false;
    if(waiting){fifo.push(waiting);waiting=null;}
   }
   enqueue(e.at);
  }
 }
 return{delivered,lost,dorStarts,errors,firstSample};
}

function modelCheck(){
 let tests=0,stopLost=0,stopKept=0,fe=0,alternates=0;
 let fourByteLost=0,fourByteKept=0;
 for(const {hz} of profiles){
  const samples=samplePoints(hz),bit=bitCycles(hz);
  must(samples[0]===Math.round(bit*9.375)&&samples[1]===Math.round(bit*9.5)&&
   samples[2]===Math.round(bit*9.625),'STOP_SAMPLE_4_5_6_RED');tests++;
  must(samples[0]<bit*10&&samples[2]<bit*10,'STOP_SAMPLE_BEFORE_FRAME_END');tests++;
  must(sampleStop([1,1,0])&&sampleStop([0,1,1])&&
   !sampleStop([1,0,0])&&!sampleStop([0,0,1]),'STOP_MAJORITY_RED');tests+=4;
  // Test-first RED: blindly treating <full 1040us as impossible would reject
  // a legal 1001us read; now the proper first-STOP-sample oracle accepts it.
  const validEarly=bit*9.625;
  must(validEarly<bit*10&&validEarly>=samples[0],
   'FULL_FRAME_AS_RXC_ALTERNATE_CAUGHT');alternates++;
  for(const spacing of [1040,1042])for(const slot of [0,1,2,3,4]){
   const bytes=['a','b','c','d','e'];bytes[slot]='x';
   const clear=model({hz,bytes,spacing});
   must(clear.delivered.map(v=>v.value).join('')===bytes.join('')&&
    !clear.lost.length&&!clear.dorStarts.length,'NO_FAULT_IDENTITY_RED');tests++;
   const blocked=model({hz,bytes,spacing,maskEndUs:6000});
   must(blocked.dorStarts.length>0,'DOR_NEGATIVE_ORACLE_RED');tests++;
   const predicted=blocked.lost.some(v=>v.value==='x');
   must(predicted===(slot===2||slot===3),'MODEL_STOP_IDENTITY_RED_'+hz+'/'+slot);tests++;
   if(predicted)stopLost++;else stopKept++;
   /* The 64-cell alternate is explicitly NOT silicon: it misses DOR. */
   const fake64=model({hz,bytes,spacing,maskEndUs:6000,fifoSize:64});
   must(fake64.dorStarts.length===0&&fake64.lost.length===0,'FIFO64_ALTERNATE_NOT_DISTINCT');alternates++;
  }
  const wrongStop=model({hz,bytes:['x'],stopSamples:[0,0,1]});
  must(wrongStop.errors.length===1&&wrongStop.delivered[0].status===0x10,
   'FE_STATUS_NEGATIVE_RED');fe++;tests++;
  const validStop=model({hz,bytes:['x'],stopSamples:[1,1,1]});
  must(validStop.delivered.length===1&&
   (validStop.delivered[0].status&0x04)===0,
   '8N1_UPE_MUST_BE_ZERO');tests++;
  const oneFault=model({hz,bytes:[' ','\r','x','\n'],maskEndUs:1502});
  must(oneFault.dorStarts.length===0&&oneFault.lost.length===0&&
   oneFault.delivered.some(v=>v.value==='x'),
   '1502US_MASK_FALSE_DOR');tests++;
  /* Actual SOFT-40 parser-neutral single/4-byte patterns under a deliberately
   * hypothetical 6000us uninterrupted mask, NOT the observed 1251/1502us. */
  for(const spacing of [1040,1042])for(const p of [
   {mode:'single',bytes:['x'],lost:false},
   {mode:'white_x',bytes:[' ','\r','x','\n'],lost:true},
   {mode:'x_first',bytes:['x','\r',' ','\n'],lost:false},
   {mode:'x_last',bytes:[' ','\r',' ','x'],lost:false},
   {mode:'no_x',bytes:[' '],lost:false},
   {mode:'white_no_x',bytes:[' ','\r',' ','\n'],lost:false}
  ]){
   const pModel=model({hz,bytes:p.bytes,spacing,maskEndUs:6000});
   const xLost=pModel.lost.some(v=>v.value==='x');
   must(xLost===p.lost,'FOUR_BYTE_MODEL_IDENTITY_RED_'+hz+'/'+p.mode);
   if(p.bytes.includes('x')){
    if(xLost)fourByteLost++;else fourByteKept++;
   }
   tests++;
  }
 }
 must(stopLost===8&&stopKept===12,'DOR_IDENTITY_TOTALS');
 must(fourByteLost===4&&fourByteKept===12,'FOUR_BYTE_MODEL_TOTALS');
 return {tests,stopLost,stopKept,fe,alternates,fourByteLost,fourByteKept};
}

try{
 must(process.argv.length===4,'USAGE: gate pinned16.elf pinned8.elf');
 // Gate instrumented only with a new read-only opt-in line, no shared C edit.
 const src=fs.readFileSync(gate,'utf8');
 must(blob(Buffer.from(src))==='06e9ea34c99ad71554141898cc2e44941f94c3e4',
  'SOFT40_PARENT_GATE_CHANGED');
 must(src.includes('SOFT41_AVR_CASE hz=')&&src.includes('PERPOMPA_SOFT41_TRACE'),
  'SOFT41_TRACE_MISSING');
 const origProbe=fs.readFileSync(path.join(tests,'v107-avr-stop-probe.c'));
 must(blob(origProbe)==='d8b00f38b37d418c363cb5b6affaa220441e3285',
  'SHARED_PROBE_CHANGED');
 const m=modelCheck();avrCases(process.argv[2],process.argv[3]);
 let x=0,neg=0,impossible=0,valid=0,underFull=0,masked=0,maxMask=0;
 const byMode={};
 const modes=['usb_wire_s40_single','usb_wire_s40_white_x','usb_wire_s40_x_first',
  'usb_wire_s40_x_last','usb_wire_s40_no_x','usb_wire_s40_white_no_x'];
 for(const f of records){
  const hz=integer(f,'hz'),mode=f.mode,phase=integer(f,'phase');
  must(profiles.some(p=>p.hz===hz)&&[0,2].includes(phase)&&modes.includes(mode),
   'INVALID_CASE_AXIS');
  const stuck=integer(f,'twi');must(stuck===0||stuck===1,'INVALID_TWI');
  const count=integer(f,'x_count'),stop=integer(f,'x_udr_cycle');
  const xStart=integer(f,'x_start_cycle'),mask=integer(f,'max_irq_mask_cycles');
  maxMask=Math.max(maxMask,mask*1e6/hz);
  const key=hz+'/'+mode+'/phase'+phase+'/TWI'+stuck;
  must(!byMode[key],'DUPLICATE_CASE_'+key);byMode[key]=true;
  must(integer(f,'stored')===integer(f,'read')&&integer(f,'rx_isr')>0,
   'AVR_BYTE_IDENTITY_OR_ISR_RED_'+key);
  if(stuck){must(integer(f,'twi_timeout_cycle')>integer(f,'twi_start_cycle')&&
    integer(f,'twi_start_cycle')>0,'TWI_WAIT_NOT_INSTRUCTION_TRACED');masked++;}
  if(count===0){must(stop===0&&xStart===0&&integer(f,'first_usb_stop_cycle')===0,
    'NO_X_NEGATIVE_FAIL_'+key);neg++;continue;}
  must(count===1&&stop>xStart&&integer(f,'first_usb_stop_cycle')>stop,
   'UNIQUE_X_PC_OR_STOP_RED_'+key);x++;
  must((integer(f,'x_status')&0x1c)===0,
   'UCSR0A_DOR_FE_UPE_SOURCE_STATUS_RED_'+key);
  const delta=stop-xStart,first=samplePoints(hz)[0],full=bitCycles(hz)*10;
  if(delta<full)underFull++;
  if(delta<first){impossible++;must(mode==='usb_wire_s40_x_last',
    'PRE_STOP_SAMPLE_UNEXPECTED_MODE_'+key);}
  else valid++;
  if(mode==='usb_wire_s40_x_last')
   must(delta<first/4,'EXPECTED_FIFO64_EARLY_READ_RED_'+key);
  else must(delta>=first,'UNEXPECTED_HARDWARE_PRE_SAMPLE_READ_'+key);
 }
 must(records.length===48&&x===32&&neg===16&&impossible===8&&underFull===8&&
  masked===24&&Object.keys(byMode).length===48,'INCOMPLETE_AVR_HARDWARE_DIFFERENTIAL');
 for(const {hz} of profiles)for(const mode of modes)for(const phase of [0,2])for(const twi of [0,1])
  must(byMode[hz+'/'+mode+'/phase'+phase+'/TWI'+twi],
   'MISSING_CARTESIAN_CASE_'+hz+'/'+mode+'/'+phase+'/'+twi);
 must(maxMask>1200&&maxMask<1600,'MASK_MEASUREMENT_MISSING');
 console.log('SOFT41_RXB_STOP_GATE=PASS AVR_SOURCE_TRACE=48/48 UNIQUE_X=32/32 '+
  'X_OMITTED_NEGATIVES=16/16 TWI_TIMEOUTS=24/24 '+
  'PRE_FIRST_STOP_SAMPLE_SIMAVR_UDR='+impossible+'/32 '+
  'SOURCE_ISR_X_LAST_PREMATURE=8/8 FIRST_STOP_SAMPLE_4_5_6 '+
  'MODEL_TESTS='+m.tests+' MODEL_LOST_X='+m.stopLost+
  ' MODEL_KEPT_X='+m.stopKept+' MODEL_FE_NEGATIVES='+m.fe+
  ' FOUR_BYTE_6000US_MODEL_LOST_X='+m.fourByteLost+
  ' FOUR_BYTE_6000US_MODEL_KEPT_X='+m.fourByteKept+
  ' MODEL_ALTERNATE_CONTROLS='+m.alternates+' MODEL_FIFO2_SHIFT_NOT_SILICON '+
  'MODEL_DOR_BYTE_IDENTITY_NOT_PHYSICALLY_OBSERVED '+
  'MAX_IRQ_MASK_US='+maxMask.toFixed(1)+' ACTUAL_SREG_OVERLAP=NOT_TRACED '+
  'PHYSICAL_DOR_NOT_RUN MOTOR_T_STOP_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error('SOFT41_RXB_STOP_GATE=FAIL '+e.message);process.exitCode=2;}
