#!/usr/bin/env node
'use strict';
/* SOFT-38: source/FLASH-pinned real-AVR UDR0 read trace, compared with an
 * independent ATmega328P two-stage FIFO + shift register timing oracle.
 * The oracle is datasheet-derived, not a measured physical USART waveform;
 * simavr's 64-slot FIFO must NOT be promoted to a DOR safety guarantee. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const clocks=[
 {hz:16000000,bytes:27712,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5'},
 {hz:8000000,bytes:27708,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9'}
];
const cases=[
 {fixture:'slotB_complete',mode:'hold',scenario:'hold_to_pulse_idle',locked:false,writes:7},
 {fixture:'slotB_first_ff',mode:'hold',scenario:'hold_to_pulse_idle',locked:false,writes:31},
 {fixture:'witness_damaged',mode:'pulse',scenario:'pulse_to_hold_idle',locked:true,writes:0}
];
const phases=[
 {twi:0,uart:500},
 {twi:0,uart:1500},
 {twi:1000,uart:500},
 {twi:1000,uart:1500},
 {twi:5000,uart:5500},
 {twi:25000,uart:25000}
];
function must(x,msg){if(!x)throw Error(msg);}
function run(cmd,args,env={}){
 const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:360000,maxBuffer:8*1024*1024,
  env:{...process.env,...env}});
 must(!r.error&&r.status===0,'EXEC_'+path.basename(cmd)+'_'+r.status+' '+
  String(r.stderr||'').slice(-400)+' '+String(r.stdout||'').slice(-400));
 return r.stdout;
}
function fields(log,key){
 const line=log.split(/\r?\n/).find(s=>s.startsWith(key+' '));
 must(line,'NO_'+key);
 return Object.fromEntries(line.slice(key.length+1).split(' ').map(s=>s.split('=')));
}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function blob(b){return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
function parseTimes(s){
 must(typeof s==='string'&&/^\d+(,\d+)*,$/.test(s),'BAD_TIME_SERIES_'+s);
 return s.split(',').filter(Boolean).map(Number);
}
/* Hardware oracle: each new START is capable of triggering DOR when the
 * two UDR receive levels are full AND the prior byte waits in shift.
 * Completions are 1042us after START; UDR reads are actual traced AVR PCs.
 * Simavr's own DOR and byte stream remain independent observations. */
