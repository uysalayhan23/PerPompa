#!/usr/bin/env node
'use strict';
/* SOFT-39: independently distinguish the pinned simavr phantom parity bit
 * from real AVR 8N1 framing, using actual compiled UDR0-read instruction
 * timestamps and a byte-identity RXB(2)+shift STOP-loss *model*. The latter
 * does not simulate a physical UART, and never declares a product PASS. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const clocks=[
 {hz:16000000,flash:27712,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5',ubrr:207},
 {hz:8000000,flash:27708,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9',ubrr:103}
];
const pinned='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const uartSha='e4e51b9d6f77c1cffd9251fa6c2be548dea4494c372084c84044775b7e3a10f9';
const eepeSha='c999debe70f2383d322173520c581b13f2fad09970977ff3caff5112880711b5';
const old='int word_size = 1 /* start */ + db /* data bits */ + 1 /* parity */ + sb /* stops */;';
const replacement=`/* SOFT-39 TEST MODEL ONLY: AVR USART parity is absent when UPMn=0.
     * UPMn occupies bits 5:4 of UCSRnC for the pinned ATmega328P. */
    int parity_bits = ((avr->data[p->usbs.reg] >> 4) & 3) != 0;
    int word_size = 1 /* start */ + db /* data bits */ + parity_bits + sb /* stops */;`;
function must(ok,msg){if(!ok)throw Error(msg);}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function blob(b){return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
function run(cmd,args,env={}){
 const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:360000,maxBuffer:8*1024*1024,
  env:{...process.env,...env}});
 must(!r.error&&r.status===0,'EXEC_'+path.basename(cmd)+'_'+r.status+' '+
  String(r.stderr||'').slice(-400)+' '+String(r.stdout||'').slice(-500));
 return r.stdout;
}
function fields(log,key){
 const row=log.split(/\r?\n/).find(s=>s.startsWith(key+' '));
 must(row,'NO_'+key);
 return Object.fromEntries(row.slice(key.length+1).split(' ').map(s=>s.split('=')));
}
function times(series){
 must(/^\d+(,\d+)*,$/.test(series),'INVALID_CYCLE_TRACE_'+series);
 return series.split(',').filter(Boolean).map(Number);
}
/* Byte-identity *bounded oracle*: no simavr read timestamps. RXC becomes
 * eligible at the first STOP-bit sample; global interrupts are masked until
 * maskEnd. A synthetic 48-cycle ISR-to-UDR service latency (>= hardware's
 * four-cycle entry, but not a measured worst-case ISR bound) prevents the
 * physically impossible zero-cycle FIFO draining on unmask. This is NOT a
 * closed-loop AVR execution or complete hardware USART implementation. */
function rxOracle({hz,bytes,maskEndUs,spacingUs=1040,sampleBits=9.5}){
 const clock=clocks.find(c=>c.hz===hz);
 must(clock,'UNSUPPORTED_CLOCK');
 const cyclesPerBit=8*(clock.ubrr+1);
 const microsToCycles=u=>Math.round(u*hz/1000000);
 const events=[];
 bytes.forEach((value,i)=>{
  const at=microsToCycles(i*spacingUs);
  events.push({at,kind:'start',value,i});
  events.push({at:at+Math.round(cyclesPerBit*sampleBits),kind:'sample',value,i});
 });
 const maskEnd=microsToCycles(maskEndUs);
 events.push({at:maskEnd,kind:'unmask'});
 const priority={sample:0,start:1,unmask:2,service:3};
 events.sort((a,b)=>a.at-b.at||priority[a.kind]-priority[b.kind]);
 const fifo=[],delivered=[],lost=[],dorStarts=[];
 let waiting=null,masked=maskEnd>0,serviceQueued=false;
 const serviceCycles=48;
 const queueRead=now=>{
  if(masked||serviceQueued||!fifo.length)return;
  serviceQueued=true;
  events.push({at:now+serviceCycles,kind:'service'});
  events.sort((a,b)=>a.at-b.at||priority[a.kind]-priority[b.kind]);
 };
 while(events.length){
  const e=events.shift();
  if(e.kind==='unmask'){masked=false;queueRead(e.at);}
  else if(e.kind==='service'){
   serviceQueued=false;
   if(!masked&&fifo.length){
    delivered.push(fifo.shift());
    if(waiting){fifo.push(waiting);waiting=null;}
   }
   queueRead(e.at);
  }
  else if(e.kind==='start'){
   if(fifo.length===2&&waiting){
    lost.push(waiting);dorStarts.push(e.i);waiting=null;
   }
  }else{
   const b={value:e.value,id:e.i,ready:e.at};
   if(fifo.length<2)fifo.push(b);
   else if(!waiting)waiting=b;
   else {lost.push(waiting);waiting=b;dorStarts.push(e.i);}
   queueRead(e.at);
  }
 }
 return{delivered:delivered.map(x=>x.value).join(''),lost:lost.map(x=>x.value).join(''),
  lostIds:lost.map(x=>x.id),dorStarts};
}
/* test-first independent positive/negative DOR boundaries, unique x STOP
 * location, baud/clock parity, FIFO states and model-only EEPE ring pressure. */