function hardwareOracle(starts,reads){
 const events=[];
 for(const [i,t] of starts.entries()){
  events.push({at:t,kind:2,i});
  events.push({at:t+1042,kind:0,i});
 }
 for(const [i,t] of reads.entries())events.push({at:t,kind:1,i});
 events.sort((a,b)=>a.at-b.at||a.kind-b.kind);
 let fifo=0,shift=0,dor=0,completed=0,read=0,unmatched=0;
 const times=[];
 for(const e of events){
  if(e.kind===0){
   if(fifo<2)fifo++;
   else shift=1;
   completed++;
  }else if(e.kind===1){
   if(fifo){fifo--;read++;if(shift){fifo++;shift=0;}}
   else unmatched++;
  }else if(fifo===2&&shift){
   dor++;times.push(e.at);shift=0;
  }
 }
 return{dor,times,completed,read,unmatched};
}
/* Independent tiny positive and negative oracles, before AVR integration. */
for(const [start,read,expected] of [
 [[0,1042,2084,3126],[],1],
 [[0,1042,2084,3126],[1200,2200,3200],0],
 [[0,1042,2084,3126],[3100],0],
 [[0,1042,2084,3126],[5000],1]
]){
 const got=hardwareOracle(start,read);
 must(got.dor===expected,'HARDWARE_ORACLE_UNIT_RED_'+JSON.stringify({got,expected}));
}
let temp;
try{
 must(process.argv.length===4,'USAGE: uart-oracle pinned16.elf pinned8.elf');
 for(const [name,id] of [
  [path.join(root,'Peristaltic_Pump_Software_v1.07.ino'),'1ca53e176c34234ddb422caa1ba367ef6bedebe6'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino'),'957f963c1d4f59a04f18a896e9f6c92890061a49'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.05','Peristaltic_Pump_Software_v1.05.ino'),'b737292fdf33eec5aa62dac662d698f0dc705c01']])
  must(blob(fs.readFileSync(name))===id,'SOURCE_UNPINNED');
 const sim=process.env.PERPOMPA_SOFT36_NOMINAL_SIMAVR_DIR;
 must(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===
  '13d4ed32433ad7a37bb757b7e0f7dbb5373396c0','SIMAVR_UNPINNED');
 must(sha(fs.readFileSync(path.join(sim,'simavr','sim','avr_eeprom.c')))===
  'c999debe70f2383d322173520c581b13f2fad09970977ff3caff5112880711b5','EEPE_OVERLAY_UNPINNED');
 must(/DECLARE_FIFO\(uint16_t,\s*uart_fifo,\s*64\)/.test(fs.readFileSync(
  path.join(sim,'simavr','sim','avr_uart.h'),'utf8')),'SIMAVR_UART_FIFO_MODEL_CHANGED');
 const lib=path.join(sim,'simavr','obj-'+run('gcc',['-dumpmachine']).trim(),'libsimavr.a');
 must(fs.statSync(lib).size>100000,'MISSING_SIMAVR_LIB');
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft38-'));
 const probe=path.join(temp,'probe'),maker=path.join(temp,'maker');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 must(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),'SP_SELF_TEST');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',root,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const fixtures={};
 for(const [mode,extra] of [['hold',[]],['pulse',['--soft28-pulse']]]){
  const folder=path.join(temp,mode);fs.mkdirSync(folder);
  const out=run(maker,[folder,...extra]);
  must(out.includes('SOURCE_FIXTURES=38/38 MODEL_PASS'),'FIXTURE_MAKER');
  fixtures[mode]=new Map(out.split(/\r?\n/).filter(s=>s.startsWith('SOFT24_FIXTURE ')).
   map(s=>{const f=fields(s,'SOFT24_FIXTURE');return[`${f.hz}:${f.name}`,f];}));
 }
 let checked=0,actualDor=0,hardwareDor=0,misrepresented=0,nonDor=0,late=0;
 let earlySimavrReads=0;
 let qualified=0,reboots=0,modelTimeouts=0,busyRx=0,minHeap=Infinity;
 for(const [ci,c] of clocks.entries()){
  const elf=path.resolve(process.argv[ci+2]);
  const flash=path.join(temp,c.hz+'.bin');
  run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
   ['-O','binary','-j','.text','-j','.data',elf,flash]);
  const image=fs.readFileSync(flash);
  must(image.length===c.bytes&&sha(image)===c.sha,'FLASH_UNPINNED_'+c.hz);
  const nm=run(process.env.PERPOMPA_AVR_NM||'avr-nm',['--defined-only',elf]).split(/\r?\n/);
  const addr=name=>{
   const line=nm.find(s=>s.trim().endsWith(' '+name));
   must(line,'MISSING_'+name);
   return '0x'+(parseInt(line.trim().split(/\s+/)[0],16)&65535).toString(16);
  };
  const dis=run(process.env.PERPOMPA_AVR_OBJDUMP||'avr-objdump',['-d',elf]);
  const section=dis.match(/<__vector_18>:\n([\s\S]*?)(?=\n\n)/);
  must(section,'RX_VECTOR_NOT_FOUND');
  const udrReads=[...section[1].matchAll(/^\s*([0-9a-f]+):[^\n]*\bld\s+r25,\s*Z\s*$/gm)];
  must(udrReads.length===1,'UDR_READ_PC_UNRESOLVED');
  const udrPc='0x'+udrReads[0][1];
  const base=[flash,String(c.hz),'140000000',
   ...[13,16,18,19,24].map(n=>addr('__vector_'+n)),addr('__brkval'),addr('__heap_start')];
  const ui=[addr('lcd_init_ok'),null,addr('menu_number_1'),addr('in_menu'),
   addr('in_action'),addr('migrationBoot')];
  const env={
   PERPOMPA_SOFT31_PENDING_ADDR:addr('remote_pulse_irq_pending'),
   PERPOMPA_SOFT31_STARTED_ADDR:addr('remote_started'),
   PERPOMPA_SOFT31_RNG_ADDR:addr('rng_running'),
   PERPOMPA_SOFT31_MODE_ADDR:addr('remote_mode_seen'),
   PERPOMPA_SOFT31_MENU_TABLE_ADDR:addr('menu'),
   PERPOMPA_SOFT24_RNG_ADDR:addr('rng_running'),PERPOMPA_SOFT24_USB_ADDR:addr('usb_start'),
   PERPOMPA_SOFT24_REMOTE_ADDR:addr('remote_armed'),PERPOMPA_SOFT32_MILLIS_ADDR:addr('timer0_millis'),
   PERPOMPA_SOFT32_TIMER0_WRAP:'1',
   PERPOMPA_SOFT34_START_MS:'100',PERPOMPA_SOFT34_COUNT:'5',
   PERPOMPA_SOFT34_PERIOD_MS:'95',PERPOMPA_SOFT34_WIDTH_MS:'40',
   PERPOMPA_SOFT34_STABLE_ADDR:addr('remote_pulse_irq_stable'),
   PERPOMPA_SOFT34_OVERFLOW_ADDR:addr('remote_pulse_irq_overflow'),
   PERPOMPA_SOFT34_LCD_PC:addr('_Z10update_lcdv'),
   PERPOMPA_SOFT34_STOP_PC:addr('twi_stop'),
   PERPOMPA_SOFT34_TIMEOUT_PC:addr('twi_handleTimeout'),
   PERPOMPA_SOFT35_EEPE_US:'0',PERPOMPA_SOFT35_EEREAD_PC:addr('eeprom_read_byte'),
   PERPOMPA_SOFT35_EEWRITE_PC:addr('eeprom_write_r18'),
   PERPOMPA_SOFT36_NOMINAL:'1',PERPOMPA_SOFT38_UDR_PC:udrPc,
   ...(ci?{PERPOMPA_SOFT31_SLOW:'1'}:{})
  };
  for(const item of cases){
   const f=fixtures[item.mode].get(c.hz+':'+item.fixture);
   must(f&&f.boot===(item.locked?'2':'0'),'BAD_SOURCE_FIXTURE');
   for(const {twi,uart} of phases){
    const out=path.join(temp,[c.hz,item.mode,item.fixture,twi,uart].join('-')+'.eep');
    const log=run(probe,[...base,'--soft31-encoder',ui[0],f.file,
      ...ui.slice(2),out],{...env,PERPOMPA_SOFT31_SCENARIO:item.scenario,
      PERPOMPA_SOFT37_PHASE_US:String(twi),
      PERPOMPA_SOFT37_SPAN_US:String(500000-twi),
      PERPOMPA_SOFT37_UART_US:String(uart)});
    const v=fields(log,'SOFT31_ENCODER_RESULT');
    const n=fields(log,'SOFT36_NOMINAL_RESULT');
    const p=fields(log,'SOFT37_PHASE_RESULT');
    const q=fields(log,'SOFT34_PIN_RESULT');
    const t=fields(log,'SOFT38_UART_TRACE_RESULT');
    const s=fields(log,'SOFT06_RESULT');
    const tag=`${c.hz}/${item.fixture}/${twi}/${uart}`;
    must(v.events==='90/90'&&v.started==='0'&&v.steps==='0'&&v.rng==='0'&&
     v.in_action==='0'&&v.pending==='0'&&q.qualified_low==='5'&&
     q.overflow_seen===(item.locked?'0':'1')&&
     q.overflow_final==='0'&&q.pending_final==='0'&&
     n.windows===String(item.writes)&&n.overflow_during_eepe==='0'&&
     p.eepe_stop_wait==='0'&&p.eepe_twi_isr==='0'&&
     p.overflow_eepe==='0'&&p.rx_irq_while_fault==='0'&&
     p.total_overflow===(item.locked?'0':'1')&&
     s.invalid_sp==='0'&&s.heap_collision==='0',
     'UNSAFE_SAFETY_STATE_'+tag+' '+JSON.stringify({v,n,p,q}));
    const starts=parseTimes(t.starts_us),reads=parseTimes(t.reads_us);
    must(starts.length===12&&Number(t.inputs)===12&&reads.length>0&&
     Number(t.reads)===reads.length,'UART_TRACE_INCOMPLETE_'+tag+' '+JSON.stringify(t));
    const hw=hardwareOracle(starts,reads);
    /* The 64-slot simavr UART can expose a queued byte to firmware UDR0
     * *before* its 1042us frame has ended. Those reads have no hardware
     * counterpart; count them as model-fidelity failures and do not let
     * them drain the independent ATmega two-level FIFO oracle. */
    earlySimavrReads+=hw.unmatched;
    if(hw.dor&&p.dor_seen==='0')misrepresented++;
    if(hw.dor)hardwareDor++;
    else nonDor++;
    actualDor+=Number(p.dor_seen);
    if(twi>=5000)late++;
    checked++;qualified+=Number(q.qualified_low);
    modelTimeouts+=Number(p.timeouts);busyRx+=Number(p.uart_rx_eepe);
    minHeap=Math.min(minHeap,Number(s.min_sim_heap_gap));
    if(twi===0&&uart===500){
     const reboot=path.join(temp,tag.replaceAll('/','-')+'.reboot');
     const b=fields(run(probe,[...base,'--soft31-reboot',ui[0],out,
      ...ui.slice(2),reboot],env),'SOFT31_REBOOT_RESULT');
     must(b.ready==='1'&&b.started==='0'&&b.rng==='0'&&
      b.eeprom_changed==='0'&&fs.readFileSync(out).equals(fs.readFileSync(reboot)),
      'REBOOT_'+tag);reboots++;
    }
    console.log(`SOFT38_UART_PASS ${tag} AVR_UDR_READS=${reads.length} `+
     `HARDWARE_ORACLE_DOR=${hw.dor} SIMAVR_DOR=${p.dor_seen} `+
     `EARLY_SIMAVR_UDR_READS=${hw.unmatched} `+
     `TWI_TIMEOUTS=${p.timeouts} UART_INPUT_IN_TWI=${p.uart_sent_while_fault} `+
     `EEPROM_WINDOWS=${n.windows} D5_OVERFLOW=${q.overflow_seen}`);
   }
  }
 }
 must(checked===36&&qualified===180&&reboots===6&&
  hardwareDor>0&&misrepresented>0&&nonDor>0&&earlySimavrReads>0&&
  modelTimeouts>0&&actualDor===0&&minHeap>0,'MATRIX_OR_DOR_CONTROL_INCOMPLETE');
 console.log(`SOFT38_UART_ORACLE_GATE=PASS MATRIX=${checked}/36 D5_QUALIFIED=${qualified} `+
  `REBOOT=${reboots}/6 HARDWARE_TIMING_ORACLE_DOR_CASES=${hardwareDor} `+
  `SIMAVR_MISSED_DOR_CASES=${misrepresented} NORMAL_NEGATIVES=${nonDor} `+
  `EARLY_SIMAVR_UDR_READS=${earlySimavrReads} `+
  `LATE_PHASES=${late} TWI_TIMEOUTS=${modelTimeouts} `+
  `RXC_WHILE_EEPE=${busyRx} MIN_HEAP_GAP=${minHeap} `+
  'HARDWARE_DOR_MODEL_ONLY PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error('SOFT38_UART_ORACLE_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}