let oracleTests=0,stopLost=0,stopKept=0;
for(const {hz,ubrr} of clocks){
 const bit=8*(ubrr+1);
 must(bit===hz*104/1000000,'BAUD_BIT_CELL');
 must(10*bit===hz*1040/1000000,'AVR_8N1_FRAME');
 must(11*bit===hz*1144/1000000,'SIMAVR_PHANTOM_PARITY');
 for(const spacing of [1040,1042]){
  for(const sampleBits of [9.5,10]){
   for(const slot of [0,1,2,3,4]){
    const bytes=['a','b','c','d','e'];bytes[slot]='x';
    /* 3 samples are available before the fourth start at 3120us. */
    const blocked=rxOracle({hz,bytes,maskEndUs:5000,spacingUs:spacing,sampleBits});
    const clear=rxOracle({hz,bytes,maskEndUs:0,spacingUs:spacing,sampleBits});
    must(clear.delivered===bytes.join('')&&!clear.dorStarts.length&&
     !clear.lostIds.length,'NO_FAULT_DROP');
    /* Two successive overrun STARTs can discard the third AND fourth
     * completed characters; never assume one DOR means one lost STOP. */
    const wantsLoss=slot===2||slot===3;
    must(blocked.lostIds.includes(slot)===wantsLoss,
     'STOP_IDENTITY_MODEL_RED_'+JSON.stringify({hz,spacing,sampleBits,slot,blocked}));
    if(wantsLoss)stopLost++;else stopKept++;
    oracleTests+=2;
   }
   /* Fourth-START interrupt-mask boundary -1/+1 CPU clock vs fully
    * disabled at START, with no early hardware UDR read permitted. */
   const at=3*spacing;
   const early=rxOracle({hz,bytes:['a','b','x','d'],maskEndUs:at-49e6/hz,spacingUs:spacing,sampleBits});
   const tooLate=rxOracle({hz,bytes:['a','b','x','d'],maskEndUs:at-1e6/hz,spacingUs:spacing,sampleBits});
   const late=rxOracle({hz,bytes:['a','b','x','d'],maskEndUs:at+1e6/hz,spacingUs:spacing,sampleBits});
   /* At exactly 10-bit sample and 1040us spacing, the third byte's
    * first STOP sample ties the fourth START; same-cycle ordering is
    * implementation sensitive, so the late-mask positive is REVIEW. */
   must(early.delivered.includes('x')&&!early.lostIds.includes(2),'EARLY_UNMASK_STOP');
   if(sampleBits===9.5){
    must(tooLate.lostIds.includes(2)&&late.lostIds.includes(2),'FOURTH_START_DOR');
    stopLost+=2;
   }
   oracleTests+=3;
  }
 }
}
let temp;
try{
 must(process.argv.length===4,'USAGE: gate official16.elf official8.elf');
 for(const [name,expected] of [
  [path.join(root,'Peristaltic_Pump_Software_v1.07.ino'),'1ca53e176c34234ddb422caa1ba367ef6bedebe6'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino'),'957f963c1d4f59a04f18a896e9f6c92890061a49'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.05','Peristaltic_Pump_Software_v1.05.ino'),'b737292fdf33eec5aa62dac662d698f0dc705c01']])
  must(blob(fs.readFileSync(name))===expected,'SOURCE_UNPINNED');
 const original=process.env.PERPOMPA_SOFT36_NOMINAL_SIMAVR_DIR;
 const corrected=process.env.PERPOMPA_SOFT39_8N1_SIMAVR_DIR;
 must(original&&corrected&&original!==corrected,'SEPARATE_SIMAVR_LIBS_REQUIRED');
 for(const sim of [original,corrected]){
  must(run('git',['-C',sim,'rev-parse','HEAD']).trim()===pinned,'SIMAVR_REV_CHANGED');
  must(sha(fs.readFileSync(path.join(sim,'simavr','sim','avr_eeprom.c')))===eepeSha,'EEPE_CHANGED');
 }
 const origC=fs.readFileSync(path.join(original,'simavr','sim','avr_uart.c'),'utf8');
 const newC=fs.readFileSync(path.join(corrected,'simavr','sim','avr_uart.c'),'utf8');
 must(sha(Buffer.from(origC))===uartSha&&origC.includes(old),'PINNED_UART_UNAVAILABLE');
 must(newC===origC.replace(old,replacement),'UART_8N1_OVERLAY_NOT_CORRECTED');
 const arch=run('gcc',['-dumpmachine']).trim();
 const lib=sim=>path.join(sim,'simavr','obj-'+arch,'libsimavr.a');
 for(const sim of [original,corrected])must(fs.statSync(lib(sim)).size>100000,'MISSING_LIB_'+sim);
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft39-'));
 const make=path.join(temp,'maker');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',root,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',make]);
 const folder=path.join(temp,'fixtures');fs.mkdirSync(folder);
 const m=run(make,[folder]);
 must(m.includes('SOURCE_FIXTURES=38/38 MODEL_PASS'),'FIXTURE_MAKER');
 const fixture=Object.fromEntries(m.split(/\r?\n/).filter(s=>s.startsWith('SOFT24_FIXTURE '))
  .map(s=>{const f=fields(s,'SOFT24_FIXTURE');return[`${f.hz}:${f.name}`,f];}));
 let comparisons=0,allQualified=0,allTimeouts=0,reboots=0,eepromEquals=0;
 for(const [idx,c] of clocks.entries()){
  const elf=path.resolve(process.argv[idx+2]);
  const flash=path.join(temp,c.hz+'.bin');
  run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',['-O','binary','-j','.text','-j','.data',elf,flash]);
  const b=fs.readFileSync(flash);
  must(b.length===c.flash&&sha(b)===c.sha,'FLASH_UNPINNED_'+c.hz);
  const symbols=run(process.env.PERPOMPA_AVR_NM||'avr-nm',['--defined-only',elf]).split(/\r?\n/);
  const addr=s=>{
   const row=symbols.find(x=>x.trim().endsWith(' '+s));must(row,'NO_SYMBOL_'+s);
   return '0x'+(parseInt(row.trim().split(/\s+/)[0],16)&65535).toString(16);
  };
  const dis=run(process.env.PERPOMPA_AVR_OBJDUMP||'avr-objdump',['-d',elf]);
  const section=dis.match(/<__vector_18>:\n([\s\S]*?)(?=\n\n)/);
  must(section,'NO_UART_ISR');
  const udrReads=[...section[1].matchAll(/^\s*([0-9a-f]+):[^\n]*\bld\s+r25,\s*Z\s*$/gm)];
  must(udrReads.length===1,'UNIQUE_UDR_PC');
  const f=fixture[`${c.hz}:slotB_complete`];must(f&&f.boot==='0','NO_UNLOCKED_FIXTURE');
  const base=[flash,String(c.hz),'140000000',
   ...[13,16,18,19,24].map(n=>addr('__vector_'+n)),addr('__brkval'),addr('__heap_start')];
  const ui=[addr('lcd_init_ok'),addr('menu_number_1'),addr('in_menu'),addr('in_action'),addr('migrationBoot')];
  const env={
   PERPOMPA_SOFT31_PENDING_ADDR:addr('remote_pulse_irq_pending'),
   PERPOMPA_SOFT31_STARTED_ADDR:addr('remote_started'),
   PERPOMPA_SOFT31_RNG_ADDR:addr('rng_running'),
   PERPOMPA_SOFT31_MODE_ADDR:addr('remote_mode_seen'),
   PERPOMPA_SOFT31_MENU_TABLE_ADDR:addr('menu'),
   PERPOMPA_SOFT24_RNG_ADDR:addr('rng_running'),
   PERPOMPA_SOFT24_USB_ADDR:addr('usb_start'),
   PERPOMPA_SOFT24_REMOTE_ADDR:addr('remote_armed'),
   PERPOMPA_SOFT32_MILLIS_ADDR:addr('timer0_millis'),PERPOMPA_SOFT32_TIMER0_WRAP:'1',
   PERPOMPA_SOFT34_START_MS:'100',PERPOMPA_SOFT34_COUNT:'5',
   PERPOMPA_SOFT34_PERIOD_MS:'95',PERPOMPA_SOFT34_WIDTH_MS:'40',
   PERPOMPA_SOFT34_STABLE_ADDR:addr('remote_pulse_irq_stable'),
   PERPOMPA_SOFT34_OVERFLOW_ADDR:addr('remote_pulse_irq_overflow'),
   PERPOMPA_SOFT34_LCD_PC:addr('_Z10update_lcdv'),
   PERPOMPA_SOFT34_STOP_PC:addr('twi_stop'),
   PERPOMPA_SOFT34_TIMEOUT_PC:addr('twi_handleTimeout'),
   PERPOMPA_SOFT35_EEPE_US:'0',PERPOMPA_SOFT35_EEREAD_PC:addr('eeprom_read_byte'),
   PERPOMPA_SOFT35_EEWRITE_PC:addr('eeprom_write_r18'),
   PERPOMPA_SOFT36_NOMINAL:'1',PERPOMPA_SOFT38_UDR_PC:'0x'+udrReads[0][1],
   ...(idx?{PERPOMPA_SOFT31_SLOW:'1'}:{})
  };
  for(const {twi,uart} of [{twi:0,uart:500},{twi:25000,uart:25000}]){
   const observations=[];
   for(const [model,sim] of [['original',original],['10bit',corrected]]){
    const probe=path.join(temp,'probe-'+model);
    if(!fs.existsSync(probe))run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
     '-I',path.join(sim,'simavr','sim'),path.join(__dirname,'v107-avr-stack-probe.c'),
     lib(sim),'-lm','-o',probe]);
    const eep=path.join(temp,[model,c.hz,twi,uart].join('-')+'.eep');
    const log=run(probe,[...base,'--soft31-encoder',ui[0],f.file,...ui.slice(1),eep],{
     ...env,PERPOMPA_SOFT31_SCENARIO:'hold_to_pulse_idle',
     PERPOMPA_SOFT37_PHASE_US:String(twi),PERPOMPA_SOFT37_SPAN_US:String(500000-twi),
     PERPOMPA_SOFT37_UART_US:String(uart)});
    const trace=fields(log,'SOFT38_UART_TRACE_RESULT');
    const pin=fields(log,'SOFT34_PIN_RESULT'),encoder=fields(log,'SOFT31_ENCODER_RESULT');
    const phase=fields(log,'SOFT37_PHASE_RESULT');
    const eepe=fields(log,'SOFT36_NOMINAL_RESULT'),stack=fields(log,'SOFT06_RESULT');
    const wrap=fields(log,'SOFT32_MENU_FAULT_RESULT');
    const starts=times(trace.starts_us),reads=times(trace.reads_us);
    must(starts.length===12&&reads.length>=1&&pin.qualified_low==='5'&&
     pin.overflow_seen==='1'&&pin.overflow_final==='0'&&pin.pending_final==='0'&&
     encoder.events==='90/90'&&encoder.save_seen==='1'&&encoder.in_action==='0'&&
     encoder.started==='0'&&encoder.steps==='0'&&encoder.pending==='0'&&encoder.rng==='0'&&
     eepe.windows==='7'&&Number(eepe.min_us)>=3399&&Number(eepe.max_us)<=3400&&
     eepe.overflow_during_eepe==='0'&&eepe.pending_eepe==='0'&&
     phase.rx_irq_while_fault==='0'&&phase.eepe_stop_wait==='0'&&
     phase.eepe_twi_isr==='0'&&phase.overflow_eepe==='0'&&phase.total_overflow==='1'&&
     (twi===0?Number(phase.timeouts)>0&&Number(phase.timeout_min_us)>=1000&&
      Number(phase.timeout_max_us)<=1800:phase.timeouts==='0')&&
     wrap.wrap==='1'&&wrap.rollover_seen==='1'&&
     stack.invalid_sp==='0'&&stack.heap_collision==='0'&&Number(stack.min_sim_heap_gap)>0,
     'AVR_SAFETY_GUARD_'+model+'/'+c.hz+'/'+twi+' '+JSON.stringify({trace,pin,phase,wrap,eepe,stack}));
    observations.push({model,firstRead:reads[0],firstStart:starts[0],qualified:Number(pin.qualified_low),
     timeouts:Number(phase.timeouts),eep,probe});
   }
   const before=observations[0],after=observations[1];
   const difference=before.firstRead-after.firstRead;
   /* A TWI ISR may mask both RXC opportunities until the same post-mask
    * instruction; first UDR read then need not move by the frame delta. */
   must(twi===0?(difference>=0&&difference<=113):(difference>=95&&difference<=113),
    'AVR_RXC_8N1_DELTA_RED_'+JSON.stringify({c,twi,observations}));
   const originalEep=fs.readFileSync(before.eep),correctedEep=fs.readFileSync(after.eep);
   must(originalEep.length===1024&&originalEep.equals(correctedEep),
    'EEPROM_DIFFERENTIAL_'+c.hz+'/'+twi);eepromEquals++;
   const rebootFile=path.join(temp,'reboot-'+c.hz+'-'+twi+'.eep');
   const reboot=fields(run(after.probe,[...base,'--soft31-reboot',ui[0],
    after.eep,...ui.slice(1),rebootFile],env),'SOFT31_REBOOT_RESULT');
   must(reboot.ready==='1'&&reboot.started==='0'&&reboot.rng==='0'&&
    reboot.eeprom_changed==='0'&&correctedEep.equals(fs.readFileSync(rebootFile)),
    'REBOOT_'+c.hz+'/'+twi);reboots++;
   comparisons++;allQualified+=after.qualified;allTimeouts+=after.timeouts;
   console.log(`SOFT39_8N1_AVR_PASS ${c.hz}/TWI${twi}/UART${uart} `+
    `FIRST_RX_11BIT_US=${before.firstRead} FIRST_RX_10BIT_US=${after.firstRead} `+
    `CORRECTION_US=${difference} SAVE_IDLE=PASS D5=${after.qualified}`);
  }
 }
 must(comparisons===4&&oracleTests===104&&stopLost>0&&stopKept>0&&allQualified===20&&
  reboots===4&&eepromEquals===4,
  'FINAL_MATRIX_INCOMPLETE');
 console.log(`SOFT39_UART_8N1_GATE=PASS AVR_DIFFERENTIAL=${comparisons}/4 `+
  `CYCLE_FIFO_ORACLE=${oracleTests}/104 MODEL_STOP_LOSS_CASES=${stopLost} `+
  `MODEL_STOP_KEPT_CASES=${stopKept} D5_QUALIFIED=${allQualified} `+
  `TWI_TIMEOUTS=${allTimeouts} EEPROM_IDENTICAL=${eepromEquals}/4 REBOOT=${reboots}/4 `+
  'HARDWARE_FIFO_AND_STOP_LOSS_MODEL_ONLY USB_ACTIVE_PUMP_NOT_EXERCISED '+
  'PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error('SOFT39_UART_8N1_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}
